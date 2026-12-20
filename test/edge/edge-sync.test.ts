import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { RuleRepository } from '../../src/contracts/rule-repository.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import type { EdgeBlocklist } from '../../src/contracts/edge-blocklist.js';
import { EdgeSafety } from '../../src/edge/edge-safety.js';
import { EdgeSync } from '../../src/edge/edge-sync.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { RuntimeError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeEdge } from '../fakes/fake-edge.js';

let clock: FrozenClock;
let rules: InMemoryRuleRepository;

async function deny(...ips: string[]): Promise<void> {
  for (const [i, ip] of ips.entries()) {
    await rules.save(Rule.deny(ip, Reason.ManualBan, new Date(clock.now().getTime() - (i + 1) * 1000)));
  }
}

async function runOne(sync: EdgeSync, name = 'main', dryRun = false): Promise<EdgeSyncResult> {
  const result = (await sync.run(dryRun)).get(name);

  if (result === undefined) {
    throw new Error(`No result for ${name}.`);
  }

  return result;
}

/** A database driver's error, which may quote a DSN. */
class DatabaseError extends Error {}

beforeEach(() => {
  clock = new FrozenClock(1_765_000_000);
  rules = new InMemoryRuleRepository(clock);
});

describe('EdgeSync', () => {
  it('adds what is missing, removes what should not be there, and keeps the rest', async () => {
    await deny('1.1.1.1', '2.2.2.2', '3.3.3.3');
    const edge = new FakeEdge();
    edge.seed(['2.2.2.2', '7.7.7.7', '10.0.0.0/8']);

    const result = await runOne(new EdgeSync(new DesiredBlocklist(rules), { main: edge }));

    expect(edge.cidrs().sort()).toEqual(['1.1.1.1/32', '2.2.2.2/32', '3.3.3.3/32']);
    expect(edge.batches).toEqual([
      { add: [], remove: ['7.7.7.7/32', '10.0.0.0/8'] },
      { add: ['1.1.1.1/32', '3.3.3.3/32'], remove: [] },
    ]);
    expect(result.succeeded()).toBe(true);
    expect(result.name).toBe('main');
    expect(result.provider).toBe('Fake');
    expect(result.added).toBe(2);
    expect(result.removed).toBe(2);
    expect(result.unchanged).toBe(1);
    expect(result.held).toEqual(['2.2.2.2/32', '1.1.1.1/32', '3.3.3.3/32']);
    expect(result.summary()).toBe('main (Fake): 2 added, 2 removed, 1 unchanged');
  });

  it('reports the difference in a dry run and changes nothing', async () => {
    await deny('1.1.1.1', '2.2.2.2', '10.1.1.1');
    const edge = new FakeEdge();
    edge.seed(['2.2.2.2', '7.7.7.7']);

    const result = await runOne(
      new EdgeSync(new DesiredBlocklist(rules, { maxEntries: 1 }), new Map([['main', edge]])),
      'main',
      true,
    );

    expect(edge.batches).toEqual([]);
    expect(edge.cidrs()).toEqual(['2.2.2.2/32', '7.7.7.7/32']);
    expect(result.toAdd.map((entry) => entry.cidr)).toEqual(['1.1.1.1/32']);
    expect(result.toRemove.map((entry) => entry.cidr)).toEqual(['2.2.2.2/32', '7.7.7.7/32']);
    expect(result.added).toBe(0);
    expect(result.overCap).toBe(2);
    expect(result.dryRun).toBe(true);
    expect(result.summary()).toBe(
      'main (Fake): dry run, would add 1 and remove 2, 0 unchanged; at most 2 over the cap',
    );
  });

  it("applies the difference in batches of the provider's size", async () => {
    await deny('1.1.1.1', '1.1.1.2', '1.1.1.3', '1.1.1.4', '1.1.1.5');
    const edge = new FakeEdge(2);
    edge.seed(['9.9.9.1', '9.9.9.2', '9.9.9.3']);

    const result = await runOne(new EdgeSync(new DesiredBlocklist(rules), { main: edge }));

    expect(edge.batches.map((batch) => batch.add.length + batch.remove.length)).toEqual([2, 1, 2, 2, 1]);
    expect(result.added).toBe(5);
    expect(result.removed).toBe(3);
  });

  it('removes the items a provider holds twice for one entry, in batches, before anything else', async () => {
    await deny('1.1.1.1', '2.2.2.2');
    const edge = new FakeEdge(2);
    edge.seed(['1.1.1.1', '7.7.7.7']);
    edge.duplicates = ['dup-1', 'dup-2', 'dup-3'];
    const sync = new EdgeSync(new DesiredBlocklist(rules), { main: edge });

    const dry = await runOne(sync, 'main', true);

    expect(dry.duplicates).toBe(3);
    expect(edge.batches).toEqual([]);
    expect(dry.summary()).toBe('main (Fake): dry run, would add 1 and remove 1, 1 unchanged; 3 duplicate items');

    const result = await runOne(sync);

    expect(edge.batches).toEqual([
      { add: [], remove: [], duplicates: ['dup-1', 'dup-2'] },
      { add: [], remove: [], duplicates: ['dup-3'] },
      { add: [], remove: ['7.7.7.7/32'] },
      { add: ['2.2.2.2/32'], remove: [] },
    ]);
    expect(result.removed).toBe(4);
    expect(result.summary()).toBe('main (Fake): 1 added, 4 removed, 1 unchanged; 3 duplicate items');
    expect(edge.duplicates).toEqual([]);
    expect((await runOne(sync)).summary()).toBe('main (Fake): 0 added, 0 removed, 2 unchanged');
  });

  it.each([0, -3, Number.NaN, 1.5])('treats a batch size below one as one (%s)', async (size) => {
    await deny('1.1.1.1', '1.1.1.2');
    const edge = new FakeEdge(size);

    await new EdgeSync(new DesiredBlocklist(rules), { main: edge }).run();

    expect(edge.batches).toHaveLength(2);
  });

  it('stops a provider at the failed batch, counts what was applied, and converges on the next run', async () => {
    await deny('1.1.1.1', '1.1.1.2', '1.1.1.3');
    const edge = new FakeEdge(1);
    edge.seed(['9.9.9.9']);
    edge.failOnApply = 3;
    const sync = new EdgeSync(new DesiredBlocklist(rules), { main: edge });

    const first = await runOne(sync);

    expect(first.succeeded()).toBe(false);
    expect(first.removed).toBe(1);
    expect(first.added).toBe(1);
    expect(first.error).toBe('RuntimeError');
    expect(first.held).toEqual(['1.1.1.1/32']);
    expect(first.summary()).toBe('main (Fake): 1 added, 1 removed, 0 unchanged; failed: RuntimeError');

    edge.failOnApply = null;
    const second = await runOne(sync);

    expect(second.succeeded()).toBe(true);
    expect(second.added).toBe(2);
    expect(second.unchanged).toBe(1);
    expect(edge.cidrs().sort()).toEqual(['1.1.1.1/32', '1.1.1.2/32', '1.1.1.3/32']);
  });

  it('reports a provider it cannot read, without its message, and goes on with the others', async () => {
    await deny('1.1.1.1');
    const broken = new FakeEdge();
    broken.failOnRead = new RuntimeError('read failed at https://secret.example/token');
    const working = new FakeEdge();

    const results = await new EdgeSync(new DesiredBlocklist(rules), { broken, working }).run();

    expect(results.get('broken')?.error).toBe('RuntimeError');
    expect(results.get('broken')?.toAdd).toEqual([]);
    expect(results.get('broken')?.held).toBeNull();
    expect(results.get('working')?.added).toBe(1);
    expect(working.cidrs()).toEqual(['1.1.1.1/32']);
  });

  it('pushes nothing when the bans cannot be read', async () => {
    const failing = {
      edgeBans: () => Promise.reject(new DatabaseError('SQLSTATE[HY000] [2002] at db.internal')),
    } as unknown as RuleRepository;
    const edge = new FakeEdge();
    edge.seed(['1.1.1.1']);

    const result = await runOne(new EdgeSync(new DesiredBlocklist(failing), { main: edge }));

    expect(result.error).toBe('DatabaseError');
    expect(result.provider).toBe('Fake');
    expect(edge.cidrs()).toEqual(['1.1.1.1/32']);
  });

  it('names the provider "unknown" when it cannot even say its name', async () => {
    const nameless = {
      provider: () => {
        throw new RuntimeError('no name');
      },
    } as unknown as EdgeBlocklist;

    const result = await runOne(new EdgeSync(new DesiredBlocklist(rules), { main: nameless }));

    expect(result.provider).toBe('unknown');
    expect(result.error).toBe('RuntimeError');
  });

  it('quotes its own failures in full', async () => {
    await deny('1.1.1.1');
    const edge = new FakeEdge();
    edge.failOnRead = EdgeSyncFailedError.unreachable('Fake', 'network error');

    const result = await runOne(new EdgeSync(new DesiredBlocklist(rules), { main: edge }));

    expect(result.error).toBe('Fake could not be reached (network error).');
  });

  it('summarises what was left out', async () => {
    await deny('1.1.1.1', '10.0.0.1', '8.8.8.8');
    const sync = new EdgeSync(new DesiredBlocklist(rules, { safety: new EdgeSafety({ neverBlock: ['8.8.8.8'] }) }), {
      main: new FakeEdge(),
    });

    expect((await runOne(sync)).summary()).toBe(
      'main (Fake): 1 added, 0 removed, 0 unchanged; left out: 1 reserved, 1 never_block',
    );
    expect(sync.names()).toEqual(['main']);
  });

  it.each<[string, Readonly<Record<string, FakeEdge>>]>([
    ['list', { 0: new FakeEdge() }],
    ['empty', { '': new FakeEdge() }],
    ['negative', { '-12': new FakeEdge() }],
  ])('refuses providers without a name (%s)', (_name, edges) => {
    expect(() => new EdgeSync(new DesiredBlocklist(new InMemoryRuleRepository()), edges)).toThrow(
      new InvalidEdgeSettingError("An edge provider's name must not be empty or a number."),
    );
  });

  it('takes a name that only looks like a number', () => {
    const sync = new EdgeSync(new DesiredBlocklist(new InMemoryRuleRepository()), {
      '01': new FakeEdge(),
      '9223372036854775808': new FakeEdge(),
    });

    expect(sync.names()).toEqual(['01', '9223372036854775808']);
  });

  it('has a result that succeeded when there was no error', () => {
    expect(new EdgeSyncResult('a', 'A', false).succeeded()).toBe(true);
  });

  it('leaves out temporary bans', async () => {
    await rules.save(
      Rule.temporaryDeny('1.1.1.1', Reason.SecondlyLimit, clock.now(), new Date(clock.now().getTime() + 3600_000)),
    );
    const edge = new FakeEdge();

    await new EdgeSync(new DesiredBlocklist(rules), { main: edge }).run();

    expect(edge.cidrs()).toEqual([]);
    expect(await rules.count(RuleType.TemporaryDeny)).toBe(1);
  });
});

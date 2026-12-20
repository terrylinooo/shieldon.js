import { beforeEach, describe, expect, it } from 'vitest';
import { SyncEdge } from '../../src/actions/sync-edge.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { EdgeSync } from '../../src/edge/edge-sync.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { Reason } from '../../src/enums/reason.js';
import { EdgeSynced } from '../../src/events/edge-synced.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryEdgeStateRepository } from '../../src/storage/in-memory-edge-state-repository.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeEdge } from '../fakes/fake-edge.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

let clock: FrozenClock;
let rules: InMemoryRuleRepository;
let state: InMemoryEdgeStateRepository;
let events: RecordingDispatcher;
let edge: FakeEdge;

function result(results: ReadonlyMap<string, EdgeSyncResult>, name: string): EdgeSyncResult {
  const found = results.get(name);

  if (found === undefined) {
    throw new Error(`No result for ${name}.`);
  }

  return found;
}

function synced(index = 0): EdgeSynced {
  const event = events.events[index];

  if (!(event instanceof EdgeSynced)) {
    throw new Error('No EdgeSynced was dispatched.');
  }

  return event;
}

beforeEach(async () => {
  clock = new FrozenClock(1_765_000_000);
  rules = new InMemoryRuleRepository(clock);
  await rules.save(Rule.deny('1.1.1.7', Reason.ManualBan, clock.now()));
  state = new InMemoryEdgeStateRepository();
  events = new RecordingDispatcher();
  edge = new FakeEdge();
  edge.seed(['9.9.9.9']);
});

describe('SyncEdge', () => {
  it('syncs, records each run and dispatches EdgeSynced', async () => {
    await state.record(new EdgeSyncResult('old', 'Gone', false, { held: ['1.1.1.7/32'] }), clock.now());
    const sync = new SyncEdge(new EdgeSync(new DesiredBlocklist(rules), { main: edge }), state, clock, { events });

    const results = await sync.run();

    expect(result(results, 'main').added).toBe(1);
    expect(result(results, 'main').held).toEqual(['1.1.1.7/32']);
    expect(edge.cidrs()).toEqual(['1.1.1.7/32']);
    expect(await state.syncs()).toHaveLength(1);
    expect((await state.syncs())[0]?.name).toBe('main');
    expect((await state.syncs())[0]?.syncedAt).toEqual(clock.now());
    expect([...(await state.holders(['1.1.1.7/32']))]).toEqual([['1.1.1.7/32', ['main']]]);
    expect(events.events).toHaveLength(1);
    expect(events.events[0]).toBeInstanceOf(EdgeSynced);
    expect(synced().results).toBe(results);
    expect(synced().dryRun).toBe(false);
    expect(synced().succeeded()).toBe(true);
  });

  it('reports providers whose settings could not be built, and records them', async () => {
    const sync = new SyncEdge(new EdgeSync(new DesiredBlocklist(rules), { main: edge }), state, clock, {
      events,
      unbuilt: { aws: 'aws_region is missing.', odd: 'broken', main: 'shadowed' },
      services: new Map([['aws', 'AWS WAF']]),
    });

    const results = await sync.run();

    expect([...results.keys()]).toEqual(['aws', 'odd', 'main']);
    expect(result(results, 'aws').provider).toBe('AWS WAF');
    expect(result(results, 'aws').error).toBe('aws_region is missing.');
    expect(result(results, 'odd').provider).toBe('odd');
    // PHP's array union keeps the first result of a name.
    expect(result(results, 'main').error).toBe('shadowed');
    expect((await state.syncs()).map((record) => record.name)).toEqual(['aws', 'main', 'odd']);
    expect(synced().succeeded()).toBe(false);
  });

  it('changes and records nothing on a dry run', async () => {
    edge.failOnRead = null;
    const sync = new SyncEdge(new EdgeSync(new DesiredBlocklist(rules), { main: edge }), state, clock);

    const results = await sync.run(true);

    expect(result(results, 'main').dryRun).toBe(true);
    expect(result(results, 'main').toAdd).toHaveLength(1);
    expect(result(results, 'main').held).toEqual(['9.9.9.9/32']);
    expect(edge.cidrs()).toEqual(['9.9.9.9/32']);
    expect(await state.syncs()).toEqual([]);
  });

  it('records the entries applied before a failure, and none when the list cannot be read', async () => {
    await rules.save(Rule.deny('1.1.1.8', Reason.ManualBan, clock.now()));
    edge.failOnApply = 2;
    const broken = new FakeEdge();
    broken.failOnRead = EdgeSyncFailedError.unreachable('Fake');
    const sync = new SyncEdge(new EdgeSync(new DesiredBlocklist(rules), { main: edge, down: broken }), state, clock);

    const results = await sync.run();

    expect(result(results, 'main').succeeded()).toBe(false);
    expect(result(results, 'main').held).toEqual([]);
    expect(result(results, 'down').held).toBeNull();
    expect((await state.syncs())[0]?.name).toBe('down');
    expect((await state.syncs())[0]?.held).toBeNull();
    expect((await state.syncs())[1]?.held).toBe(0);
  });
});

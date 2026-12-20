import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { CloudflareIpList, type CloudflareIpListOptions } from '../../src/edge/cloudflare-ip-list.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import { EdgeSet } from '../../src/edge/edge-set.js';
import { EdgeSync } from '../../src/edge/edge-sync.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { Reason } from '../../src/enums/reason.js';
import { LogicError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeCloudflare, md5 } from '../fakes/fake-cloudflare.js';
import { ScriptedEdgeHttp } from '../fakes/scripted-edge-http.js';

function cloudflare(http: EdgeHttp, pauses: number[] = [], options: CloudflareIpListOptions = {}): CloudflareIpList {
  return new CloudflareIpList(http, FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN, {
    ...options,
    pause: (millis) => {
      pauses.push(millis);
    },
  });
}

/** Expects `run` to reject with an EdgeSyncFailedError with `message`, without the token. */
async function expectEdgeFailure(run: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(EdgeSyncFailedError);
    expect((error as Error).message).toBe(message);
    expect((error as Error).message).not.toContain(FakeCloudflare.TOKEN);
    expect((error as EdgeSyncFailedError).provider).toBe('Cloudflare');

    return;
  }

  throw new Error('Nothing was thrown.');
}

/** PHP long2ip(). */
function long2ip(n: number): string {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

async function syncOne(sync: EdgeSync, dryRun = false): Promise<string> {
  return (await sync.run(dryRun)).get('cloudflare')?.summary() ?? '';
}

describe('CloudflareIpList', () => {
  it('reads every page of the list, at most 500 items a page', async () => {
    const api = new FakeCloudflare();
    api.seed(Array.from({ length: 1100 }, (_, i) => long2ip(0x08000000 + i + 1)));
    api.seed(['2606:4700:0000::0001', '9.9.9.0/24']);

    const set = await cloudflare(api).read();

    expect(set.count()).toBe(1102);
    expect(set.has(new EdgeEntry('2606:4700::1'))).toBe(true);
    expect(set.ref(new EdgeEntry('9.9.9.0/24'))).toBe(md5('9.9.9.0/24'));
    expect(api.requests.map((request) => new URL(request.url).search.slice(1))).toEqual([
      'per_page=500',
      'per_page=500&cursor=500',
      'per_page=500&cursor=1000',
    ]);
    expect(api.requests[0]?.headers).toEqual({
      Authorization: `Bearer ${FakeCloudflare.TOKEN}`,
      Accept: 'application/json',
    });
    expect(api.requests[0]?.body).toBe('');
  });

  it('removes the items Cloudflare holds twice for one entry, so a hand edit converges', async () => {
    const api = new FakeCloudflare();
    api.pendingPolls = 0;
    api.seed(['8.8.8.8', '::ffff:8.8.8.8', '2606:4700::/64', '2606:4700::1/64']);
    const list = cloudflare(api);

    const set = await list.read();

    expect(set.count()).toBe(2);
    expect(set.ref(new EdgeEntry('8.8.8.8'))).toBe(md5('8.8.8.8'));
    expect(set.duplicates()).toEqual([md5('::ffff:8.8.8.8'), md5('2606:4700::1/64')]);

    const after = await list.apply(set, [], []);

    expect(api.ips()).toEqual(['8.8.8.8', '2606:4700::/64']);
    expect(JSON.parse(api.requests[1]?.body ?? '')).toEqual({
      items: [{ id: md5('::ffff:8.8.8.8') }, { id: md5('2606:4700::1/64') }],
    });
    expect(after.duplicates()).toEqual([]);
  });

  it('removes by id and adds with a comment, waiting for each bulk operation', async () => {
    const api = new FakeCloudflare();
    api.seed(['7.7.7.7', '6.6.6.6']);
    const pauses: number[] = [];
    const list = cloudflare(api, pauses);
    const current = await list.read();
    // 16:00 in Taipei is 08:00 UTC.
    const since = new Date('2026-12-01T16:00:00+08:00');

    const after = await list.apply(
      current,
      [new EdgeEntry('1.1.1.1', Reason.ManualBan, since), new EdgeEntry('2606:4700::/48')],
      [new EdgeEntry('7.7.7.7'), new EdgeEntry('5.5.5.5')],
    );

    const items = `/accounts/${FakeCloudflare.ACCOUNT}/rules/lists/${FakeCloudflare.LIST}/items`;
    const operations = `/accounts/${FakeCloudflare.ACCOUNT}/rules/lists/bulk_operations/`;
    const operation = (n: number): string => n.toString(16).padStart(32, '0');

    expect(api.ips()).toEqual(['6.6.6.6', '1.1.1.1', '2606:4700::/48']);
    expect(api.items.get(md5('1.1.1.1'))?.comment).toBe('Shieldon: manual_ban since 2026-12-01T08:00:00Z');
    expect(api.items.get(md5('2606:4700::/48'))?.comment).toBe('Shieldon');
    expect(api.calls()).toEqual([
      `GET ${items}`,
      `DELETE ${items}`,
      `GET ${operations}${operation(1)}`,
      `GET ${operations}${operation(1)}`,
      `POST ${items}`,
      `GET ${operations}${operation(2)}`,
      `GET ${operations}${operation(2)}`,
    ]);
    expect(JSON.parse(api.requests[1]?.body ?? '')).toEqual({ items: [{ id: md5('7.7.7.7') }] });
    expect(api.requests[1]?.headers['Content-Type']).toBe('application/json');
    expect(pauses).toEqual([1000, 1000]);
    expect(after.entries().map((entry) => entry.cidr)).toEqual(['6.6.6.6/32', '1.1.1.1/32', '2606:4700::/48']);
  });

  it('sends nothing for an empty batch or entries it holds no id for', async () => {
    const api = new FakeCloudflare();
    const list = cloudflare(api);

    const after = await list.apply(new EdgeSet(), [], [new EdgeEntry('7.7.7.7')]);

    expect(api.requests).toEqual([]);
    expect(after.count()).toBe(0);
  });

  it("syncs a list with the site's permanent bans, end to end", async () => {
    const clock = new FrozenClock(1_765_000_000);
    const rules = new InMemoryRuleRepository(clock);
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    await rules.save(Rule.deny('2.2.2.2', Reason.SecondlyLimit, new Date(clock.now().getTime() - 3600_000)));
    const api = new FakeCloudflare();
    api.pendingPolls = 0;
    api.seed(['2.2.2.2', '3.3.3.3']);
    const sync = new EdgeSync(new DesiredBlocklist(rules), { cloudflare: cloudflare(api) });

    const dry = await syncOne(sync, true);
    const requests = api.requests.length;

    expect(dry).toBe('cloudflare (Cloudflare): dry run, would add 1 and remove 1, 1 unchanged');
    expect(api.ips()).toEqual(['2.2.2.2', '3.3.3.3']);
    expect([...new Set(api.requests.map((request) => request.method))]).toEqual(['GET']);

    expect(await syncOne(sync)).toBe('cloudflare (Cloudflare): 1 added, 1 removed, 1 unchanged');
    expect(api.ips()).toEqual(['2.2.2.2', '1.1.1.1']);
    expect(api.requests.length).toBeGreaterThan(requests);

    await rules.delete('1.1.1.1');

    expect(await syncOne(sync)).toBe('cloudflare (Cloudflare): 0 added, 1 removed, 1 unchanged');
    expect(api.ips()).toEqual(['2.2.2.2']);
  });

  it("reports Cloudflare's errors with the token redacted", async () => {
    const http = new ScriptedEdgeHttp(() =>
      FakeCloudflare.error(400, 10021, `token ${FakeCloudflare.TOKEN} is not valid`),
    );

    await expectEdgeFailure(
      () => cloudflare(http).read(),
      'Cloudflare answered with HTTP 400: 10021 token [redacted] is not valid',
    );
  });

  it('reports a refused token', async () => {
    const list = new CloudflareIpList(new FakeCloudflare(), FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, 'wrong-token');

    await expectEdgeFailure(() => list.read(), 'Cloudflare answered with HTTP 403: 10000 Authentication error');
  });

  it.each<[string, EdgeResponse, string]>([
    ['HTML error page', new EdgeResponse(502, '<html>Bad gateway</html>'), 'Cloudflare answered with HTTP 502.'],
    [
      '200 without success',
      new EdgeResponse(200, '{"success":false,"errors":[{"message":"no code"},"junk",{"code":1}]}'),
      'Cloudflare answered with HTTP 200: no code',
    ],
    [
      'errors not a list',
      new EdgeResponse(200, '{"success":false,"errors":"bad"}'),
      'Cloudflare answered with HTTP 200.',
    ],
    [
      'no result',
      new EdgeResponse(200, '{"success":true,"result":null}'),
      'Cloudflare gave an unexpected answer: the list items are missing.',
    ],
    [
      'not an IP item',
      FakeCloudflare.ok([{ id: md5('a'), asn: 13335 }]),
      'Cloudflare gave an unexpected answer: an item without an IP address; the list must be an IP list of its own.',
    ],
    [
      'item not an object',
      FakeCloudflare.ok(['8.8.8.8']),
      'Cloudflare gave an unexpected answer: an item without an IP address; the list must be an IP list of its own.',
    ],
    [
      'unreadable IP',
      FakeCloudflare.ok([{ id: md5('a'), ip: 'not-an-ip' }]),
      'Cloudflare gave an unexpected answer: an item whose IP address cannot be read.',
    ],
  ])('refuses answers that are not a successful API result (%s)', async (_name, answer, message) => {
    const http = new ScriptedEdgeHttp(() => answer);

    await expectEdgeFailure(() => cloudflare(http).read(), message);
  });

  it('stops when Cloudflare hands out the same page twice', async () => {
    const http = new ScriptedEdgeHttp(() => FakeCloudflare.ok([], { cursors: { after: 'same' } }));

    await expectEdgeFailure(
      () => cloudflare(http).read(),
      'Cloudflare gave an unexpected answer: the same page of the list twice.',
    );
    expect(http.requests).toHaveLength(2);
    expect(http.requests[1]?.url).toMatch(/&cursor=same$/);
  });

  it('stops after the most pages any account can hold', async () => {
    let page = 0;
    const http = new ScriptedEdgeHttp(() => FakeCloudflare.ok([], { cursors: { after: `p ${String(++page)}` } }));

    await expectEdgeFailure(
      () => cloudflare(http).read(),
      'Cloudflare gave an unexpected answer: more than 1001 pages of list items.',
    );
    expect(http.requests).toHaveLength(CloudflareIpList.MAX_PAGES);
    expect(http.requests[1]?.url).toMatch(/&cursor=p%201$/);
  });

  it.each<[string, Record<string, unknown>[], string, number]>([
    [
      'failed',
      [{ status: 'running' }, { status: 'failed', error: 'quota exceeded' }],
      'Cloudflare could not apply the change: quota exceeded',
      2,
    ],
    ['failed without a reason', [{ status: 'failed' }], 'Cloudflare could not apply the change.', 1],
    [
      'unknown status',
      [{ status: 'paused' }],
      'Cloudflare gave an unexpected answer: an unknown state of the change.',
      1,
    ],
    ['no status', [{}], 'Cloudflare gave an unexpected answer: an unknown state of the change.', 1],
    [
      'still pending',
      [],
      'Cloudflare was still applying the change after about 3 seconds; the next run picks up where it stands.',
      3,
    ],
  ])(
    'reports a bulk operation that failed, is unknown or stays pending (%s)',
    async (_name, statuses, message, polls) => {
      const answers = [...statuses];
      const http = new ScriptedEdgeHttp((method) =>
        method === 'POST'
          ? FakeCloudflare.ok({ operation_id: 'op-1' })
          : FakeCloudflare.ok(answers.shift() ?? { status: 'pending' }),
      );

      await expectEdgeFailure(
        () => cloudflare(http, [], { maxPolls: 3 }).apply(new EdgeSet(), [new EdgeEntry('1.1.1.1')], []),
        message,
      );
      expect(http.requests).toHaveLength(1 + polls);
      expect(http.requests.at(-1)?.url).toMatch(/\/rules\/lists\/bulk_operations\/op-1$/);
    },
  );

  it.each<[string, Record<string, unknown>]>([
    ['missing', {}],
    ['not a string', { operation_id: 42 }],
    ['a path', { operation_id: '../../lists' }],
  ])('refuses a change without a usable operation id (%s)', async (_name, result) => {
    const http = new ScriptedEdgeHttp(() => FakeCloudflare.ok(result));

    await expectEdgeFailure(
      () => cloudflare(http).apply(new EdgeSet(), [new EdgeEntry('1.1.1.1')], []),
      'Cloudflare gave an unexpected answer: no operation id for the change.',
    );
    expect(http.requests).toHaveLength(1);
  });

  it('waits with usleep by default', async () => {
    const api = new FakeCloudflare();
    const list = new CloudflareIpList(api, FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN, {
      pollMillis: 1,
    });

    await list.apply(new EdgeSet(), [new EdgeEntry('1.1.1.1')], []);

    expect(api.ips()).toEqual(['1.1.1.1']);
  });

  it.each<[string, string, boolean]>([
    ['IPv4 address', '1.1.1.1', true],
    ['IPv4 /8', '1.0.0.0/8', true],
    ['IPv4 /7', '0.0.0.0/7', false],
    ['IPv6 address', '2606:4700::1', true],
    ['IPv6 /12', '2600::/12', true],
    ['IPv6 /11', '2600::/11', false],
  ])('holds the ranges a Cloudflare IP list takes (%s)', (_name, range, held) => {
    const list = cloudflare(new FakeCloudflare());
    const entry = new EdgeEntry(range);

    expect(list.normalize(entry)).toBe(held ? entry : null);
    expect(list.provider()).toBe('Cloudflare');
    expect(list.batchSize()).toBe(1000);
  });

  it.each<[string, [string, string, string, CloudflareIpListOptions?], string]>([
    ['account id', ['not-an-id', FakeCloudflare.LIST, FakeCloudflare.TOKEN], 'cloudflare_account_id'],
    [
      'upper-case list id',
      [FakeCloudflare.ACCOUNT, FakeCloudflare.LIST.toUpperCase(), FakeCloudflare.TOKEN],
      'cloudflare_list_id',
    ],
    ['token with a space', [FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, 'tok en'], 'cloudflare_api_token'],
    ['empty token', [FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, ''], 'cloudflare_api_token'],
    [
      'batch of zero',
      [FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN, { batchSize: 0 }],
      'cloudflare_batch_size',
    ],
    [
      'batch too large',
      [FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN, { batchSize: 10_001 }],
      'cloudflare_batch_size',
    ],
    [
      'negative interval',
      [FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN, { batchSize: 10, pollMillis: -1 }],
      'cloudflare_batch_size',
    ],
    [
      'no polls',
      [
        FakeCloudflare.ACCOUNT,
        FakeCloudflare.LIST,
        FakeCloudflare.TOKEN,
        { batchSize: 10, pollMillis: 10, maxPolls: 0 },
      ],
      'cloudflare_batch_size',
    ],
  ])('refuses malformed settings without quoting the token (%s)', (_name, args, key) => {
    try {
      new CloudflareIpList(new FakeCloudflare(), ...args);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe(key);
      expect((error as Error).message).not.toContain('tok en');

      return;
    }

    throw new Error('Not refused.');
  });

  it('refuses numbers that are not integers', () => {
    expect(
      () =>
        new CloudflareIpList(new FakeCloudflare(), FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN, {
          batchSize: 1.5,
        }),
    ).toThrow(TypeError);
  });

  it('keeps the token out of var_dump() and serialize()', () => {
    const list = cloudflare(new FakeCloudflare());
    const dump = inspect(list, { depth: 10, showHidden: true });

    expect(dump).not.toContain(FakeCloudflare.TOKEN);
    expect(dump).toContain('[redacted]');
    expect(() => JSON.stringify(list)).toThrow(LogicError);
  });
});

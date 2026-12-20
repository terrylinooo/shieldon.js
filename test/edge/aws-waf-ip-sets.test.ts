import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { AwsWafIpSets, type AwsWafIpSetsOptions } from '../../src/edge/aws-waf-ip-sets.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import { EdgeSet } from '../../src/edge/edge-set.js';
import { EdgeSync } from '../../src/edge/edge-sync.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { AwsWafScope } from '../../src/enums/aws-waf-scope.js';
import { Reason } from '../../src/enums/reason.js';
import { LogicError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeAwsWaf } from '../fakes/fake-aws-waf.js';
import { ScriptedEdgeHttp } from '../fakes/scripted-edge-http.js';

const GET = 'AWSWAF_20190729.GetIPSet';
const UPDATE = 'AWSWAF_20190729.UpdateIPSet';

function awsWaf(http: EdgeHttp, pauses: number[] = [], ipv6 = true, sessionToken: string | null = null): AwsWafIpSets {
  return new AwsWafIpSets(http, FakeAwsWaf.KEY, FakeAwsWaf.SECRET, 'us-east-1', {
    ipv4SetName: 'shieldon-v4',
    ipv4SetId: FakeAwsWaf.V4_ID,
    ipv6SetName: ipv6 ? 'shieldon-v6' : null,
    ipv6SetId: ipv6 ? FakeAwsWaf.V6_ID : null,
    sessionToken,
    clock: new FrozenClock(new Date('2026-12-01T08:00:00Z')),
    pause: (millis) => {
      pauses.push(millis);
    },
  });
}

async function expectAwsFailure(run: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(EdgeSyncFailedError);
    expect((error as Error).message).toBe(message);
    expect((error as Error).message).not.toContain(FakeAwsWaf.SECRET);
    expect((error as EdgeSyncFailedError).provider).toBe('AWS WAF');

    return;
  }

  throw new Error('Nothing was thrown.');
}

function cidrs(set: EdgeSet): string[] {
  return set.entries().map((entry) => entry.cidr);
}

function count(actions: string[], action: string): number {
  return actions.filter((name) => name === action).length;
}

/** PHP long2ip(). */
function long2ip(n: number): string {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

async function summary(sync: EdgeSync, dryRun = false): Promise<string> {
  return (await sync.run(dryRun)).get('aws')?.summary() ?? '';
}

describe('AwsWafIpSets', () => {
  it('reads both IP sets, signed, with their lock tokens', async () => {
    const api = new FakeAwsWaf();
    api.set(FakeAwsWaf.V4_ID).Addresses = ['192.0.2.44/32', '198.51.100.0/24', '192.0.2.44/32'];
    api.set(FakeAwsWaf.V6_ID).Addresses = ['1111:0000:0000:0000:0000:0000:0000:0111/128'];

    const set = await awsWaf(api).read();

    expect(cidrs(set)).toEqual(['192.0.2.44/32', '198.51.100.0/24', '1111::111/128']);
    expect(set.version('ipv4')).toBe(api.set(FakeAwsWaf.V4_ID).LockToken);
    expect(set.version('ipv6')).toBe(api.set(FakeAwsWaf.V6_ID).LockToken);
    expect(set.duplicates()).toEqual(['ipv4 192.0.2.44/32']);
    expect(api.actions()).toEqual([GET, GET]);
    expect(JSON.parse(api.requests[0]?.body ?? '')).toEqual({
      Name: 'shieldon-v4',
      Id: FakeAwsWaf.V4_ID,
      Scope: 'REGIONAL',
    });
    expect(api.requests[0]?.headers['X-Amz-Date']).toBe('20261201T080000Z');
    expect(api.requests[0]?.headers['Authorization']).toMatch(
      new RegExp(
        `^AWS4-HMAC-SHA256 Credential=${FakeAwsWaf.KEY}/20261201/us-east-1/wafv2/aws4_request, SignedHeaders=content-type;host;x-amz-date;x-amz-target, Signature=`,
      ),
    );
  });

  it('updates only the sets a batch touches, with fresh lock tokens, keeping the description', async () => {
    const api = new FakeAwsWaf();
    api.set(FakeAwsWaf.V4_ID).Addresses = ['192.0.2.44/32', '198.51.100.0/24'];
    const list = awsWaf(api);
    const current = await list.read();
    api.requests = [];

    const after = await list.apply(
      current,
      [new EdgeEntry('203.0.113.9', Reason.ManualBan), new EdgeEntry('2001:db8::/48')],
      [new EdgeEntry('192.0.2.44')],
    );

    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['198.51.100.0/24', '203.0.113.9/32']);
    expect(api.set(FakeAwsWaf.V4_ID).Description).toBe('Shieldon bans');
    expect(api.set(FakeAwsWaf.V6_ID).Addresses).toEqual(['2001:db8::/48']);
    expect(api.set(FakeAwsWaf.V6_ID)).not.toHaveProperty('Description');
    expect(api.actions()).toEqual([GET, UPDATE, GET, UPDATE]);
    expect(after.version('ipv4')).toBe(api.set(FakeAwsWaf.V4_ID).LockToken);
    expect(after.version('ipv6')).toBe(api.set(FakeAwsWaf.V6_ID).LockToken);
    expect(cidrs(after)).toEqual(['198.51.100.0/24', '203.0.113.9/32', '2001:db8::/48']);

    api.requests = [];
    await list.apply(after, [], [new EdgeEntry('2001:db8::/48')]);

    expect(api.actions()).toEqual([GET, UPDATE]);
    expect(api.set(FakeAwsWaf.V6_ID).Addresses).toEqual([]);
  });

  it('removes duplicate addresses by writing the set once more', async () => {
    const api = new FakeAwsWaf();
    api.set(FakeAwsWaf.V4_ID).Addresses = ['192.0.2.44/32', '192.0.2.44/32'];
    const list = awsWaf(api);

    const after = await list.apply(await list.read(), [], []);

    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['192.0.2.44/32']);
    expect(after.duplicates()).toEqual([]);
    expect(count(api.actions(), UPDATE)).toBe(1);
  });

  it('reads again and keeps a change made meanwhile when the lock token is stale', async () => {
    const api = new FakeAwsWaf();
    const list = awsWaf(api);
    const current = await list.read();
    let edits = 0;
    api.beforeUpdate = (fake) => {
      if (edits++ === 0) {
        fake.set(FakeAwsWaf.V4_ID).Addresses.push('9.9.9.9/32');
        fake.set(FakeAwsWaf.V4_ID).LockToken = fake.token();
      }
    };

    await list.apply(current, [new EdgeEntry('203.0.113.9')], []);

    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['9.9.9.9/32', '203.0.113.9/32']);
    expect(api.actions()).toEqual([GET, GET, GET, UPDATE, GET, UPDATE]);
  });

  it('gives up after three stale lock tokens', async () => {
    const api = new FakeAwsWaf();
    api.beforeUpdate = (fake) => {
      fake.set(FakeAwsWaf.V4_ID).LockToken = fake.token();
    };

    await expectAwsFailure(
      () => awsWaf(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'AWS WAF answered with HTTP 400: WAFOptimisticLockException: AWS WAF couldn’t save your changes because someone changed the resource after you started to edit it. Reapply your changes.',
    );
    expect(count(api.actions(), UPDATE)).toBe(AwsWafIpSets.MAX_ATTEMPTS);
  });

  it('waits longer each time an update is throttled', async () => {
    const api = new FakeAwsWaf();
    api.throttle = 2;
    const pauses: number[] = [];

    await awsWaf(api, pauses).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(pauses).toEqual([1000, 2000]);
    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['203.0.113.9/32']);

    api.throttle = 3;

    await expectAwsFailure(
      () => awsWaf(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.10')], []),
      'AWS WAF answered with HTTP 400: ThrottlingException: Rate exceeded',
    );
  });

  it('waits with usleep by default', async () => {
    const api = new FakeAwsWaf();
    api.throttle = 1;
    const list = new AwsWafIpSets(api, FakeAwsWaf.KEY, FakeAwsWaf.SECRET, 'us-east-1', {
      ipv4SetName: 'shieldon-v4',
      ipv4SetId: FakeAwsWaf.V4_ID,
      retryMillis: 1,
    });

    await list.apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['203.0.113.9/32']);
  });

  it('refuses to fill a set past its 10,000 addresses', async () => {
    const api = new FakeAwsWaf();
    api.set(FakeAwsWaf.V4_ID).Addresses = Array.from({ length: 10_000 }, (_, i) => `${long2ip(0x08000000 + i + 1)}/32`);

    await expectAwsFailure(
      () => awsWaf(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'AWS WAF can hold 10000 entries here and 10001 are wanted; lower max_entries.',
    );
    expect(api.actions()).not.toContain(UPDATE);
  });

  it('works with CloudFront and temporary credentials', async () => {
    const api = new FakeAwsWaf('CLOUDFRONT');
    const list = new AwsWafIpSets(api, FakeAwsWaf.KEY, FakeAwsWaf.SECRET, 'us-east-1', {
      scope: AwsWafScope.CloudFront,
      ipv6SetName: 'shieldon-v6',
      ipv6SetId: FakeAwsWaf.V6_ID,
      sessionToken: 'FwoGZXIvYXdzEJr-session',
    });

    await list.apply(await list.read(), [new EdgeEntry('2001:db8::1')], []);

    expect(api.set(FakeAwsWaf.V6_ID).Addresses).toEqual(['2001:db8::1/128']);
    expect((JSON.parse(api.requests[0]?.body ?? '') as Record<string, unknown>)['Scope']).toBe('CLOUDFRONT');
    expect(api.requests[0]?.headers['X-Amz-Security-Token']).toBe('FwoGZXIvYXdzEJr-session');
    expect(api.requests[0]?.headers['Authorization']).toContain(
      'SignedHeaders=content-type;host;x-amz-date;x-amz-security-token;x-amz-target,',
    );
  });

  it("syncs the IP sets with the site's permanent bans, end to end", async () => {
    const clock = new FrozenClock(1_765_000_000);
    const rules = new InMemoryRuleRepository(clock);
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    await rules.save(Rule.deny('2606:4700::1', Reason.ManualBan, clock.now()));
    await rules.save(Rule.deny('2.2.2.2', Reason.SecondlyLimit, new Date(clock.now().getTime() - 3600_000)));
    const api = new FakeAwsWaf();
    api.set(FakeAwsWaf.V4_ID).Addresses = ['2.2.2.2/32', '3.3.3.3/32'];
    const sync = new EdgeSync(new DesiredBlocklist(rules), { aws: awsWaf(api) });

    expect(await summary(sync, true)).toBe('aws (AWS WAF): dry run, would add 2 and remove 1, 1 unchanged');
    expect(api.actions()).not.toContain(UPDATE);

    expect(await summary(sync)).toBe('aws (AWS WAF): 2 added, 1 removed, 1 unchanged');
    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['2.2.2.2/32', '1.1.1.1/32']);
    expect(api.set(FakeAwsWaf.V6_ID).Addresses).toEqual(['2606:4700::1/128']);

    await rules.delete('2606:4700::1');

    expect(await summary(sync)).toBe('aws (AWS WAF): 0 added, 1 removed, 2 unchanged');
    expect(api.set(FakeAwsWaf.V6_ID).Addresses).toEqual([]);
  });

  it('files a hand-made IPv4-mapped item of the IPv6 set apart from the IPv4 ban, and drops it', async () => {
    const clock = new FrozenClock(1_765_000_000);
    const rules = new InMemoryRuleRepository(clock);
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    const api = new FakeAwsWaf();
    api.set(FakeAwsWaf.V6_ID).Addresses = ['::ffff:1.1.1.1/128', '2001:db8::/48'];
    const list = awsWaf(api);

    expect(cidrs(await list.read())).toEqual(['2001:db8::/48']);
    expect((await list.read()).duplicates()).toEqual(['ipv6 ::ffff:1.1.1.1/128']);

    const sync = new EdgeSync(new DesiredBlocklist(rules), { aws: list });

    expect(await summary(sync)).toBe('aws (AWS WAF): 1 added, 2 removed, 0 unchanged; 1 duplicate items');
    expect(api.set(FakeAwsWaf.V4_ID).Addresses).toEqual(['1.1.1.1/32']);
    expect(api.set(FakeAwsWaf.V6_ID).Addresses).toEqual([]);
    expect((await list.read()).duplicates()).toEqual([]);
  });

  it('holds IPv4 and IPv6, but neither without its set nor /0', () => {
    const both = awsWaf(new FakeAwsWaf());
    const v4 = awsWaf(new FakeAwsWaf(), [], false);

    expect(both.normalize(new EdgeEntry('2001:db8::1'))).not.toBeNull();
    expect(v4.normalize(new EdgeEntry('2001:db8::1'))).toBeNull();
    expect(v4.normalize(new EdgeEntry('1.0.0.0/1'))).not.toBeNull();
    expect(v4.normalize(new EdgeEntry('0.0.0.0/0'))).toBeNull();
    expect(both.provider()).toBe('AWS WAF');
    expect(both.batchSize()).toBe(10_000);
  });

  it("reports AWS's errors with the secrets redacted", async () => {
    const http = new ScriptedEdgeHttp(
      () =>
        new EdgeResponse(
          403,
          JSON.stringify({
            __type: 'AccessDeniedException',
            Message: `key ${FakeAwsWaf.SECRET} and token session-secret-1 refused`,
          }),
        ),
    );

    await expectAwsFailure(
      () => awsWaf(http, [], true, 'session-secret-1').read(),
      'AWS WAF answered with HTTP 403: AccessDeniedException: key [redacted] and token [redacted] refused',
    );
  });

  it.each<[string, EdgeResponse, string]>([
    ['not JSON', new EdgeResponse(200, '<html>'), 'AWS WAF answered with HTTP 200.'],
    ['error without a type', new EdgeResponse(500, '{"__type": 42}'), 'AWS WAF answered with HTTP 500.'],
    [
      'error type in the header',
      new EdgeResponse(400, '', { 'x-amzn-errortype': 'WAFNonexistentItemException:http://internal' }),
      'AWS WAF answered with HTTP 400: WAFNonexistentItemException',
    ],
    [
      'no lock token',
      new EdgeResponse(200, '{"IPSet": {"IPAddressVersion": "IPV4", "Addresses": []}}'),
      'AWS WAF gave an unexpected answer: an IP set without addresses or lock token.',
    ],
    [
      'addresses not a list',
      new EdgeResponse(
        200,
        '{"IPSet": {"IPAddressVersion": "IPV4", "Addresses": {"a": "1.1.1.1/32"}}, "LockToken": "t"}',
      ),
      'AWS WAF gave an unexpected answer: an IP set without addresses or lock token.',
    ],
    [
      'address not a string',
      new EdgeResponse(200, '{"IPSet": {"IPAddressVersion": "IPV4", "Addresses": [42]}, "LockToken": "t"}'),
      'AWS WAF gave an unexpected answer: an IP set without addresses or lock token.',
    ],
    [
      'wrong version',
      new EdgeResponse(200, '{"IPSet": {"IPAddressVersion": "IPV6", "Addresses": []}, "LockToken": "t"}'),
      'AWS WAF gave an unexpected answer: the ipv4 IP set is not an IPV4 set; give each address version its own set.',
    ],
    [
      'unreadable address',
      new EdgeResponse(200, '{"IPSet": {"IPAddressVersion": "IPV4", "Addresses": ["nope"]}, "LockToken": "t"}'),
      'AWS WAF gave an unexpected answer: an address that cannot be read.',
    ],
  ])('refuses answers it does not understand (%s)', async (_name, answer, message) => {
    const http = new ScriptedEdgeHttp(() => answer);

    await expectAwsFailure(() => awsWaf(http).read(), message);
  });

  it('refuses an update answer without the next lock token', async () => {
    let calls = 0;
    const http = new ScriptedEdgeHttp(() =>
      ++calls === 1
        ? new EdgeResponse(200, '{"IPSet": {"IPAddressVersion": "IPV6", "Addresses": []}, "LockToken": "t"}')
        : new EdgeResponse(200, '{}'),
    );

    await expectAwsFailure(
      () => awsWaf(http).apply(new EdgeSet(), [new EdgeEntry('2001:db8::1')], []),
      'AWS WAF gave an unexpected answer: no lock token after the update.',
    );
  });

  it('reaches a GovCloud Region at its amazonaws.com endpoint', async () => {
    const api = new FakeAwsWaf('REGIONAL', 'us-gov-west-1');
    const list = new AwsWafIpSets(api, FakeAwsWaf.KEY, FakeAwsWaf.SECRET, 'us-gov-west-1', {
      ipv4SetName: 'shieldon-v4',
      ipv4SetId: FakeAwsWaf.V4_ID,
    });

    expect((await list.read()).version('ipv4')).toBe(api.set(FakeAwsWaf.V4_ID).LockToken);
    expect(api.requests[0]?.url).toBe('https://wafv2.us-gov-west-1.amazonaws.com/');
  });

  it.each<[string, string, AwsWafIpSetsOptions, string]>([
    [
      'CloudFront elsewhere',
      'eu-west-1',
      { scope: AwsWafScope.CloudFront, ipv4SetName: 'a', ipv4SetId: FakeAwsWaf.V4_ID },
      'aws_region',
    ],
    ['China Region', 'cn-north-1', { ipv4SetName: 'a', ipv4SetId: FakeAwsWaf.V4_ID }, 'aws_region'],
    ['isolated Region', 'us-isob-east-1', { ipv4SetName: 'a', ipv4SetId: FakeAwsWaf.V4_ID }, 'aws_region'],
    ['no set', 'us-east-1', {}, 'aws_ipv4_set_name'],
    ['name without id', 'us-east-1', { ipv4SetName: 'shieldon-v4' }, 'aws_ipv4_set_id'],
    ['id without name', 'us-east-1', { ipv6SetId: FakeAwsWaf.V6_ID }, 'aws_ipv6_set_name'],
    ['bad name', 'us-east-1', { ipv4SetName: 'shieldon bans', ipv4SetId: FakeAwsWaf.V4_ID }, 'aws_ipv4_set_name'],
    ['upper-case id', 'us-east-1', { ipv4SetName: 'a', ipv4SetId: FakeAwsWaf.V4_ID.toUpperCase() }, 'aws_ipv4_set_id'],
    [
      'batch of zero',
      'us-east-1',
      { ipv4SetName: 'a', ipv4SetId: FakeAwsWaf.V4_ID, clock: new FrozenClock(), batchSize: 0 },
      'aws_batch_size',
    ],
    [
      'negative wait',
      'us-east-1',
      { ipv4SetName: 'a', ipv4SetId: FakeAwsWaf.V4_ID, batchSize: 10, retryMillis: -1 },
      'aws_batch_size',
    ],
  ])('refuses malformed settings without quoting a secret (%s)', (_name, region, options, key) => {
    try {
      new AwsWafIpSets(new FakeAwsWaf(), FakeAwsWaf.KEY, FakeAwsWaf.SECRET, region, options);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe(key);
      expect((error as Error).message).not.toContain(FakeAwsWaf.SECRET);

      return;
    }

    throw new Error('Not refused.');
  });

  it('refuses numbers that are not integers', () => {
    expect(
      () =>
        new AwsWafIpSets(new FakeAwsWaf(), FakeAwsWaf.KEY, FakeAwsWaf.SECRET, 'us-east-1', {
          ipv4SetName: 'a',
          ipv4SetId: FakeAwsWaf.V4_ID,
          retryMillis: 0.5,
        }),
    ).toThrow(TypeError);
  });

  it('keeps the secret key out of var_dump() and serialize()', () => {
    const list = awsWaf(new FakeAwsWaf(), [], true, 'session-secret-1');
    const dump = inspect(list, { depth: 10, showHidden: true });

    expect(dump).not.toContain(FakeAwsWaf.SECRET);
    expect(dump).not.toContain('session-secret-1');
    expect(dump).toContain('[redacted]');
    expect(() => JSON.stringify(list)).toThrow(LogicError);
  });
});

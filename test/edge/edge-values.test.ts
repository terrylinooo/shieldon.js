import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';
import { AccessToken } from '../../src/edge/access-token.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeJson } from '../../src/edge/edge-json.js';
import { EdgeLog } from '../../src/edge/edge-log.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import { EdgeSet } from '../../src/edge/edge-set.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { EdgeSyncRecord } from '../../src/edge/edge-sync-record.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { FetchEdgeHttp } from '../../src/edge/fetch-edge-http.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { MAX_TIMER_MILLIS, sleepPause, timerPause } from '../../src/edge/pause.js';
import { IpFamily } from '../../src/enums/ip-family.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError, RuntimeError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { EdgeStateValues } from '../../src/storage/edge-state-values.js';

/** What `run` writes to standard error (PHP's error log). */
async function errorLogOf(run: () => unknown): Promise<string> {
  let written = '';
  const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
    written += String(chunk);

    return true;
  });

  try {
    await run();
  } finally {
    spy.mockRestore();
  }

  return written;
}

describe('edge values', () => {
  it('keeps an entry in canonical CIDR form with its family', () => {
    const v4 = new EdgeEntry('8.8.8.8');
    const v6 = new EdgeEntry('2606:4700:0000::0001/64');

    expect(v4.cidr).toBe('8.8.8.8/32');
    expect(v4.family).toBe(IpFamily.V4);
    expect(v4.isSingleAddress()).toBe(true);
    expect(v4.notation()).toBe('8.8.8.8');
    expect(v6.cidr).toBe('2606:4700::/64');
    expect(v6.family).toBe(IpFamily.V6);
    expect(v6.notation()).toBe('2606:4700::/64');
    expect(v6.range().prefix()).toBe(64);
    expect(new EdgeEntry('::ffff:8.8.4.4').cidr).toBe('8.8.4.4/32');
    expect(Object.isFrozen(v4)).toBe(true);
  });

  it('refuses an entry that is not an address or range', () => {
    expect(() => new EdgeEntry('8.8.8.300')).toThrow(InvalidArgumentError);
  });

  it('builds an entry from a stored ban, to the second', () => {
    const since = new Date('2026-12-01T08:00:00.750Z');
    const entry = EdgeEntry.fromRule(Rule.deny('1.1.1.1', Reason.ManualBan, since));

    expect(entry.cidr).toBe('1.1.1.1/32');
    expect(entry.reason).toBe(Reason.ManualBan);
    expect(entry.since?.toISOString()).toBe('2026-12-01T08:00:00.000Z');
    expect(new EdgeEntry('1.1.1.1').since).toBeNull();
    expect(new EdgeEntry('1.1.1.1', null, since).since?.toISOString()).toBe('2026-12-01T08:00:00.000Z');
  });

  it('keeps a set of entries with their ids, versions and duplicates, and changes it in batches', () => {
    const a = new EdgeEntry('1.1.1.1');
    const b = new EdgeEntry('1.0.0.1');
    const c = new EdgeEntry('9.9.9.9');
    const set = new EdgeSet([a, b, new EdgeEntry('1.1.1.1/32')], {
      refs: { '1.1.1.1/32': 'id-a', '5.5.5.5/32': 'stray' },
      versions: { ipv4: 'v1', ipv6: 'w1' },
      duplicates: ['dup-1', 'dup-2', 'dup-1'],
    });

    expect(set.count()).toBe(2);
    expect(set.has(a)).toBe(true);
    expect(set.has(c)).toBe(false);
    expect(set.ref(a)).toBe('id-a');
    expect(set.ref(b)).toBeNull();
    expect(set.version('ipv4')).toBe('v1');
    expect(set.version('other')).toBeNull();
    expect(set.version('toString')).toBeNull();
    expect(set.duplicates()).toEqual(['dup-1', 'dup-2']);
    expect(set.withDuplicates(['dup-2']).duplicates()).toEqual(['dup-2']);
    expect(set.withDuplicates(['dup-2']).ref(a)).toBe('id-a');
    expect(Object.entries(set.withDuplicates([]).versions)).toEqual([
      ['ipv4', 'v1'],
      ['ipv6', 'w1'],
    ]);

    const after = set.with([c], [b]);

    expect(after.entries().map((entry) => entry.cidr)).toEqual(['1.1.1.1/32', '9.9.9.9/32']);
    expect(after.ref(a)).toBe('id-a');
    expect(Object.entries(after.versions)).toEqual([
      ['ipv4', 'v1'],
      ['ipv6', 'w1'],
    ]);
    expect(after.duplicates()).toEqual([]);
    expect(Object.entries(after.with([], [a], { ipv6: 'w2' }).versions)).toEqual([
      ['ipv6', 'w2'],
      ['ipv4', 'v1'],
    ]);
    expect(after.with([], [a]).ref(a)).toBeNull();
    expect(set.count()).toBe(2);
    expect(new EdgeSet([a], { refs: new Map([['1.1.1.1/32', 'from-map']]) }).ref(a)).toBe('from-map');
    expect(new EdgeSet().count()).toBe(0);
  });

  it('reads a provider answer', () => {
    const response = new EdgeResponse(201, '{"success":true}', { etag: 'W/"1"' });

    expect(response.isSuccessful()).toBe(true);
    expect(response.json()).toEqual({ success: true });
    expect(response.header('ETag')).toBe('W/"1"');
    expect(response.header('Missing')).toBeNull();
    expect(response.header('constructor')).toBeNull();
    expect(new EdgeResponse(199).isSuccessful()).toBe(false);
    expect(new EdgeResponse(300).isSuccessful()).toBe(false);
    expect(new EdgeResponse(200, 'not json').json()).toBeNull();
    expect(new EdgeResponse(200, '"text"').json()).toBeNull();
    expect(new EdgeResponse(200, '[1,2]').json()).toEqual([1, 2]);
    expect(new EdgeResponse(200).body).toBe('');
  });

  it('words failures without the secrets', () => {
    expect(EdgeSyncFailedError.invalidRequest('Cloudflare').message).toBe(
      'Cloudflare: the request could not be built; check the settings.',
    );
    expect(EdgeSyncFailedError.unreachable('Cloudflare').message).toBe('Cloudflare could not be reached.');
    expect(EdgeSyncFailedError.unreachable('Cloudflare', 'network error').message).toBe(
      'Cloudflare could not be reached (network error).',
    );
    expect(EdgeSyncFailedError.refused('Cloudflare', 502).message).toBe('Cloudflare answered with HTTP 502.');
    expect(
      EdgeSyncFailedError.refused('Cloudflare', 400, 'bad token tok-123\nin tok-1234', ['tok-123', '', 'tok-1234'])
        .message,
    ).toBe('Cloudflare answered with HTTP 400: bad token [redacted] in [redacted]');
    expect(EdgeSyncFailedError.unexpected('Cloudflare', 'no items').message).toBe(
      'Cloudflare gave an unexpected answer: no items.',
    );
    expect(EdgeSyncFailedError.operationFailed('Cloudflare').message).toBe('Cloudflare could not apply the change.');
    expect(EdgeSyncFailedError.operationFailed('Cloudflare', 'quota exceeded for s3cr3t', ['s3cr3t']).message).toBe(
      'Cloudflare could not apply the change: quota exceeded for [redacted]',
    );
    expect(EdgeSyncFailedError.stillPending('Cloudflare', 120).message).toBe(
      'Cloudflare was still applying the change after about 120 seconds; the next run picks up where it stands.',
    );
    expect(EdgeSyncFailedError.signInRefused('Azure WAF', 401).message).toBe('Azure WAF could not sign in (HTTP 401).');
    expect(EdgeSyncFailedError.tooMany('X', 3, 2, 'lower it.').message).toBe(
      'X can hold 2 entries here and 3 are wanted; lower it.',
    );
    expect(EdgeSyncFailedError.unreachable('Cloudflare').provider).toBe('Cloudflare');
    expect(EdgeSyncFailedError.unreachable('Cloudflare')).toBeInstanceOf(RuntimeError);
    expect(Array.from(EdgeSyncFailedError.refused('X', 400, 'a'.repeat(1000)).message).length).toBe(
      'X answered with HTTP 400: '.length + EdgeSyncFailedError.MAX_DETAIL,
    );
  });

  it('describes only its own exceptions in full', () => {
    expect(EdgeLog.describe(EdgeSyncFailedError.unreachable('Cloudflare'))).toBe('Cloudflare could not be reached.');
    expect(EdgeLog.describe(new InvalidEdgeSettingError('Bad cap.', 'max_entries'))).toBe('Bad cap.');
    expect(EdgeLog.describe(new RuntimeError('https://user:pass@db/'))).toBe('RuntimeError');
    expect(EdgeLog.describe(new (class extends RuntimeError {})('secret'))).toBe('an exception');
    expect(EdgeLog.describe('secret')).toBe('an exception');
    expect(new InvalidEdgeSettingError('x', 'max_entries').key).toBe('max_entries');
    expect(new InvalidEdgeSettingError('x').key).toBeNull();
    expect(new InvalidEdgeSettingError('x')).toBeInstanceOf(InvalidArgumentError);
  });

  it('reports to a closure, or to the error log, and survives a closure that fails', async () => {
    const seen: [string, string][] = [];
    await EdgeLog.report(
      (error, source) => {
        seen.push([error.message, source]);
      },
      new InvalidEdgeSettingError('Bad id.'),
      'cloudflare',
      'set up cloudflare',
    );

    expect(seen).toEqual([['Bad id.', 'cloudflare']]);

    const written = await errorLogOf(async () => {
      await EdgeLog.report(null, new RuntimeError('secret'), 'cloudflare', 'set up cloudflare');
      await EdgeLog.report(
        () => {
          throw new RuntimeError('secret');
        },
        new RuntimeError('secret'),
        'cloudflare',
        'set up cloudflare',
      );
      await EdgeLog.report(
        () => Promise.reject(new RuntimeError('secret')),
        new RuntimeError('secret'),
        'x',
        'set up x',
      );
    });

    expect(written).toContain('Shieldon could not set up cloudflare: RuntimeError');
    expect(written).toContain('Shieldon could not set up cloudflare, and the report closure failed too.');
    expect(written).toContain('Shieldon could not set up x, and the report closure failed too.');
    expect(written).not.toContain('secret');
  });

  it('keeps an access token until a minute before it expires', () => {
    const now = Timestamp.at(1_765_000_000);
    const token = AccessToken.fromResponse(
      'X',
      new EdgeResponse(200, '{"access_token": "tok", "expires_in": 3600}'),
      now,
    );

    expect(token.value.reveal()).toBe('tok');
    expect(token.expiresAt).toEqual(Timestamp.at(1_765_003_600));
    expect(token.isFreshAt(Timestamp.at(1_765_003_539))).toBe(true);
    expect(token.isFreshAt(Timestamp.at(1_765_003_540))).toBe(false);
    expect(() =>
      AccessToken.fromResponse('X', new EdgeResponse(200, '{"access_token": "tok", "expires_in": 1.5}'), now),
    ).toThrow('X gave an unexpected answer: no access token from the sign-in.');
    expect(() =>
      AccessToken.fromResponse('X', new EdgeResponse(200, '{"access_token": "tok", "expires_in": 0}'), now),
    ).toThrow('X gave an unexpected answer: no access token from the sign-in.');
  });

  it('records a sync for an admin screen', () => {
    const at = new Date('2026-12-01T08:00:00.500Z');
    const failed = EdgeSyncRecord.fromResult(new EdgeSyncResult('cf', 'Cloudflare', false, { error: 'down' }), at);
    const result = new EdgeSyncResult('cf', 'Cloudflare', false, {
      added: 2,
      removed: 1,
      unchanged: 3,
      duplicates: 1,
      excluded: { reserved: 1 },
      overCap: 4,
      held: ['1.1.1.1/32', '2.2.2.2/32'],
    });
    const record = EdgeSyncRecord.fromResult(result, at);

    expect(record.syncedAt.toISOString()).toBe('2026-12-01T08:00:00.000Z');
    expect([record.name, record.provider, record.added, record.removed, record.unchanged, record.duplicates]).toEqual([
      'cf',
      'Cloudflare',
      2,
      1,
      3,
      1,
    ]);
    expect(record.excluded).toEqual({ reserved: 1 });
    expect(record.overCap).toBe(4);
    expect(record.held).toBe(2);
    expect(record.succeeded()).toBe(true);
    expect(failed.succeeded()).toBe(false);
    expect(failed.held).toBeNull();
    expect(new EdgeSyncRecord('a', 'A', at).added).toBe(0);
  });

  it('keeps the exclusion counts a store holds by any name, as PHP types them array<string, int>', () => {
    const excluded = EdgeStateValues.decodeExcluded('{"reserved":1,"from_a_newer_version":2}');
    const record = new EdgeSyncRecord('cf', 'Cloudflare', new Date(0), { excluded });

    expect(record.excluded).toEqual({ reserved: 1, from_a_newer_version: 2 });
    expectTypeOf(record.excluded).toEqualTypeOf<Readonly<Record<string, number>>>();
    expectTypeOf(
      EdgeSyncRecord.fromResult(new EdgeSyncResult('cf', 'Cloudflare', true), new Date(0)).excluded,
    ).toEqualTypeOf<Readonly<Record<string, number>>>();
  });

  it('reads and writes the JSON the providers speak', () => {
    expect(EdgeJson.dig({ a: { b: null } }, 'a', 'b')).toBeNull();
    expect(EdgeJson.dig({ a: [1] }, 'a', '0')).toBe(1);
    expect(EdgeJson.dig('text', 'a')).toBeNull();
    expect(EdgeJson.encode({ url: 'https://x/y' })).toBe('{"url":"https://x/y"}');
    expect(() => EdgeJson.encode({ n: Number.NaN })).toThrow(TypeError);
    expect(EdgeJson.strings(['a', 'b'])).toEqual(['a', 'b']);
    expect(EdgeJson.strings({ 0: 'a' })).toEqual(['a']);
    expect(EdgeJson.strings(['a', 1])).toBeNull();
    expect(EdgeJson.strings('a')).toBeNull();
  });
});

describe("the drivers' pause", () => {
  it('waits a pause longer than one Node timer takes in steps, so it lasts as long as asked', async () => {
    const steps: number[] = [];
    const pause = timerPause((millis) => {
      steps.push(millis);

      return Promise.resolve();
    });

    await pause(0);
    await pause(250);
    await pause(MAX_TIMER_MILLIS);
    await pause(2 * MAX_TIMER_MILLIS + 5);

    expect(steps).toEqual([0, 250, MAX_TIMER_MILLIS, MAX_TIMER_MILLIS, MAX_TIMER_MILLIS, 5]);
    expect(FetchEdgeHttp.MAX_TIMEOUT).toBe(MAX_TIMER_MILLIS);
  });

  it('sleeps on a timer by default', async () => {
    const started = performance.now();

    await sleepPause(20);

    expect(performance.now() - started).toBeGreaterThanOrEqual(15);
  });
});

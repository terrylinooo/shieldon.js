import { generateKeyPairSync } from 'node:crypto';
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import { EdgeSet } from '../../src/edge/edge-set.js';
import { EdgeSync } from '../../src/edge/edge-sync.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { GoogleAddressGroups, type GoogleAddressGroupsOptions } from '../../src/edge/google-address-groups.js';
import { GoogleServiceAccount } from '../../src/edge/google-service-account.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { Reason } from '../../src/enums/reason.js';
import { LogicError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeGoogleCloud } from '../fakes/fake-google-cloud.js';
import { ScriptedEdgeHttp } from '../fakes/scripted-edge-http.js';

interface CloudArmorOptions {
  pauses?: number[];
  clock?: FrozenClock;
  ipv6?: boolean;
  maxPolls?: number;
}

function cloudArmor(http: EdgeHttp, options: CloudArmorOptions = {}): GoogleAddressGroups {
  const { pauses = [], clock = new FrozenClock(1_765_000_000), ipv6 = true, maxPolls = 120 } = options;

  return new GoogleAddressGroups(http, new GoogleServiceAccount(FakeGoogleCloud.serviceAccountKey()), {
    ipv4Group: 'shieldon-v4',
    ipv6Group: ipv6 ? 'shieldon-v6' : null,
    clock,
    maxPolls,
    pause: (millis) => {
      pauses.push(millis);
    },
  });
}

/** An EdgeHttp that signs in, then answers `answer` for the API. */
function signedIn(answer: (method: string, url: string) => EdgeResponse, token = 't'): ScriptedEdgeHttp {
  return new ScriptedEdgeHttp((method, url) =>
    url.includes('oauth2')
      ? new EdgeResponse(200, JSON.stringify({ access_token: token, expires_in: 3600 }))
      : answer(method, url),
  );
}

async function expectGoogleFailure(run: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(EdgeSyncFailedError);
    expect((error as Error).message).toBe(message);
    expect((error as Error).message).not.toContain(FakeGoogleCloud.TOKEN);
    expect((error as EdgeSyncFailedError).provider).toBe('Google Cloud Armor');

    return;
  }

  throw new Error('Nothing was thrown.');
}

function cidrs(set: EdgeSet): string[] {
  return set.entries().map((entry) => entry.cidr);
}

async function summary(sync: EdgeSync, dryRun = false): Promise<string> {
  return (await sync.run(dryRun)).get('google')?.summary() ?? '';
}

describe('GoogleAddressGroups', () => {
  it("signs in with a JWT the account's key signs, and keeps the token until it is about to expire", async () => {
    const api = new FakeGoogleCloud();
    const clock = new FrozenClock(1_765_000_000);
    const groups = cloudArmor(api, { clock });

    await groups.read();
    await groups.read();

    expect(api.signIns()).toBe(1);
    expect(api.assertions[0]).toStrictEqual({
      iss: FakeGoogleCloud.EMAIL,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_765_000_000,
      exp: 1_765_003_600,
    });
    expect(Object.keys(api.assertions[0] ?? {})).toEqual(['iss', 'scope', 'aud', 'iat', 'exp']);
    expect(api.requests[0]?.url).toBe('https://oauth2.googleapis.com/token');
    expect(api.requests[0]?.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(api.requests[1]?.headers['Authorization']).toBe(`Bearer ${FakeGoogleCloud.TOKEN}`);

    clock.advance(3599 - 61);
    await groups.read();

    expect(api.signIns()).toBe(1);

    clock.advance(1);
    await groups.read();

    expect(api.signIns()).toBe(2);
    expect(api.assertions[1]?.['iat']).toBe(1_765_003_539);
  });

  it('reads both address groups', async () => {
    const api = new FakeGoogleCloud();
    api.items('shieldon-v4').push('192.0.2.44', '198.51.100.0/24', '192.0.2.44/32');
    api.items('shieldon-v6').push('2001:db8::/48');

    const set = await cloudArmor(api).read();

    expect(cidrs(set)).toEqual(['192.0.2.44/32', '198.51.100.0/24', '2001:db8::/48']);
    expect(set.ref(new EdgeEntry('192.0.2.44'))).toBe('192.0.2.44');
    expect(set.duplicates()).toEqual(['ipv4 192.0.2.44/32']);
    expect(api.calls()).toEqual([
      'GET projects/acme-prod/locations/global/addressGroups/shieldon-v4',
      'GET projects/acme-prod/locations/global/addressGroups/shieldon-v6',
    ]);
  });

  it('removes items as Google holds them and adds the new ones, waiting for each operation', async () => {
    const api = new FakeGoogleCloud();
    api.items('shieldon-v4').push('192.0.2.44/32', '198.51.100.0/24', '192.0.2.44');
    const pauses: number[] = [];
    const groups = cloudArmor(api, { pauses });
    const current = await groups.read();

    const after = await groups.apply(
      current,
      [new EdgeEntry('203.0.113.9', Reason.ManualBan), new EdgeEntry('2001:db8::/48')],
      [new EdgeEntry('198.51.100.0/24'), new EdgeEntry('203.0.113.200')],
    );
    const group = 'projects/acme-prod/locations/global/addressGroups/';
    const operation = 'projects/acme-prod/locations/global/operations/operation-';

    expect(api.items('shieldon-v4')).toEqual(['192.0.2.44/32', '203.0.113.9']);
    expect(api.items('shieldon-v6')).toEqual(['2001:db8::/48']);
    expect(api.calls().slice(2)).toEqual([
      `POST ${group}shieldon-v4:removeItems`,
      `GET ${operation}1`,
      `POST ${group}shieldon-v4:addItems`,
      `GET ${operation}2`,
      `POST ${group}shieldon-v6:addItems`,
      `GET ${operation}3`,
    ]);
    expect(JSON.parse(api.requests[3]?.body ?? '')).toEqual({
      items: ['192.0.2.44', '198.51.100.0/24', '203.0.113.200'],
    });
    expect(api.requests[3]?.headers['Content-Type']).toBe('application/json');
    expect(pauses).toEqual([1000, 1000, 1000]);
    expect(cidrs(after)).toEqual(['192.0.2.44/32', '203.0.113.9/32', '2001:db8::/48']);
    expect(after.duplicates()).toEqual([]);
  });

  it('does not poll an operation that is done at once, nor call for an empty batch', async () => {
    const api = new FakeGoogleCloud();
    api.pendingPolls = 0;
    const pauses: number[] = [];
    const groups = cloudArmor(api, { pauses });

    await groups.apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);
    await groups.apply(new EdgeSet(), [], []);

    expect(api.calls()).toEqual(['POST projects/acme-prod/locations/global/addressGroups/shieldon-v4:addItems']);
    expect(pauses).toEqual([]);
  });

  it('reports an operation that failed or is still running', async () => {
    const api = new FakeGoogleCloud();
    api.failWith = 'Address group capacity exceeded.';

    await expectGoogleFailure(
      () => cloudArmor(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Google Cloud Armor could not apply the change: Address group capacity exceeded.',
    );

    api.failWith = null;
    api.pendingPolls = 10;

    await expectGoogleFailure(
      () => cloudArmor(api, { maxPolls: 3 }).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Google Cloud Armor was still applying the change after about 3 seconds; the next run picks up where it stands.',
    );
  });

  it('reports an operation error without a message', async () => {
    const http = signedIn(
      () =>
        new EdgeResponse(
          200,
          '{"name": "projects/p1234/locations/global/operations/op-1", "done": true, "error": {"code": 13}}',
        ),
    );

    await expectGoogleFailure(
      () => cloudArmor(http).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Google Cloud Armor could not apply the change.',
    );
  });

  it("syncs the address groups with the site's permanent bans, end to end", async () => {
    const clock = new FrozenClock(1_765_000_000);
    const rules = new InMemoryRuleRepository(clock);
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    await rules.save(Rule.deny('2606:4700::1', Reason.ManualBan, clock.now()));
    const api = new FakeGoogleCloud();
    api.pendingPolls = 0;
    api.items('shieldon-v4').push('3.3.3.3');
    const sync = new EdgeSync(new DesiredBlocklist(rules), { google: cloudArmor(api) });

    expect(await summary(sync, true)).toBe(
      'google (Google Cloud Armor): dry run, would add 2 and remove 1, 0 unchanged',
    );
    expect(await summary(sync)).toBe('google (Google Cloud Armor): 2 added, 1 removed, 0 unchanged');
    expect(api.items('shieldon-v4')).toEqual(['1.1.1.1']);
    expect(api.items('shieldon-v6')).toEqual(['2606:4700::1']);
    expect(await summary(sync)).toBe('google (Google Cloud Armor): 0 added, 0 removed, 2 unchanged');
  });

  it('removes a hand-made IPv4-mapped item from the IPv6 group it is in, and adds the IPv4 ban', async () => {
    const clock = new FrozenClock(1_765_000_000);
    const rules = new InMemoryRuleRepository(clock);
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    const api = new FakeGoogleCloud();
    api.pendingPolls = 0;
    api.items('shieldon-v6').push('::ffff:1.1.1.1');
    const groups = cloudArmor(api);

    expect((await groups.read()).entries()).toEqual([]);
    expect((await groups.read()).duplicates()).toEqual(['ipv6 ::ffff:1.1.1.1']);

    const sync = new EdgeSync(new DesiredBlocklist(rules), { google: groups });

    expect(await summary(sync)).toBe('google (Google Cloud Armor): 1 added, 1 removed, 0 unchanged; 1 duplicate items');
    expect(api.items('shieldon-v4')).toEqual(['1.1.1.1']);
    expect(api.items('shieldon-v6')).toEqual([]);
    expect((await groups.read()).duplicates()).toEqual([]);
  });

  it('holds the versions it has a group for', () => {
    const groups = cloudArmor(new FakeGoogleCloud(), { ipv6: false });

    expect(groups.normalize(new EdgeEntry('2001:db8::1'))).toBeNull();
    expect(groups.normalize(new EdgeEntry('1.1.1.1'))).not.toBeNull();
    expect(groups.provider()).toBe('Google Cloud Armor');
    expect(groups.batchSize()).toBe(1000);
    expect(groups.projectId).toBe('acme-prod');
  });

  it("reports Google's errors with the token redacted", async () => {
    const http = signedIn(
      () =>
        FakeGoogleCloud.error(
          403,
          'PERMISSION_DENIED',
          `Permission 'networksecurity.addressGroups.get' denied for ${FakeGoogleCloud.TOKEN}`,
        ),
      FakeGoogleCloud.TOKEN,
    );

    await expectGoogleFailure(
      () => cloudArmor(http).read(),
      "Google Cloud Armor answered with HTTP 403: PERMISSION_DENIED: Permission 'networksecurity.addressGroups.get' denied for [redacted]",
    );
  });

  it.each<[string, EdgeResponse, string]>([
    [
      'invalid grant',
      new EdgeResponse(400, '{"error": "invalid_grant", "error_description": "Invalid JWT Signature."}'),
      'Google Cloud Armor could not sign in (HTTP 400): invalid_grant: Invalid JWT Signature.',
    ],
    [
      'error only',
      new EdgeResponse(401, '{"error": "invalid_client"}'),
      'Google Cloud Armor could not sign in (HTTP 401): invalid_client',
    ],
    ['HTML', new EdgeResponse(502, '<html>'), 'Google Cloud Armor could not sign in (HTTP 502).'],
    [
      'no token',
      new EdgeResponse(200, '{"token_type": "Bearer"}'),
      'Google Cloud Armor gave an unexpected answer: no access token from the sign-in.',
    ],
    [
      'no expiry',
      new EdgeResponse(200, '{"access_token": "t"}'),
      'Google Cloud Armor gave an unexpected answer: no access token from the sign-in.',
    ],
    [
      'token with a space',
      new EdgeResponse(200, '{"access_token": "a b", "expires_in": 60}'),
      'Google Cloud Armor gave an unexpected answer: no access token from the sign-in.',
    ],
  ])('reports a sign-in Google refuses (%s)', async (_name, answer, message) => {
    const http = new ScriptedEdgeHttp(() => answer);

    await expectGoogleFailure(() => cloudArmor(http).read(), message);
  });

  it('takes an expiry sent as a numeric string', async () => {
    const http = new ScriptedEdgeHttp((_method, url) =>
      url.includes('oauth2')
        ? new EdgeResponse(200, '{"access_token": "t", "expires_in": "3600"}')
        : new EdgeResponse(200, '{"type": "IPV4"}'),
    );

    expect((await cloudArmor(http, { ipv6: false }).read()).count()).toBe(0);
  });

  it.each<[string, EdgeResponse, string]>([
    ['not JSON', new EdgeResponse(200, 'oops'), 'Google Cloud Armor answered with HTTP 200.'],
    [
      'wrong type',
      new EdgeResponse(200, '{"type": "IPV6"}'),
      'Google Cloud Armor gave an unexpected answer: the ipv4 address group "shieldon-v4" is not of type IPV4; give each address version its own group.',
    ],
    [
      'items not a list',
      new EdgeResponse(200, '{"type": "IPV4", "items": "1.1.1.1"}'),
      'Google Cloud Armor gave an unexpected answer: the address group items are not a list.',
    ],
    [
      'unreadable item',
      new EdgeResponse(200, '{"type": "IPV4", "items": ["nope"]}'),
      'Google Cloud Armor gave an unexpected answer: an item that cannot be read.',
    ],
  ])('refuses answers it does not understand (%s)', async (_name, answer, message) => {
    await expectGoogleFailure(() => cloudArmor(signedIn(() => answer)).read(), message);
  });

  it.each<[string, string]>([
    ['none', '{}'],
    ['another host', '{"name": "https://evil.example/x"}'],
    ['a path', '{"name": "projects/p/locations/global/operations/../../addressGroups/x"}'],
  ])('refuses a change without a usable operation name (%s)', async (_name, answer) => {
    const http = signedIn(() => new EdgeResponse(200, answer));

    await expectGoogleFailure(
      () => cloudArmor(http).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Google Cloud Armor gave an unexpected answer: no operation name for the change.',
    );
  });

  it('waits with usleep by default and takes the project from the settings', async () => {
    const api = new FakeGoogleCloud();
    const groups = new GoogleAddressGroups(api, new GoogleServiceAccount(FakeGoogleCloud.serviceAccountKey(null)), {
      ipv4Group: 'shieldon-v4',
      projectId: 'acme-prod',
      pollMillis: 1,
    });

    await groups.apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(api.items('shieldon-v4')).toEqual(['203.0.113.9']);
  });

  it.each<[string, string | null, GoogleAddressGroupsOptions, string]>([
    ['no project', null, { ipv4Group: 'a' }, 'google_project_id'],
    ['bad project', FakeGoogleCloud.PROJECT, { ipv4Group: 'a', projectId: 'Acme Prod' }, 'google_project_id'],
    ['bad location', FakeGoogleCloud.PROJECT, { ipv4Group: 'a', location: 'Global/x' }, 'google_location'],
    ['no group', FakeGoogleCloud.PROJECT, {}, 'google_ipv4_group'],
    ['bad group', FakeGoogleCloud.PROJECT, { ipv6Group: 'a/b' }, 'google_ipv6_group'],
    ['batch too large', FakeGoogleCloud.PROJECT, { ipv4Group: 'a', batchSize: 20_001 }, 'google_batch_size'],
    ['no polls', FakeGoogleCloud.PROJECT, { ipv4Group: 'a', maxPolls: 0 }, 'google_batch_size'],
  ])('refuses malformed settings (%s)', (_name, project, options, key) => {
    try {
      new GoogleAddressGroups(
        new FakeGoogleCloud(),
        new GoogleServiceAccount(FakeGoogleCloud.serviceAccountKey(project)),
        options,
      );
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe(key);

      return;
    }

    throw new Error('Not refused.');
  });

  it('refuses numbers that are not integers', () => {
    expect(
      () =>
        new GoogleAddressGroups(new FakeGoogleCloud(), new GoogleServiceAccount(FakeGoogleCloud.serviceAccountKey()), {
          ipv4Group: 'a',
          maxPolls: 1.5,
        }),
    ).toThrow(TypeError);
  });

  it.each<[string, string]>([
    ['not JSON', '-----BEGIN PRIVATE KEY-----'],
    ['a user key', '{"type": "authorized_user", "client_email": "a@b", "private_key": "x"}'],
    ['no email', '{"type": "service_account", "private_key": "x"}'],
    [
      'unreadable key',
      '{"type": "service_account", "client_email": "a@b.c", "private_key": "-----BEGIN PRIVATE KEY-----\\nnope\\n-----END PRIVATE KEY-----"}',
    ],
  ])("refuses a key that is not a service account's, without quoting it (%s)", (_name, json) => {
    try {
      new GoogleServiceAccount(json);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe('google_credentials');
      expect((error as Error).message).not.toContain('PRIVATE');

      return;
    }

    throw new Error('Not refused.');
  });

  it('sends a key RS256 cannot sign with unsigned, and reports the sign-in Google refuses', async () => {
    const key = JSON.parse(FakeGoogleCloud.serviceAccountKey()) as Record<string, string>;
    key['private_key'] = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    const account = new GoogleServiceAccount(JSON.stringify(key));

    expect(account.assertion(1_765_000_000)).toMatch(/^[\w-]+\.[\w-]+\.$/);
    await expectGoogleFailure(
      () => account.accessToken(new FakeGoogleCloud(), new FrozenClock(1_765_000_000)),
      'Google Cloud Armor could not sign in (HTTP 400): invalid_grant: Invalid JWT Signature.',
    );
  });

  it('keeps the private key and the token out of var_dump() and serialize()', async () => {
    const api = new FakeGoogleCloud();
    const account = new GoogleServiceAccount(FakeGoogleCloud.serviceAccountKey());
    await account.accessToken(api, new FrozenClock(1_765_000_000));
    const dump = inspect(account, { depth: 10, showHidden: true });

    expect(dump).not.toContain('PRIVATE KEY');
    expect(dump).not.toContain(FakeGoogleCloud.TOKEN);
    expect(dump).toContain('[redacted]');
    expect(() => JSON.stringify(account)).toThrow(LogicError);
  });
});

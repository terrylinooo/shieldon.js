import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { AzureClientCredentials } from '../../src/edge/azure-client-credentials.js';
import { AzureWafPolicy, type AzureWafPolicyOptions } from '../../src/edge/azure-waf-policy.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import { EdgeSet } from '../../src/edge/edge-set.js';
import { EdgeSync } from '../../src/edge/edge-sync.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { FetchEdgeHttp } from '../../src/edge/fetch-edge-http.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { AzureMatchVariable } from '../../src/enums/azure-match-variable.js';
import { AzureWafPolicyType } from '../../src/enums/azure-waf-policy-type.js';
import { Reason } from '../../src/enums/reason.js';
import { LogicError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeAzure } from '../fakes/fake-azure.js';
import { ScriptedEdgeHttp } from '../fakes/scripted-edge-http.js';

function azureCredentials(secret = FakeAzure.SECRET): AzureClientCredentials {
  return new AzureClientCredentials(FakeAzure.TENANT, FakeAzure.CLIENT, secret);
}

interface AzureWafOptions {
  pauses?: number[];
  frontDoor?: boolean;
  credentials?: AzureClientCredentials;
  maxRules?: number;
  valuesPerRule?: number | null;
  matchVariable?: AzureMatchVariable;
  ipv6?: boolean;
  maxPolls?: number;
  clock?: FrozenClock;
}

function azureWaf(http: EdgeHttp, options: AzureWafOptions = {}): AzureWafPolicy {
  const { pauses = [], frontDoor = true } = options;

  return new AzureWafPolicy(
    http,
    options.credentials ?? azureCredentials(),
    FakeAzure.SUBSCRIPTION,
    'rg-web',
    frontDoor ? 'ShieldonPolicy' : 'shieldon-policy',
    {
      type: frontDoor ? AzureWafPolicyType.FrontDoor : AzureWafPolicyType.ApplicationGateway,
      maxRules: options.maxRules ?? 10,
      valuesPerRule: options.valuesPerRule ?? null,
      matchVariable: options.matchVariable ?? AzureMatchVariable.SocketAddr,
      ipv6: options.ipv6 ?? false,
      clock: options.clock ?? new FrozenClock(1_765_000_000),
      maxPolls: options.maxPolls ?? 120,
      pause: (millis) => {
        pauses.push(millis);
      },
    },
  );
}

/** An EdgeHttp that signs in, then answers `answer` for the API. */
function signedIn(answer: (method: string, url: string) => EdgeResponse | undefined): ScriptedEdgeHttp {
  return new ScriptedEdgeHttp((method, url) =>
    url.includes('login')
      ? new EdgeResponse(200, `{"access_token": "${FakeAzure.TOKEN}", "expires_in": 3600}`)
      : (answer(method, url) ?? new EdgeResponse(500)),
  );
}

async function expectAzureFailure(run: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(EdgeSyncFailedError);
    expect((error as Error).message).toBe(message);
    expect((error as Error).message).not.toContain(FakeAzure.SECRET);
    expect((error as EdgeSyncFailedError).provider).toBe('Azure WAF');

    return;
  }

  throw new Error('Nothing was thrown.');
}

function frontDoorRule(name: string, priority: number, values: string[]): Record<string, unknown> {
  return {
    name,
    priority,
    enabledState: 'Enabled',
    ruleType: 'MatchRule',
    matchConditions: [{ matchVariable: 'SocketAddr', operator: 'IPMatch', negateCondition: false, matchValue: values }],
    action: 'Block',
  };
}

function cidrs(set: EdgeSet): string[] {
  return set.entries().map((entry) => entry.cidr);
}

async function summary(sync: EdgeSync): Promise<string> {
  return (await sync.run()).get('azure')?.summary() ?? '';
}

describe('AzureWafPolicy', () => {
  it('signs in with the client secret and keeps the token until it is about to expire', async () => {
    const api = new FakeAzure();
    const clock = new FrozenClock(1_765_000_000);
    const waf = azureWaf(api, { clock });

    await waf.read();
    await waf.read();
    clock.advance(3599 - 60);
    await waf.read();

    expect(api.signIns).toBe(2);
    expect(api.requests[0]?.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(api.requests[1]?.headers['Authorization']).toBe(`Bearer ${FakeAzure.TOKEN}`);
  });

  it('reports a sign-in Entra ID refuses, with the secret redacted', async () => {
    const http = new ScriptedEdgeHttp(
      () =>
        new EdgeResponse(
          401,
          JSON.stringify({
            error: 'invalid_client',
            error_description: `AADSTS7000215: Invalid client secret provided: ${FakeAzure.SECRET}`,
          }),
        ),
    );

    await expectAzureFailure(
      () => azureWaf(http).read(),
      'Azure WAF could not sign in (HTTP 401): invalid_client: AADSTS7000215: Invalid client secret provided: [redacted]',
    );
  });

  it("reads only Shieldon's rules, with the policy's etag", async () => {
    const api = new FakeAzure();
    api.setRules([
      ...api.rules(),
      frontDoorRule('ShieldonBans1', 90, ['192.0.2.44', '198.51.100.7/32']),
      frontDoorRule('ShieldonBans2', 91, ['192.0.2.44/32', '2001:db8::/48']),
      frontDoorRule('ShieldonBansOld', 200, ['203.0.113.1']),
    ]);

    const set = await azureWaf(api).read();

    expect(cidrs(set)).toEqual(['192.0.2.44/32', '198.51.100.7/32', '2001:db8::/48']);
    expect(set.duplicates()).toEqual(['192.0.2.44/32']);
    expect(set.version('policy')).toBe('W/"2"');
  });

  it('splits the entries across rules and keeps everything else in the policy as it was', async () => {
    const api = new FakeAzure();
    api.setRules([
      ...api.rules(),
      frontDoorRule('ShieldonBans1', 90, ['192.0.2.44', '192.0.2.45']),
      frontDoorRule('ShieldonBans3', 92, ['192.0.2.46']),
    ]);
    const waf = azureWaf(api, { valuesPerRule: 2 });
    const current = await waf.read();

    const after = await waf.apply(
      current,
      [new EdgeEntry('203.0.113.9', Reason.ManualBan), new EdgeEntry('203.0.113.0/28')],
      [new EdgeEntry('192.0.2.45')],
    );
    const last = api.requests.at(-1);
    const put = JSON.parse(last?.body ?? '') as {
      tags: unknown;
      sku: { name: string };
      properties: { managedRules: { managedRuleSets: { ruleSetType: string }[] } };
    };

    expect(api.ours()).toEqual({
      ShieldonBans1: [90, ['192.0.2.44', '192.0.2.46']],
      ShieldonBans2: [91, ['203.0.113.9', '203.0.113.0/28']],
    });
    expect(Object.keys(api.ours())).toEqual(['ShieldonBans1', 'ShieldonBans2']);
    expect(api.rules()[0]?.name).toBe('AllowOffice');
    expect(api.rules()[1]).toStrictEqual(frontDoorRule('ShieldonBans1', 90, ['192.0.2.44', '192.0.2.46']));
    expect(put.tags).toEqual({});
    expect(put.sku.name).toBe('Premium_AzureFrontDoor');
    expect(put.properties.managedRules.managedRuleSets[0]?.ruleSetType).toBe('Microsoft_DefaultRuleSet');
    expect(last?.headers['If-Match']).toBe('W/"2"');
    expect(after.version('policy')).toBe('W/"3"');
    expect(cidrs(after)).toEqual(['192.0.2.44/32', '192.0.2.46/32', '203.0.113.9/32', '203.0.113.0/28']);

    await waf.apply(
      after,
      [],
      [
        new EdgeEntry('192.0.2.44'),
        new EdgeEntry('192.0.2.46'),
        new EdgeEntry('203.0.113.9'),
        new EdgeEntry('203.0.113.0/28'),
      ],
    );

    expect(api.ours()).toEqual({});
    expect(api.rules()).toHaveLength(1);
  });

  it('writes Application Gateway rules in its own shape, IPv4 only', async () => {
    const api = new FakeAzure(false);
    const waf = azureWaf(api, { frontDoor: false });

    await waf.apply(await waf.read(), [new EdgeEntry('203.0.113.9')], []);

    expect(api.rules()[1]).toStrictEqual({
      name: 'ShieldonBans1',
      priority: 90,
      state: 'Enabled',
      ruleType: 'MatchRule',
      matchConditions: [
        { matchVariables: [{ variableName: 'RemoteAddr' }], operator: 'IPMatch', matchValues: ['203.0.113.9'] },
      ],
      action: 'Block',
    });
    expect(Object.keys(api.rules()[1] ?? {})).toEqual([
      'name',
      'priority',
      'state',
      'ruleType',
      'matchConditions',
      'action',
    ]);
    expect((await waf.read()).count()).toBe(1);
    expect(waf.normalize(new EdgeEntry('2001:db8::1'))).toBeNull();
    expect(azureWaf(api, { frontDoor: false, ipv6: true }).normalize(new EdgeEntry('2001:db8::1'))).toBeNull();
    expect(waf.batchSize()).toBe(5400);
    expect(waf.valuesPerRule).toBe(540);
  });

  it('takes IPv6 on Front Door only when asked, and compares the address chosen', async () => {
    const api = new FakeAzure();
    const waf = azureWaf(api, { ipv6: true, matchVariable: AzureMatchVariable.RemoteAddr });

    await waf.apply(new EdgeSet(), [new EdgeEntry('2001:db8::1')], []);

    expect(azureWaf(api).normalize(new EdgeEntry('2001:db8::1'))).toBeNull();
    expect(waf.normalize(new EdgeEntry('2001:db8::1'))).not.toBeNull();
    expect((api.rules()[1]?.matchConditions[0] as Record<string, unknown>)['matchVariable']).toBe('RemoteAddr');
    expect(waf.provider()).toBe('Azure WAF');
    expect(waf.batchSize()).toBe(6000);
  });

  it('creates the Front Door rule list when the policy has none', async () => {
    const api = new FakeAzure();
    delete api.properties()['customRules'];

    await azureWaf(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(api.ours()).toEqual({ ShieldonBans1: [90, ['203.0.113.9']] });
  });

  it('reads again and keeps a change made meanwhile when the etag is stale', async () => {
    const api = new FakeAzure();
    const pauses: number[] = [];
    let puts = 0;
    api.beforePut = (fake) => {
      if (puts++ === 0) {
        fake.setRules([...fake.rules(), frontDoorRule('ShieldonBans1', 90, ['9.9.9.9'])]);
      }
    };

    await azureWaf(api, { pauses }).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(api.ours()).toEqual({ ShieldonBans1: [90, ['9.9.9.9', '203.0.113.9']] });
    expect(pauses).toEqual([1000]);
    expect(api.requests.filter((request) => request.method === 'PUT')).toHaveLength(2);
  });

  it('gives up after three conflicts', async () => {
    const api = new FakeAzure();
    api.beforePut = (fake) => {
      fake.setRules(fake.rules());
    };

    await expectAzureFailure(
      () => azureWaf(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Azure WAF answered with HTTP 412: PreconditionFailed: The condition specified using HTTP conditional header(s) is not met.',
    );
  });

  it('waits for a Front Door update Azure accepted to finish', async () => {
    const api = new FakeAzure();
    api.accepted = true;
    api.updatingReads = 2;
    const pauses: number[] = [];

    const after = await azureWaf(api, { pauses }).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(pauses).toEqual([1000, 1000]);
    expect(after.version('policy')).toBe(api.policy['etag']);

    api.updatingReads = 10;

    await expectAzureFailure(
      () => azureWaf(api, { maxPolls: 2 }).apply(new EdgeSet(), [new EdgeEntry('203.0.113.10')], []),
      'Azure WAF was still applying the change after about 2 seconds; the next run picks up where it stands.',
    );
  });

  it('reports an update that ended Failed', async () => {
    let calls = 0;
    const policy = '{"properties": {"customRules": {"rules": []}}, "etag": "e1"}';
    const http = signedIn((method) => {
      if (method === 'PUT') {
        return new EdgeResponse(202, '');
      }

      return ++calls === 1
        ? new EdgeResponse(200, policy)
        : new EdgeResponse(200, '{"properties": {"provisioningState": "Failed"}}');
    });

    await expectAzureFailure(
      () => azureWaf(http).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Azure WAF could not apply the change: the policy update ended Failed',
    );
  });

  it('takes the etag from the header and writes without If-Match when there is none', async () => {
    const answers = [
      new EdgeResponse(200, '{"properties": {}}', { etag: 'from-header' }),
      new EdgeResponse(200, '{"properties": {}}'),
      new EdgeResponse(200, '{"properties": {}}'),
      new EdgeResponse(200, '{"properties": {"provisioningState": "Succeeded"}}'),
    ];
    const http = signedIn(() => answers.shift());
    const waf = azureWaf(http);

    expect((await waf.read()).version('policy')).toBe('from-header');

    const after = await waf.apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(http.requests[3]?.headers).not.toHaveProperty('If-Match');
    expect(after.version('policy')).toBe('');
  });

  it('refuses more entries than the rules hold', async () => {
    const api = new FakeAzure();

    await expectAzureFailure(
      () =>
        azureWaf(api, { maxRules: 1, valuesPerRule: 2 }).apply(
          new EdgeSet(),
          [new EdgeEntry('203.0.113.1'), new EdgeEntry('203.0.113.2'), new EdgeEntry('203.0.113.3')],
          [],
        ),
      'Azure WAF can hold 2 entries here and 3 are wanted; raise azure_max_rules (a policy holds 100 custom rules) or lower max_entries.',
    );
  });

  it('refuses to take over a priority another rule holds', async () => {
    const api = new FakeAzure();
    api.setRules([
      ...api.rules(),
      { name: 'Geo', priority: 95, ruleType: 'MatchRule', action: 'Block', matchConditions: [] },
    ]);

    await expectAzureFailure(
      () => azureWaf(api).apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []),
      'Azure WAF gave an unexpected answer: the custom rule "Geo" has priority 95, which is kept for Shieldon\'s rules (90 to 99); move it or change azure_first_priority.',
    );
  });

  it("syncs the policy with the site's permanent bans, end to end", async () => {
    const clock = new FrozenClock(1_765_000_000);
    const rules = new InMemoryRuleRepository(clock);
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    await rules.save(Rule.deny('2606:4700::1', Reason.ManualBan, clock.now()));
    const api = new FakeAzure();
    api.setRules([...api.rules(), frontDoorRule('ShieldonBans1', 90, ['3.3.3.3'])]);
    const sync = new EdgeSync(new DesiredBlocklist(rules), { azure: azureWaf(api) });

    expect(await summary(sync)).toBe('azure (Azure WAF): 1 added, 1 removed, 0 unchanged; left out: 1 unsupported');
    expect(api.ours()).toEqual({ ShieldonBans1: [90, ['1.1.1.1']] });
    expect(await summary(sync)).toBe('azure (Azure WAF): 0 added, 0 removed, 1 unchanged; left out: 1 unsupported');
  });

  it.each<[string, EdgeResponse, string]>([
    [
      'ARM error',
      FakeAzure.error(403, 'AuthorizationFailed', 'The client does not have authorization to perform action.'),
      'Azure WAF answered with HTTP 403: AuthorizationFailed: The client does not have authorization to perform action.',
    ],
    [
      'Front Door error',
      new EdgeResponse(400, '{"code": "BadRequest", "message": "Invalid policy"}'),
      'Azure WAF answered with HTTP 400: BadRequest: Invalid policy',
    ],
    ['HTML', new EdgeResponse(503, '<html>'), 'Azure WAF answered with HTTP 503.'],
    ['not an object', new EdgeResponse(200, '[]'), 'Azure WAF gave an unexpected answer: a policy without properties.'],
    [
      'no properties',
      new EdgeResponse(200, '{"name": "x"}'),
      'Azure WAF gave an unexpected answer: a policy without properties.',
    ],
    [
      'unreadable value',
      new EdgeResponse(
        200,
        '{"properties": {"customRules": {"rules": [{"name": "ShieldonBans1", "matchConditions": [{"operator": "IPMatch", "matchValue": ["nope"]}]}]}}}',
      ),
      "Azure WAF gave an unexpected answer: a value of Shieldon's rules that is not an IP address.",
    ],
  ])("reports Azure's errors (%s)", async (_name, answer, message) => {
    await expectAzureFailure(() => azureWaf(signedIn(() => answer)).read(), message);
  });

  it('refuses a policy whose answer is not UTF-8, as json_decode() does', async () => {
    const policy = new TextEncoder().encode(
      '{"etag": "e1", "properties": {"customRules": {"rules": []}, "note": "##"}}',
    );
    const at = policy.indexOf(0x23);
    policy.set([0xff, 0xfe], at);
    const http = new FetchEdgeHttp({
      fetch: (url) =>
        Promise.resolve(
          url.includes('login')
            ? new Response(`{"access_token": "${FakeAzure.TOKEN}", "expires_in": 3600}`)
            : new Response(policy),
        ),
    });

    await expectAzureFailure(
      () => azureWaf(http).read(),
      'Azure WAF gave an unexpected answer: a policy without properties.',
    );
  });

  it('skips conditions of its rules that are not IP matches', async () => {
    const http = signedIn(
      () =>
        new EdgeResponse(
          200,
          '{"properties": {"customRules": {"rules": [{"name": "ShieldonBans1", "matchConditions": [{"operator": "GeoMatch", "matchValue": ["TW"]}, {"operator": "IPMatch"}]}, {"name": "ShieldonBans2", "matchConditions": "x"}, "junk"]}}}',
        ),
    );

    expect((await azureWaf(http).read()).count()).toBe(0);
  });

  it('waits with usleep by default', async () => {
    const api = new FakeAzure();
    api.accepted = true;
    const waf = new AzureWafPolicy(api, azureCredentials(), FakeAzure.SUBSCRIPTION, 'rg-web', 'ShieldonPolicy', {
      pollMillis: 1,
    });

    await waf.apply(new EdgeSet(), [new EdgeEntry('203.0.113.9')], []);

    expect(api.ours()).toEqual({ ShieldonBans1: [90, ['203.0.113.9']] });
  });

  it.each<[string, [string, string, string, AzureWafPolicyOptions?], string]>([
    ['subscription', ['sub', 'rg', 'p'], 'azure_subscription_id'],
    ['resource group ending in a period', [FakeAzure.SUBSCRIPTION, 'rg.', 'p'], 'azure_resource_group'],
    ['policy', [FakeAzure.SUBSCRIPTION, 'rg', 'a/b'], 'azure_policy_name'],
    ['prefix', [FakeAzure.SUBSCRIPTION, 'rg', 'p', { rulePrefix: 'Shieldon-Bans' }], 'azure_rule_prefix'],
    [
      'no rules',
      [FakeAzure.SUBSCRIPTION, 'rg', 'p', { rulePrefix: 'S', firstPriority: 1, maxRules: 0 }],
      'azure_max_rules',
    ],
    [
      'too many rules',
      [FakeAzure.SUBSCRIPTION, 'rg', 'p', { rulePrefix: 'S', firstPriority: 1, maxRules: 101 }],
      'azure_max_rules',
    ],
    [
      'negative priority',
      [FakeAzure.SUBSCRIPTION, 'rg', 'p', { rulePrefix: 'S', firstPriority: -1 }],
      'azure_first_priority',
    ],
    [
      'gateway priority 0',
      [
        FakeAzure.SUBSCRIPTION,
        'rg',
        'p',
        { type: AzureWafPolicyType.ApplicationGateway, rulePrefix: 'S', firstPriority: 0 },
      ],
      'azure_first_priority',
    ],
    [
      'gateway priorities past 100',
      [
        FakeAzure.SUBSCRIPTION,
        'rg',
        'p',
        { type: AzureWafPolicyType.ApplicationGateway, rulePrefix: 'S', firstPriority: 95, maxRules: 10 },
      ],
      'azure_first_priority',
    ],
    [
      'values per rule',
      [FakeAzure.SUBSCRIPTION, 'rg', 'p', { rulePrefix: 'S', firstPriority: 1, maxRules: 1, valuesPerRule: 601 }],
      'azure_values_per_rule',
    ],
    [
      'no polls',
      [
        FakeAzure.SUBSCRIPTION,
        'rg',
        'p',
        {
          rulePrefix: 'S',
          firstPriority: 1,
          maxRules: 1,
          valuesPerRule: null,
          matchVariable: AzureMatchVariable.SocketAddr,
          ipv6: false,
          clock: new FrozenClock(),
          pollMillis: 10,
          maxPolls: 0,
        },
      ],
      'azure_values_per_rule',
    ],
  ])('refuses malformed settings (%s)', (_name, args, key) => {
    try {
      new AzureWafPolicy(new FakeAzure(), azureCredentials(), ...args);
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
        new AzureWafPolicy(new FakeAzure(), azureCredentials(), FakeAzure.SUBSCRIPTION, 'rg', 'p', {
          valuesPerRule: 1.5,
        }),
    ).toThrow(TypeError);
  });

  it.each<[string, [string, string, string], string]>([
    ['tenant', ['contoso tenant', FakeAzure.CLIENT, FakeAzure.SECRET], 'azure_tenant_id'],
    ['client', [FakeAzure.TENANT, 'app', FakeAzure.SECRET], 'azure_client_id'],
    ['secret', [FakeAzure.TENANT, FakeAzure.CLIENT, 'se cret'], 'azure_client_secret'],
  ])('refuses malformed credentials without quoting the secret (%s)', (_name, args, key) => {
    try {
      new AzureClientCredentials(...args);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe(key);
      expect((error as Error).message).not.toContain('se cret');

      return;
    }

    throw new Error('Not refused.');
  });

  it('keeps the client secret and the token out of var_dump() and serialize()', async () => {
    const credentials = azureCredentials();
    await credentials.accessToken(new FakeAzure(), new FrozenClock(1_765_000_000));
    const waf = azureWaf(new FakeAzure(), { credentials });
    const dump = inspect(waf, { depth: 10, showHidden: true });

    expect(dump).not.toContain(FakeAzure.SECRET);
    expect(dump).not.toContain(FakeAzure.TOKEN);
    expect(dump).toContain('[redacted]');
    expect(() => JSON.stringify(waf)).toThrow(LogicError);
    expect(() => JSON.stringify(credentials)).toThrow(LogicError);
  });
});

/*
 * The read-only pages beyond what the contract's cases hold: the query
 * checks, the edge state of each ban, the System page's checks, and what
 * each page does when a store fails.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Totp } from '../../src/auth/totp.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { Reason } from '../../src/enums/reason.js';
import { Role } from '../../src/enums/role.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { KeyedSecretBox } from '../../src/panel/keyed-secret-box.js';
import { describeEdgeError, PanelEdge } from '../../src/panel/panel-edge.js';
import { PanelSettings } from '../../src/panel/panel-settings.js';
import { SettingsLoader } from '../../src/settings/settings-loader.js';
import { checkQuery, isoSeconds } from '../../src/panel/query.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryEdgeStateRepository } from '../../src/storage/in-memory-edge-state-repository.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { FakeCloudflare } from '../fakes/fake-cloudflare.js';
import { Client, type Answer } from './replay.js';
import { loadSeed, SEED_SECRET, seconds, type SeededPanel } from './seed.js';
import { closeServers, servePanel } from './support.js';
import { Panel, type PanelOptions } from '../../src/panel/panel.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { InMemoryComponentRepository } from '../../src/storage/in-memory-component-repository.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';
import { Trap } from '../../src/honeypot/trap.js';
import { StaticAppRoutes } from '../../src/probes/static-app-routes.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryTwoFactorPolicyStore } from '../../src/panel/in-memory-two-factor-policy-store.js';
import type { PanelStorage } from '../../src/panel/system-api.js';

afterEach(async () => {
  await closeServers();
});

const UA = 'ShieldonContract/1.0';

function body(answer: Answer): Record<string, unknown> {
  return JSON.parse(answer.text) as Record<string, unknown>;
}

async function signedInAs(seeded: SeededPanel, username: string): Promise<Client> {
  const browser = new Client(await servePanel(seeded.panel), UA);
  await browser.send({ method: 'GET', path: '/api/auth/session' });
  const user = seeded.seed.users.find((item) => item.username === username);
  const login = await browser.send({ method: 'POST', path: '/api/auth/login' }, { username, password: user?.password });

  if (body(login)['state'] === 'two_factor') {
    const now = seconds(seeded.seed.now);
    await browser.send({ method: 'POST', path: '/api/auth/two-factor' }, { code: Totp.code(user?.two_factor?.secret ?? '', now) });
  }

  return browser;
}

async function get(options: Partial<PanelOptions>, path: string, query: Record<string, string> = {}, user = 'ada'): Promise<Answer> {
  const seeded = await loadSeed(options);
  const browser = await signedInAs(seeded, user);

  return browser.send({ method: 'GET', path, query });
}

const failing = (): never => {
  throw new Error('down with secret-db-password');
};

describe('the query checks', () => {
  it('takes ISO 8601 dates and times, UTC without an offset, and refuses impossible ones', () => {
    expect(isoSeconds('2026-12-01')).toBe(seconds('2026-12-01T00:00:00Z'));
    expect(isoSeconds('2026-12-01T10:30')).toBe(seconds('2026-12-01T10:30:00Z'));
    expect(isoSeconds('2026-12-01T10:30:15.123456+02:00')).toBe(seconds('2026-12-01T08:30:15Z'));
    expect(isoSeconds('2026-12-01T10:30:15-0130')).toBe(seconds('2026-12-01T12:00:15Z'));
    expect(isoSeconds('tomorrow')).toBeNull();
    expect(isoSeconds('2026-02-30')).toBeNull();
    expect(isoSeconds('2026-12-01T24:00')).toBeNull();
  });

  it('gives Laravel’s messages, and takes an empty value as none', () => {
    const rules = {
      page: { kind: 'integer', min: 1, max: 10 },
      type: { kind: 'in', values: ['a'] },
      actor: { kind: 'string', max: 3 },
      since: { kind: 'date' },
      until: { kind: 'date' },
      ip: { kind: 'string' },
    } as const;

    expect(checkQuery(new URLSearchParams('page=x&type=b&actor=abcd&since=soon&until=2026-02-30&ip='), rules).errors).toEqual({
      page: ['The page field must be an integer.'],
      type: ['The selected type is invalid.'],
      actor: ['The actor field must not be greater than 3 characters.'],
      since: ['The since field format is invalid.'],
      until: ['The until field must be a valid date.'],
    });
    expect(checkQuery(new URLSearchParams('page=0'), rules).errors).toEqual({ page: ['The page field must be at least 1.'] });
    expect(checkQuery(new URLSearchParams('page=11'), rules).errors).toEqual({ page: ['The page field must not be greater than 10.'] });
    // Every rule broken, as Laravel without `bail`: a number is measured as one, anything else by its length.
    expect(checkQuery(new URLSearchParams('page=0.5'), rules).errors).toEqual({
      page: ['The page field must be an integer.', 'The page field must be at least 1.'],
    });
    expect(checkQuery(new URLSearchParams('page=1e3'), rules).errors).toEqual({
      page: ['The page field must be an integer.', 'The page field must not be greater than 10.'],
    });
    expect(checkQuery(new URLSearchParams(`page=${'x'.repeat(11)}`), rules).errors).toEqual({
      page: ['The page field must be an integer.', 'The page field must not be greater than 10.'],
    });
    expect(checkQuery(new URLSearchParams('page= 2 &type=a&actor=abc'), rules).values).toEqual({ page: ' 2 ', type: 'a', actor: 'abc' });
  });
});

describe('the rules and the log', () => {
  it('refuses an address that is not one, and finds one rule by its address and type', async () => {
    expect(body(await get({}, '/api/rules', { ip: 'nope' }))).toMatchObject({ errors: { ip: ['"nope" is not a valid IP address.'] } });
    expect(body(await get({}, '/api/rules', { ip: '203.0.113.9', type: 'allow' }))).toMatchObject({ data: [], meta: { total: 0, last_page: 1 } });
    expect(body(await get({}, '/api/logs', { ip: 'nope' }))).toMatchObject({ errors: { ip: ['"nope" is not a valid IP address.'] } });
    expect(body(await get({}, '/api/logs', { since: '2026-12-01T10:00:00+02:00', per_page: '1' }))).toMatchObject({
      data: [{ id: 360 }],
      meta: { per_page: 1 },
    });
    expect((await get({}, '/api/rules/1.2.3.4')).status).toBe(404);
  });

  it('shows the rules without their edge state when it cannot be read', async () => {
    const settings = new InMemorySettingsRepository();
    settings.all = failing;
    const answer = body(await get({ settings }, '/api/rules'));

    expect((answer['data'] as { edge: unknown }[]).every((rule) => rule.edge === null)).toBe(true);
  });
});

describe('the Edge page', () => {
  it('names the settings at fault, and shows the setup without the sync state', async () => {
    const settings = new InMemorySettingsRepository();
    settings.all = failing;
    const edgeState = new InMemoryEdgeStateRepository();
    edgeState.syncs = failing;

    expect(body(await get({ settings, edgeState }, '/api/edge'))).toEqual({
      drivers: [],
      dry_run: false,
      max_entries: 1000,
      problems: { edge: 'Error' },
      syncs: null,
      trusted_proxy: null,
    });
  });
});

describe('PanelEdge', () => {
  const box = new KeyedSecretBox(SEED_SECRET, 'shieldon settings');

  async function edgeOf(stored: Record<string, unknown>, statics: Record<string, unknown> = {}) {
    const repository = new InMemorySettingsRepository();
    await repository.put(new Map(Object.entries(stored)));
    const settings = new PanelSettings(new SettingsLoader(repository, statics), box);
    const state = new InMemoryEdgeStateRepository();
    const cloudflare = new FakeCloudflare();

    return { edge: new PanelEdge(settings, state, cloudflare, 'cloudflare'), settings: await settings.load(), state, cloudflare };
  }

  const cloudflare = {
    'edge.providers.cloudflare.account_id': FakeCloudflare.ACCOUNT,
    'edge.providers.cloudflare.list_id': FakeCloudflare.LIST,
    'edge.providers.cloudflare.api_token': box.seal(FakeCloudflare.TOKEN),
  };

  it('lists each driver once, in lower case, "gcp" as "google"', async () => {
    const { settings } = await edgeOf({ 'edge.drivers': [' Cloudflare ', 'gcp', 'google', ''] });

    expect(PanelEdge.drivers(settings)).toEqual(['cloudflare', 'google']);
  });

  it('says why each listed driver could not be built, and builds only those listed', async () => {
    const other = new KeyedSecretBox(`${SEED_SECRET}-other`, 'shieldon settings');
    const { edge, settings } = await edgeOf(
      {
        'edge.drivers': ['nope', 'aws', 'cloudflare', 'azure'],
        'edge.providers.cloudflare.api_token': other.seal('x'),
        'edge.providers.azure.client_secret': box.seal('hunter2-value'),
      },
      { edge: { providers: { google: { project_id: 'p', credentials: '{}' } } } },
    );
    const { built, problems } = await edge.providers(settings);

    expect([...built.keys()]).toEqual([]);
    expect(Object.keys(problems).sort()).toEqual(['aws', 'azure', 'cloudflare', 'nope']);
    expect(problems['nope']).toBe('"nope" is not an edge driver; use cloudflare, aws, google, azure.');
    expect(problems['aws']).toContain('The AWS WAF edge needs');
    expect(JSON.stringify(problems)).not.toContain('hunter2');
  });

  it('words a failure safely, naming the setting at fault', () => {
    expect(describeEdgeError(new InvalidEdgeSettingError('Bad.', 'cloudflare_account_id'))).toBe('Bad. (edge.providers.cloudflare.account_id)');
    expect(describeEdgeError(new InvalidEdgeSettingError('Bad.', 'allowed'))).toBe('Bad. (rules.ip.allow)');
    expect(describeEdgeError(new InvalidEdgeSettingError('Bad.', 'never_block'))).toBe('Bad. (edge.never_block)');
    expect(describeEdgeError(new InvalidEdgeSettingError('Bad.'))).toBe('Bad.');
    expect(describeEdgeError(new TypeError('token=abc'))).toBe('TypeError');
  });

  it('tells where each permanent ban stands', async () => {
    const now = new Date(Date.parse('2026-12-01T12:00:00Z'));
    const rules = [
      new Rule('1.0.0.50', RuleType.Deny, Reason.ManualBan, now),
      new Rule('1.0.0.51', RuleType.Deny, Reason.ManualBan, now),
      new Rule('10.0.0.1', RuleType.Deny, Reason.ManualBan, now),
      new Rule('1.0.0.52', RuleType.Allow, Reason.IpAllowed, now),
    ];

    const off = await edgeOf({});
    expect([...(await off.edge.forRules(rules, off.settings)).values()]).toEqual([null, null, null, null]);

    const one = await edgeOf({ ...cloudflare, 'edge.drivers': ['cloudflare'] });
    await one.state.record(new EdgeSyncResult('cloudflare', 'Cloudflare', false, { held: ['1.0.0.50/32'] }), now);
    expect([...(await one.edge.forRules(rules, one.settings)).values()]).toEqual([
      { state: 'synced', reason: null, providers: { cloudflare: 'synced' } },
      { state: 'pending', reason: null, providers: { cloudflare: 'pending' } },
      { state: 'excluded', reason: 'reserved', providers: { cloudflare: 'excluded' } },
      null,
    ]);

    // Two drivers, one not built: held by one is partial.
    const two = await edgeOf({ ...cloudflare, 'edge.drivers': ['cloudflare', 'aws'] });
    await two.state.record(new EdgeSyncResult('cloudflare', 'Cloudflare', false, { held: ['1.0.0.50/32'] }), now);
    expect((await two.edge.forRules(rules, two.settings)).get('1.0.0.50')).toEqual({
      state: 'partial',
      reason: null,
      providers: { cloudflare: 'synced', aws: 'pending' },
    });
    expect((await two.edge.forRules(rules, two.settings)).get('10.0.0.1')?.state).toBe('excluded');
  });
});

interface Health {
  health: { checks: { label: string; status: string; detail: string }[] };
}

/** The health check of a System page's answer by its label. */
function check(answer: Health, label: string): Health['health']['checks'][number] | undefined {
  return answer.health.checks.find((item) => item.label === label);
}

async function system(seeded: SeededPanel): Promise<Health> {
  return body(await (await signedInAs(seeded, 'ada')).send({ method: 'GET', path: '/api/system' })) as unknown as Health;
}

describe('the System page', () => {
  it('reports this runtime, the variables, and every check', async () => {
    const answer = body(
      await get(
        {
          system: {
            environment: 'production',
            configFile: 'shieldon.json',
            variables: [
              { name: 'SHIELDON_PANEL_SECRET_KEY', config: 'panel.secretKey', value: 'x'.repeat(40), secret: true },
              { name: 'SHIELDON_DB_PATH', config: 'database.path', value: null, secret: false },
            ],
          },
        },
        '/api/system',
      ),
    ) as { install: { id: string; value: unknown }[]; variables: unknown[]; health: { checks: { label: string; status: string }[] }; config_file: string };

    expect(answer.install.map((row) => row.id)).toEqual(['shieldon', 'node', 'environment', 'panel_path', 'auth_mode', 'session_minutes']);
    expect(answer.install[2]?.value).toBe('production');
    expect(answer.variables).toEqual([
      { id: 'SHIELDON_PANEL_SECRET_KEY', value: true, kind: 'secret', config: 'panel.secretKey', env: 'SHIELDON_PANEL_SECRET_KEY', page: null, stored: false, command: null },
      { id: 'SHIELDON_DB_PATH', value: null, kind: 'text', config: 'database.path', env: 'SHIELDON_DB_PATH', page: null, stored: false, command: null },
    ]);
    expect(answer.config_file).toBe('shieldon.json');
    expect(answer.health.checks.map((check) => [check.label, check.status])).toEqual([
      ['Settings', 'ok'],
      ['Stored credentials', 'ok'],
      ['Inspection stages', 'ok'],
      // The seed's stored order, its switches against the configuration, and what the order judge finds.
      ['Inspection pipeline order', 'ok'],
      ['Inspection pipeline order', 'ok'],
      ['Inspection pipeline order', 'ok'],
      ['Inspection pipeline order', 'warn'],
      ['Inspection pipeline order', 'warn'],
      ['Inspection pipeline order', 'ok'],
      ['Rule store', 'ok'],
      ['Firewall log', 'ok'],
      ['Audit log', 'ok'],
      ['Edge sync state', 'ok'],
      ['Counter store', 'ok'],
      ['Counters on one server', 'warn'],
      ['Cloudflare', 'ok'],
      ['Edge last sync cloudflare', 'ok'],
      ['Admin panel sign-in', 'ok'],
      ['Panel sessions', 'ok'],
      ['Two-factor policy', 'ok'],
    ]);
    expect(JSON.stringify(answer)).not.toContain('x'.repeat(40));
  });

  it('asks each edge firewall for its list, and says when one fails', async () => {
    const seeded = await loadSeed();
    const browser = await signedInAs(seeded, 'ada');
    const ran = body(await browser.send({ method: 'POST', path: '/api/system/network-checks' })) as { health: { checks: { label: string; status: string; detail: string }[] } };

    expect(check(ran, 'Cloudflare')).toEqual({ label: 'Cloudflare', status: 'ok', detail: 'It answered: entries on its list: 3.' });

    const broken = await loadSeed({ edgeHttp: { send: failing } });
    const other = await signedInAs(broken, 'ada');
    const failed = body(await other.send({ method: 'POST', path: '/api/system/network-checks' })) as typeof ran;

    expect(check(failed, 'Cloudflare')).toEqual({ label: 'Cloudflare', status: 'fail', detail: 'Error' });
  });

  it('warns when the firewall does not run what the Rule components page stores', async () => {
    const code = await system(await loadSeed({ pipeline: new InspectionPipeline([new IpRule({})]) }));
    expect(check(code, 'Inspection stages')).toMatchObject({ status: 'warn', detail: expect.stringContaining('InspectionPipeline built in code') as unknown });

    const none = await loadSeed();
    const panel = new Panel({ secretKey: SEED_SECRET, accounts: none.accounts, sessions: none.sessions, hasher: new PasswordHasher({ iterations: 10 }), clock: none.clock });
    const answer = await system({ ...none, panel });
    expect(check(answer, 'Inspection stages')).toMatchObject({ status: 'warn', detail: expect.stringContaining('no firewall pipeline') as unknown });
    expect(check(answer, 'Inspection pipeline order')).toMatchObject({ status: 'ok', detail: 'The order is the one the configured stages give.' });
  });

  it('says when the pipeline cannot be built or read, and which stored ids are gone', async () => {
    // A stored id of a component that no longer reads (9) is not gone; the seed's two components are.
    const unread = new InMemoryComponentRepository();
    unread.survey = () => Promise.resolve([[], new Map([[9, 'It does not read.']])] as const);
    const broken = await loadSeed(
      {},
      { stages: { ip: { create: () => Promise.reject(new RangeError('no')) } }, components: unread },
    );
    await broken.settings.put(new Map([['pipeline.disabled', ['frequency', 'gone_stage', 'component:9']]]));
    const answer = await system(broken);

    expect(answer.health.checks.filter((item) => item.label.startsWith('Inspection'))).toEqual(
      expect.arrayContaining([
        { label: 'Inspection stages', status: 'fail', detail: 'RangeError' },
        {
          label: 'Inspection pipeline order',
          status: 'warn',
          detail:
            'The stored order or switches name stages that are gone (component:1, component:2, gone_stage): they are left out; save the order on the Rule components page to forget them.',
        },
      ]),
    );

    const components = new InMemoryComponentRepository();
    components.survey = failing;
    const unreadable = await system(await loadSeed({}, { components }));
    expect(check(unreadable, 'Inspection pipeline order')).toEqual({ label: 'Inspection pipeline order', status: 'fail', detail: 'Error' });
  });

  it('refuses settings of its own beside an ArrangedPipeline, which has its own', async () => {
    const seeded = await loadSeed();

    expect(() => new Panel({ secretKey: SEED_SECRET, accounts: seeded.accounts, pipeline: seeded.pipeline, settings: new InMemorySettingsRepository() })).toThrow(
      "The panel reads the settings of the ArrangedPipeline it is given: leave out the panel's settings and staticSettings.",
    );
    expect(() => new Panel({ secretKey: SEED_SECRET, accounts: seeded.accounts, pipeline: seeded.pipeline, staticSettings: {} })).toThrow(
      InvalidArgumentError,
    );
    expect(new Panel({ secretKey: SEED_SECRET, accounts: seeded.accounts, pipeline: seeded.pipeline, settings: seeded.settings })).toBeInstanceOf(Panel);
    for (const own of [{ components: new InMemoryComponentRepository() }, { traps: new TrapSet([new Trap('/a/b/c', 'decoy', 'x')], new Date(0)) }, { routes: new StaticAppRoutes([]) }]) {
      expect(() => new Panel({ secretKey: SEED_SECRET, accounts: seeded.accounts, pipeline: seeded.pipeline, ...own })).toThrow(
        "The panel reads the components, traps and routes of the ArrangedPipeline it is given: leave out the panel's components, traps and routes.",
      );
    }
  });

  it('says what fails, never a secret', async () => {
    const settings = new InMemorySettingsRepository();
    settings.all = failing;
    const seeded = await loadSeed({ settings });
    seeded.rules.count = failing;
    seeded.audit.count = failing;
    const answer = body(await (await signedInAs(seeded, 'ada')).send({ method: 'GET', path: '/api/system' })) as {
      features: { id: string; value: unknown }[];
      health: { checks: { label: string; status: string; detail: string }[] };
    };

    expect(answer.health.checks.map((check) => [check.label, check.status])).toEqual([
      ['Settings', 'fail'],
      ['Inspection stages', 'skip'],
      ['Rule store', 'fail'],
      ['Firewall log', 'ok'],
      ['Audit log', 'fail'],
      ['Edge sync state', 'ok'],
      ['Counter store', 'ok'],
      ['Counters on one server', 'warn'],
      ['Edge firewalls', 'skip'],
      ['Admin panel sign-in', 'ok'],
      ['Panel sessions', 'ok'],
      ['Two-factor policy', 'ok'],
    ]);
    expect(answer.features.find((row) => row.id === 'log_retention')?.value).toBeNull();
    expect(JSON.stringify(answer)).not.toContain('secret-db-password');
  });

  it('skips the edge when none is listed, and warns of one that cannot be built', async () => {
    const seeded = await loadSeed();
    await seeded.settings.put(new Map<string, unknown>([['edge.drivers', []]]));
    const browser = await signedInAs(seeded, 'ada');
    const answer = body(await browser.send({ method: 'GET', path: '/api/system' })) as unknown as Health;

    expect(check(answer, 'Edge firewalls')).toMatchObject({ status: 'skip' });
    expect(check(answer, 'Edge last sync cloudflare')).toBeUndefined();

    await seeded.settings.put(new Map<string, unknown>([['edge.drivers', ['aws']]]));
    const aws = body(await browser.send({ method: 'GET', path: '/api/system' })) as unknown as typeof answer & {
      features: { id: string; value: unknown }[];
    };

    expect(check(aws, 'AWS WAF')).toMatchObject({ status: 'warn' });
    expect(check(aws, 'Edge sync')).toEqual({
      label: 'Edge sync',
      status: 'warn',
      detail: 'No sync yet: have the app run EdgeSync.run() on a schedule.',
    });
    expect(aws.features.find((row) => row.id === 'edge_aws')?.value).toBe('incomplete');
  });
  it('fails stored credentials the secret key cannot open, and warns of a dry run and a failed sync', async () => {
    const seeded = await loadSeed({ settingsSecrets: new KeyedSecretBox(SEED_SECRET, 'another purpose') });
    await seeded.settings.put(new Map<string, unknown>([['edge.dry_run', true]]));
    await seeded.edgeState.record(
      new EdgeSyncResult('cloudflare', 'Cloudflare', false, { error: 'Cloudflare refused the token' }),
      new Date(Date.parse('2026-12-01T11:00:00Z')),
    );
    const answer = await system(seeded);

    expect(check(answer, 'Stored credentials')).toEqual({
      label: 'Stored credentials',
      status: 'fail',
      detail:
        "Cannot be opened, so the panel's secret key changed since they were stored: edge.providers.cloudflare.api_token. Enter them again on the panel's Edge firewalls page.",
    });
    expect(check(answer, 'Edge dry run')).toEqual({
      label: 'Edge dry run',
      status: 'warn',
      detail: 'edge.dry_run is on: syncs only report what they would change.',
    });
    expect(check(answer, 'Edge last sync cloudflare')).toEqual({
      label: 'Edge last sync cloudflare',
      status: 'warn',
      detail: '2026-12-01 11:00:00 UTC: Cloudflare refused the token',
    });
  });

  it('leaves out the stored credentials when none is stored, and the syncs when they cannot be read', async () => {
    const seeded = await loadSeed();
    await seeded.settings.forget('edge.providers.cloudflare.api_token');
    seeded.edgeState.syncs = failing;
    const answer = await system(seeded);

    expect(check(answer, 'Stored credentials')).toBeUndefined();
    expect(check(answer, 'Edge sync state')).toMatchObject({ status: 'fail' });
    expect(answer.health.checks.filter((item) => item.label.startsWith('Edge last sync') || item.label === 'Edge sync')).toEqual([]);
  });

  it('says when the counter store does not count, or fails', async () => {
    const counters = new InMemoryCounterStore(new FrozenClock(0));
    counters.increment = () => Promise.resolve(2);
    const wrong = await system(await loadSeed({ counters }));

    expect(check(wrong, 'Counter store')).toEqual({
      label: 'Counter store',
      status: 'fail',
      detail: 'A new counter started at 2 instead of 1.',
    });

    const broken = new InMemoryCounterStore(new FrozenClock(0));
    const increment = broken.increment.bind(broken);
    // The sign-in throttle counts too: only the check's own counter fails.
    broken.increment = (key, ttl) => (key.startsWith('shieldon:doctor:') ? failing() : increment(key, ttl));
    const failed = await system(await loadSeed({ counters: broken }));

    expect(check(failed, 'Counter store')).toEqual({ label: 'Counter store', status: 'fail', detail: 'Error' });
  });

  it('warns of counters in one SQLite file, and of none in one process when they are shared', async () => {
    const storage = (store: string, status: PanelStorage['status']): PanelStorage[] => [
      { id: 'counters', type: 'database', store, driver: store, table: 'shieldon_counters', class: null, status, config: 'counters.driver' },
    ];
    const sqlite = await system(await loadSeed({ system: { storage: storage('sqlite', 'single_server') } }));

    expect(check(sqlite, 'Counters on one server')?.detail).toBe(
      'The counters are kept in one SQLite file: with several servers each counts on its own, and requests spread over them slip under the limits. Fine on a single server; use MySQL or PostgreSQL, or give counters.cache, for more.',
    );

    const shared = await system(await loadSeed({ system: { storage: storage('mysql', 'database') } }));

    expect(check(shared, 'Counters on one server')).toBeUndefined();
  });

  it('warns when there is no Owner, and fails the panel stores that cannot be read', async () => {
    const seeded = await loadSeed({ twoFactorPolicy: new InMemoryTwoFactorPolicyStore() });
    const browser = await signedInAs(seeded, 'ada');
    seeded.accounts.owners = () => Promise.resolve(0);
    const none = body(await browser.send({ method: 'GET', path: '/api/system' })) as unknown as Health;

    expect(check(none, 'Admin panel sign-in')).toEqual({
      label: 'Admin panel sign-in',
      status: 'warn',
      detail: 'No Owner yet, so no one can sign in: run "npx shieldon admin create".',
    });
    expect(check(none, 'Two-factor policy')).toEqual({ label: 'Two-factor policy', status: 'ok', detail: 'Not required of any role.' });
    expect(check(none, 'Panel sessions')?.detail).toBe('InMemorySessionStore: readable.');

    seeded.accounts.owners = failing;
    const read = seeded.sessions.read.bind(seeded.sessions);
    let reads = 0;
    // The request's own session is read first; the check's read comes second.
    seeded.sessions.read = (key, now) => (++reads === 2 ? Promise.reject(new Error('secret-db-password')) : read(key, now));
    const broken = body(await browser.send({ method: 'GET', path: '/api/system' })) as unknown as Health;

    expect(check(broken, 'Admin panel sign-in')).toEqual({
      label: 'Admin panel sign-in',
      status: 'fail',
      detail: 'Error: the accounts cannot be read, so no one can sign in. Run "npx shieldon migrate" if the table is missing.',
    });
    expect(check(broken, 'Panel sessions')).toEqual({
      label: 'Panel sessions',
      status: 'fail',
      detail: 'Error: run "npx shieldon migrate" if the table is missing.',
    });
    expect(JSON.stringify(broken)).not.toContain('secret-db-password');
  });

  it('says of whom the two-factor policy asks a code, and fails when it cannot be read', async () => {
    const policy = new InMemoryTwoFactorPolicyStore([Role.Owner, Role.Admin]);
    const seeded = await loadSeed({ twoFactorPolicy: policy });
    const browser = await signedInAs(seeded, 'ada');
    const required = body(await browser.send({ method: 'GET', path: '/api/system' })) as unknown as Health;

    expect(check(required, 'Two-factor policy')?.detail).toBe('Required of: owner, admin.');

    policy.roles = failing;
    const failed = body(await browser.send({ method: 'GET', path: '/api/system' })) as unknown as Health;

    expect(check(failed, 'Two-factor policy')).toMatchObject({ status: 'fail' });
  });
});

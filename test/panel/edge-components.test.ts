/*
 * The Edge pages and the Rule components page beyond what the contract's
 * cases hold: the input checks, the blocklist's cap, the dry run of the
 * stages its cases do not reach, and an app's own stages.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Totp } from '../../src/auth/totp.js';
import { Component } from '../../src/components/component.js';
import type { AppRoutes } from '../../src/contracts/app-routes.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { StageCost } from '../../src/enums/stage-cost.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Trap } from '../../src/honeypot/trap.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';
import type { Stage } from '../../src/inspection/stage.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { BuiltinStages } from '../../src/pipeline/builtin-stages.js';
import { KeyedSecretBox } from '../../src/panel/keyed-secret-box.js';
import { ComponentsApi } from '../../src/panel/components-api.js';
import { EdgeBlocklistView } from '../../src/panel/edge-blocklist-view.js';
import { PanelEdge } from '../../src/panel/panel-edge.js';
import { PanelSettings } from '../../src/panel/panel-settings.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { ComponentStage } from '../../src/components/component-stage.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import type { ArrangedPipelineOptions } from '../../src/pipeline/arranged-pipeline.js';
import { BuiltinStageFactory } from '../../src/pipeline/builtin-stage-factory.js';
import { PipelineCatalog } from '../../src/pipeline/pipeline-catalog.js';
import { StageRegistry } from '../../src/pipeline/stage-registry.js';
import type { Settings } from '../../src/settings/settings.js';
import { SettingsLoader } from '../../src/settings/settings-loader.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { TrustedBot } from '../../src/inspection/rules/trusted-bot.js';
import type { PanelOptions } from '../../src/panel/panel.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryComponentRepository } from '../../src/storage/in-memory-component-repository.js';
import { InMemoryEdgeStateRepository } from '../../src/storage/in-memory-edge-state-repository.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { FakeCloudflare } from '../fakes/fake-cloudflare.js';
import { Client, type Answer } from './replay.js';
import { loadSeed, SEED_SECRET, SEED_STAGES, seconds, type SeededPanel } from './seed.js';
import { closeServers, servePanel } from './support.js';

afterEach(async () => {
  await closeServers();
});

const UA = 'ShieldonContract/1.0';
const BOX = new KeyedSecretBox(SEED_SECRET, 'shieldon settings');

function body(answer: Answer): Record<string, unknown> {
  return JSON.parse(answer.text) as Record<string, unknown>;
}

async function signedIn(seeded: SeededPanel, username = 'ada'): Promise<Client> {
  const browser = new Client(await servePanel(seeded.panel), UA);
  await browser.send({ method: 'GET', path: '/api/auth/session' });
  const user = seeded.seed.users.find((item) => item.username === username);
  const login = await browser.send({ method: 'POST', path: '/api/auth/login' }, { username, password: user?.password });

  if (body(login)['state'] === 'two_factor') {
    await browser.send(
      { method: 'POST', path: '/api/auth/two-factor' },
      { code: Totp.code(user?.two_factor?.secret ?? '', seconds(seeded.seed.now)) },
    );
  }

  return browser;
}

async function panelFor(
  options: Partial<PanelOptions> = {},
  arranged: Partial<ArrangedPipelineOptions> = {},
): Promise<{ seeded: SeededPanel; browser: Client }> {
  const seeded = await loadSeed(options, arranged);

  return { seeded, browser: await signedIn(seeded) };
}

/** An app's own stage, described, checked in memory: it denies a path. */
class BlockAdminStage implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'block_admin',
      name: 'Admin paths',
      kind: StageKind.Custom,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/admin') ? Verdict.deny(Reason.CustomRule, { detail: 'admin' }) : null;
  }
}

describe('the Edge pages', () => {
  it('checks the blocklist search and an address to look up', async () => {
    const { browser } = await panelFor();

    expect(body(await browser.send({ method: 'GET', path: '/api/edge/blocklist/cloudflare', query: { search: 'zz' } }))).toEqual({
      message: expect.any(String) as unknown,
      errors: { search: ['Search by an address or a part of one: digits, a to f, dots, colons and a slash.'] },
    });

    // Every failing field in one 422, as Laravel validates them together.
    expect(
      body(
        await browser.send({
          method: 'GET',
          path: '/api/edge/blocklist/cloudflare',
          query: { view: 'nope', search: 'z'.repeat(65) },
        }),
      ),
    ).toMatchObject({
      errors: {
        view: ['The selected view is invalid.'],
        search: [
          'The search field must not be greater than 64 characters.',
          'Search by an address or a part of one: digits, a to f, dots, colons and a slash.',
        ],
      },
    });

    for (const [ip, message] of [
      ['', 'The ip field is required.'],
      ['1'.repeat(65), 'The ip field must not be greater than 64 characters.'],
    ] as const) {
      expect(body(await browser.send({ method: 'GET', path: '/api/edge/ranges/aws/check', query: { ip } }))).toMatchObject({
        errors: { ip: [message] },
      });
    }
  });

  it('shows no preset when the trusted proxy setting names none it knows', async () => {
    const { browser } = await panelFor({ trustedProxy: 'nonsense' });

    expect(body(await browser.send({ method: 'GET', path: '/api/edge/ranges' }))).toMatchObject({ preset: null });
  });

  it('stops at the cap', async () => {
    const { seeded, browser } = await panelFor();

    await seeded.settings.put(new Map([['edge.max_entries', 1]]));
    const capped = body(await browser.send({ method: 'GET', path: '/api/edge/blocklist/cloudflare', query: { view: 'pending' } }));
    expect((capped['meta'] as { over_cap: number }).over_cap).toBeGreaterThan(0);
  });

  it('lists one entry once for every ban it stands for', async () => {
    const seeded = await loadSeed();
    const now = seeded.clock.now();
    await seeded.rules.save(new Rule('192.0.2.200', RuleType.Deny, Reason.ManualBan, now));
    await seeded.rules.save(new Rule('192.0.2.201', RuleType.Deny, Reason.ManualBan, now));
    // A driver that widens every entry to one range: both bans stand for it.
    const edge = {
      state: seeded.edgeState,
      forBans: (name: string, bans: readonly Rule[]) =>
        Promise.resolve(bans.map((rule) => ({ name, rule, held: false, reason: null, cidr: '192.0.2.0/24' }))),
    } as unknown as PanelEdge;
    const settings = await new PanelSettings(new SettingsLoader(seeded.settings), BOX).load();
    const page = await new EdgeBlocklistView(edge, seeded.rules, seeded.clock).page(settings, 'cloudflare', 'pending', '', 1, 50);

    expect(page.meta).toMatchObject({ total: 1, counts: { pending: 1 } });
  });

  it('refuses a provider that is not one, or one without credentials', async () => {
    const settings = await new PanelSettings(new SettingsLoader(new InMemorySettingsRepository()), BOX).load();
    const edge = new PanelEdge(new PanelSettings(new SettingsLoader(new InMemorySettingsRepository()), BOX), new InMemoryEdgeStateRepository(), new FakeCloudflare(), null);

    await expect(edge.provider(settings, 'nope')).rejects.toThrow(InvalidEdgeSettingError);
    await expect(edge.provider(settings, 'cloudflare')).rejects.toThrow(
      "The Cloudflare edge has no credentials: set them on the panel's Edge firewalls page or in the app's static settings (edge.providers.cloudflare).",
    );
  });
});

describe('the Rule components page', () => {
  it('checks the order it is asked about', async () => {
    const { browser } = await panelFor();
    const path = '/api/components/pipeline/check';

    expect(body(await browser.send({ method: 'POST', path }, {}))).toMatchObject({
      errors: { order: ['The order field must be present.'], disabled: ['The disabled field must be present.'] },
    });
    expect(body(await browser.send({ method: 'POST', path }, { order: 'ip', disabled: Array(501).fill('ip') }))).toMatchObject({
      errors: { order: ['The order field must be an array.'], disabled: ['The disabled field must not have more than 500 items.'] },
    });
    expect(body(await browser.send({ method: 'POST', path }, { order: [1], disabled: [] }))).toMatchObject({
      errors: { 'order.0': ['The order.0 field must be a string.'] },
    });
    expect(body(await browser.send({ method: 'POST', path }, { order: ['ip'], disabled: [] }))).toMatchObject({
      errors: { order: ['The order must name every stage of the pipeline once.'] },
    });
  });

  it('checks the request a dry run is asked for', async () => {
    const { browser } = await panelFor();
    const path = '/api/components/trial';

    expect(body(await browser.send({ method: 'POST', path }, { method: 'FETCH', path: 'x', user_agent: 5 }))).toMatchObject({
      errors: {
        ip: ['The ip field is required.'],
        method: ['The selected method is invalid.'],
        path: ['The path field must start with one of the following: /.'],
        user_agent: ['The user agent field must be a string.'],
      },
    });
    expect(
      body(await browser.send({ method: 'POST', path }, { ip: '1'.repeat(46), headers: { accept: 'x'.repeat(1025) } })),
    ).toMatchObject({
      errors: {
        ip: ['The ip field must not be greater than 45 characters.'],
        'headers.accept': ['The headers.accept field must not be greater than 1024 characters.'],
      },
    });
    expect(body(await browser.send({ method: 'POST', path }, { ip: 'nope' }))).toMatchObject({
      errors: { ip: ['"nope" is not a valid IP address.'] },
    });

    for (const headers of [{ 'bad name': 'x' }, ['x']]) {
      expect(body(await browser.send({ method: 'POST', path }, { ip: '192.0.2.10', headers }))).toMatchObject({
        errors: { headers: ['Header names are letters, digits and "-" (at most 64).'] },
      });
    }

    expect(body(await browser.send({ method: 'POST', path }, { ip: '192.0.2.10', order: ['ip'] }))).toMatchObject({
      errors: { order: ['The order must name every stage of the pipeline once.'] },
    });
  });

  it('runs the stages its cases do not reach, in an order being edited, with the user agent of a header', async () => {
    const { browser } = await panelFor({
      staticSettings: { rules: { header: { deny: { 'x-scanner': 'acunetix', via: ['evil-proxy'] } } } },
    });
    const pipeline = body(await browser.send({ method: 'GET', path: '/api/components' }));
    const order = (pipeline['stages'] as { id: string }[]).map((stage) => stage.id);
    const trial = async (input: Record<string, unknown>): Promise<Record<string, unknown>> =>
      body(await browser.send({ method: 'POST', path: '/api/components/trial' }, { ip: '192.0.2.10', ...input }));

    // Every component off: the request goes on to the user agents and the headers.
    const off = { order, disabled: ['component:1', 'component:2'] };

    expect(await trial({ ...off, path: '/', headers: { 'X-Scanner': 'Acunetix/1.0', 'User-Agent': 'Mozilla/5.0' } })).toMatchObject({
      stage: 'header',
      verdict: { action: 'deny' },
    });
    expect(await trial({ ...off, path: '/', headers: { 'User-Agent': 'Mozilla/5.0' } })).toMatchObject({ stage: null });
  });

  it('runs an app’s own stage, and builds the honeypot from the traps', async () => {
    const traps = new TrapSet([new Trap('/api/v2/hidden/7f3a9c2e', 'decoy', 'hiddenDecoy')], new Date('2026-12-13T08:00:00Z'));
    const { browser } = await panelFor({}, { stages: { block_admin: new BlockAdminStage(), ...SEED_STAGES }, traps });
    const stages = body(await browser.send({ method: 'GET', path: '/api/components' }))['stages'] as { id: string; source: string }[];

    expect(stages.find((stage) => stage.id === 'block_admin')).toMatchObject({ source: 'app' });

    const trial = async (path: string): Promise<Record<string, unknown>> =>
      body(await browser.send({ method: 'POST', path: '/api/components/trial' }, { ip: '192.0.2.10', path }));

    expect(await trial('/admin/x')).toMatchObject({ stage: 'block_admin', verdict: { action: 'deny', ban: null } });
    expect(await trial('/api/v2/hidden/7f3a9c2e')).toMatchObject({ stage: 'honeypot', verdict: { action: 'deny' } });
  });

  it('runs in the dry run the stages the firewall built, not calling an app’s factory again', async () => {
    let calls = 0;
    const { seeded, browser } = await panelFor(
      {},
      {
        stages: {
          block_admin: {
            create: () => {
              calls++;

              return new BlockAdminStage();
            },
            describe: BlockAdminStage,
          },
          ...SEED_STAGES,
        },
      },
    );
    const trial = async (input: Record<string, unknown>): Promise<Record<string, unknown>> =>
      body(await browser.send({ method: 'POST', path: '/api/components/trial' }, { ip: '192.0.2.10', ...input }));
    const firewall = await seeded.pipeline.current();

    expect(await trial({ path: '/admin/x' })).toMatchObject({ stage: 'block_admin' });
    expect(await trial({ path: '/admin/y' })).toMatchObject({ stage: 'block_admin' });
    expect(calls).toBe(1);
    expect(await seeded.pipeline.current()).toBe(firewall);
  });

  it('builds the stages of a dry run itself when the firewall cannot build its own', async () => {
    const seed = new InMemoryComponentRepository([
      Component.fromArray({ name: 'No admin', match: 'all', action: 'deny', conditions: [{ field: 'path', operator: 'prefix', value: '/admin' }] }, 1),
    ]);
    const components = Object.assign(Object.create(seed) as InMemoryComponentRepository, {
      only: () => Promise.reject(new Error('The components cannot be read.')),
    });
    const { seeded, browser } = await panelFor({}, { components });

    await expect(seeded.pipeline.current()).rejects.toThrow('The components cannot be read.');
    expect(body(await browser.send({ method: 'POST', path: '/api/components/trial' }, { ip: '192.0.2.10', path: '/admin/x' }))).toMatchObject({
      stage: 'component:1',
    });
  });

  it('runs the instances of a pipeline built by hand, as its firewall does', async () => {
    const pipeline = new InspectionPipeline([new IpRule({}), new BlockAdminStage()]);
    const { browser } = await panelFor({ pipeline });
    const answer = body(await browser.send({ method: 'POST', path: '/api/components/trial' }, { ip: '192.0.2.10', path: '/admin/x' }));

    expect(answer).toMatchObject({ stage: 'block_admin', verdict: { action: 'deny', ban: null } });
  });

  it('lists a component that does not fit, and leaves it out of the unknown ids', async () => {
    const components = new InMemoryComponentRepository();
    components.survey = () => Promise.resolve([[], new Map([[1, 'The conditions do not fit.']])] as const);
    const { browser } = await panelFor({}, { components });
    const answer = body(await browser.send({ method: 'GET', path: '/api/components' }));

    expect(answer['broken']).toEqual([{ id: 1, stage: 'component:1', message: 'The conditions do not fit.', enabled: true }]);
    expect(answer['unknown']).toEqual(['component:2']);
  });

  it('checks the path a probe test is asked about', async () => {
    const { browser } = await panelFor();
    const path = '/api/components/probes/test';

    expect(body(await browser.send({ method: 'POST', path }, { method: 'G3T' }))).toMatchObject({
      errors: { path: ['The path field is required.'], method: ['The method field format is invalid.'] },
    });
    expect(body(await browser.send({ method: 'POST', path }, { path: `/${'a'.repeat(8192)}` }))).toMatchObject({
      errors: { path: [expect.stringMatching(/must not be greater than/) as unknown] },
    });
  });

  it('names the app’s route that answers a probe path, which wins', async () => {
    const seen: Visitor[] = [];
    const routes: AppRoutes = {
      answering: (visitor) => {
        seen.push(visitor);
        return 'env.show';
      },
    };
    const { browser } = await panelFor({}, { routes });

    expect(body(await browser.send({ method: 'POST', path: '/api/components/probes/test' }, { path: '/.env', method: 'post' }))).toMatchObject({
      route: 'env.show',
      probe: false,
    });
    // The routes see the visitor the firewall's would be: no host or scheme of its own.
    expect(seen.map(({ path, method, host, scheme }) => ({ path, method, host, scheme }))).toEqual([
      { path: '/.env', method: 'POST', host: null, scheme: null },
    ]);
  });
});

const defaults = new SettingsLoader(new InMemorySettingsRepository()).defaults();

describe('the stages Shieldon builds from the settings', () => {
  const clock = new FrozenClock(0);
  const factory = new BuiltinStageFactory({ rules: new InMemoryRuleRepository(clock), counters: new InMemoryCounterStore(clock), clock });
  const settingsOf = async (stored: Record<string, unknown>, staticSettings = {}) => {
    const repository = new InMemorySettingsRepository();

    for (const [key, value] of Object.entries(stored)) {
      await repository.put(new Map([[key, value]]));
    }

    return new SettingsLoader(repository, staticSettings).load();
  };

  it('builds none for an id that is not one of Shieldon’s own', async () => {
    expect(() => factory.build('nope', defaults, false)).toThrow('"nope" is not one of Shieldon\'s own stages.');
    expect(factory.build(BuiltinStages.RULE_LIST, await settingsOf({ 'bans.escalation.enabled': true }), false)).toBeInstanceOf(RuleListRule);
  });

  it('builds each of Shieldon’s own stages, of its class', () => {
    for (const stageClass of BuiltinStages.CLASSES) {
      const id = stageClass.describe().id;
      const stage = factory.build(id, defaults, true);

      // Without traps the honeypot lets every request through.
      expect(id === BuiltinStages.HONEYPOT ? stage.inspect(new Visitor('192.0.2.1')) : stage).toSatisfy((built) =>
        id === BuiltinStages.HONEYPOT ? built === null : built instanceof stageClass,
      );
    }
  });

  it('refuses probe groups, header lists and cookie names that do not fit', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ probes: { catalogue: ['x'] } }, 'probes.catalogue must map group names to lists of patterns.'],
      [{ probes: { extra: { Bad: ['/x'] } } }, 'probes.extra must map group names'],
      [{ probes: { extra: { mine: '/x' } } }, 'probes.extra.mine must be a list of patterns.'],
    ];

    for (const [staticSettings, message] of cases) {
      const settings = await settingsOf({}, staticSettings);
      expect(() => BuiltinStageFactory.probeGroups(settings)).toThrow(message);
    }

    const headers = await settingsOf({}, { rules: { header: { deny: ['x'] } } });
    expect(() => factory.build('header', headers, false)).toThrow(InvalidArgumentError);
    const cookie = await settingsOf({}, { filters: { cookie: { name: 7 } } });
    expect(() => factory.build('cookie', cookie, false)).toThrow('The setting filters.cookie.name must be a string.');
  });

  it('spares the trusted crawlers rules.trusted_bots gives, as PHP StageFactory::trustedBots()', async () => {
    interface Spares {
      crawlers(settings: Settings, crawlersChecked: boolean): TrustedBot[];
    }
    const spared = async (bots: Record<string, unknown>, crawlersChecked = true): Promise<string[]> =>
      (factory as unknown as Spares)
        .crawlers(await settingsOf({}, { rules: { trusted_bots: bots } }), crawlersChecked)
        .map((bot) => bot.name);
    const defaultBots = TrustedBot.defaults().map((bot) => bot.name);

    expect(await spared({})).toEqual(defaultBots);
    expect(await spared({}, false)).toEqual([]);
    expect(await spared({ deny_impostors: false })).toEqual([]);
    expect(await spared({ defaults: false })).toEqual([]);
    const mine = { user_agents: ['MineBot'], domains: ['mine.example'] };
    expect(await spared({ defaults: false, bots: { mine, other: { ...mine, domains: null } } }).catch(String)).toContain(
      'Trusted bot "other" needs at least one user agent and one domain.',
    );
    expect(await spared({ defaults: false, bots: { mine } })).toEqual(['mine']);
    expect(await spared({ bots: { mine } })).toEqual([...defaultBots, 'mine']);
    expect(await spared({ defaults: false, bots: [] })).toEqual([]);

    for (const [bots, message] of [
      [[{ user_agents: ['x'] }], 'rules.trusted_bots.bots must map bot names to arrays.'],
      [{ mine: 'x' }, 'rules.trusted_bots.bots must map bot names to arrays.'],
      [{ mine: { user_agents: 'x' } }, 'rules.trusted_bots.bots.mine.user_agents must be a list of strings.'],
      [{ mine: { domains: [1] } }, 'rules.trusted_bots.bots.mine.domains must be a list of strings.'],
      [{ mine: ['x'] }, 'Trusted bot "mine" needs at least one user agent and one domain.'],
    ] as const) {
      await expect(spared({ bots })).rejects.toThrow(message);
    }
  });

  it('adds the extra patterns to a group of the catalogue', async () => {
    const settings = await settingsOf({}, { probes: { catalogue: { dotfiles: ['/.env'] }, extra: { dotfiles: ['/.git'] } } });

    expect(BuiltinStageFactory.probeGroups(settings)).toEqual({ dotfiles: ['/.env', '/.git'] });
  });
});

describe('the pipeline the panel reads', () => {
  it('switches no component on by default, and leaves out a component stage of a pipeline built by hand', () => {
    const component = Component.fromArray({ name: 'x', match: 'any', action: 'deny', conditions: [{ field: 'path', operator: 'prefix', value: '/x' }] }, 1);

    expect(PipelineCatalog.componentsOn(defaults)).toEqual([]);
    expect(StageRegistry.of([new IpRule({}), new ComponentStage(component)]).stages.map((stage) => stage.entry.id())).toEqual(['ip']);
  });
});

describe('an order the page sends', () => {
  it('passes on a failure that is not a refusal', () => {
    const layout = {
      rearranged: () => {
        throw new TypeError('broken');
      },
    };
    const api = ComponentsApi as unknown as Record<string, (layout: unknown, order: unknown, disabled: unknown) => unknown>;

    expect(() => api['rearranged']?.(layout, [], [])).toThrow(TypeError);
  });
});

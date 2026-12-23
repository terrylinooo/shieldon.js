/*
 * The pipeline the panel arranges is the one the firewall runs: real
 * requests through this package's middleware, with the order and the
 * switches changed through the stores, as the Rule components page
 * stores them (ArrangePipeline over UpdateSettings), and no restart.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ArrangePipeline } from '../../src/actions/arrange-pipeline.js';
import { UpdateSettings } from '../../src/actions/update-settings.js';
import { Role } from '../../src/enums/role.js';
import { Component } from '../../src/components/component.js';
import { Shieldon } from '../../src/config/shieldon.js';
import type { ShieldonConfig } from '../../src/config/shieldon-config.js';
import { EventDispatcher, listen } from '../../src/dispatch/event-dispatcher.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { StageCost } from '../../src/enums/stage-cost.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { VisitorBlocked } from '../../src/events/visitor-blocked.js';
import { HeaderRule } from '../../src/inspection/rules/header-rule.js';
import { UserAgentRule } from '../../src/inspection/rules/user-agent-rule.js';
import type { Stage } from '../../src/inspection/stage.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import { LogQuery } from '../../src/logs/log-query.js';
import { shieldonHandler } from '../../src/middleware/node-handler.js';
import { Accounts } from '../../src/panel/accounts.js';
import { shieldonPanelHandler } from '../../src/panel/handlers.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { ArrangedPipeline } from '../../src/pipeline/arranged-pipeline.js';
import type { PipelineLayout } from '../../src/pipeline/pipeline-layout.js';
import { StageRegistry, type StageContext } from '../../src/pipeline/stage-registry.js';
import { SettingsLoader } from '../../src/settings/settings-loader.js';
import { InMemoryComponentRepository } from '../../src/storage/in-memory-component-repository.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { SqlSchema } from '../../src/storage/sql/sql-schema.js';
import { PanelSqlSchema } from '../../src/panel/panel-sql-schema.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { TestDatabases } from '../fakes/test-databases.js';
import { Client } from '../panel/replay.js';
import { closeServers, serve } from '../panel/support.js';

const SECRET = 'a-secret-key-that-is-long-enough-0123456';

/** Denies the user agents and the header the requests below send. */
const STATIC = {
  rules: {
    ip: { allow: ['192.0.2.1'] },
    user_agent: { deny: ['BadBot'] },
    header: { deny: { 'x-scanner': 'acunetix' } },
  },
};

let dir: string;
const opened: Shieldon[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shieldon-arranged-'));
});

afterEach(async () => {
  await closeServers();
  await Promise.all(opened.splice(0).map((shieldon) => shieldon.close()));
  rmSync(dir, { recursive: true, force: true });
});

/** A Shieldon on `config`, its firewall served with the log of every blocked request; the site answers "Hello". */
async function site(
  config: ShieldonConfig,
): Promise<{ shieldon: Shieldon; base: string; logged: () => Promise<LogEntry[]> }> {
  const shieldon = await Shieldon.create({ settings: STATIC, ...config }, {});
  opened.push(shieldon);
  await shieldon.migrate();
  const { logs } = shieldon.stores;
  const events = new EventDispatcher([
    listen(VisitorBlocked, (event) =>
      logs.append(LogEntry.fromVerdict(event.visitor, event.verdict, event.occurredAt)),
    ),
  ]);
  const base = await serve(
    shieldonHandler({ ...shieldon.middleware({ banSeconds: null, events }) }, (_req, res) => {
      res.end('Hello');
    }),
  );

  return { shieldon, base, logged: async () => [...(await logs.query(new LogQuery({ limit: 100 })))] };
}

/** The status of a request to the site. */
async function status(base: string, path = '/', headers: Record<string, string> = {}): Promise<number> {
  return (await fetch(`${base}${path}`, { headers: { 'user-agent': 'Mozilla/5.0', ...headers } })).status;
}

/** The layout the Rule components page shows: every stored component. */
async function layoutOf(shieldon: Shieldon): Promise<PipelineLayout> {
  const { catalog, settings } = shieldon.pipeline;

  return catalog.layout(await settings.load());
}

interface Switches {
  on?: string[];
  off?: string[];
}

/** The stages switched off after `change`: those off now, less `on`, with `off`. */
function disabledAfter(layout: PipelineLayout, change: Switches): string[] {
  const off = layout.entries.filter((entry) => !entry.enabled).map((entry) => entry.id());

  return [...off.filter((id) => !(change.on ?? []).includes(id)), ...(change.off ?? [])];
}

/** Switch stages as the Rule components page does, through its order check (PHP `ArrangePipeline`). */
async function arrange(shieldon: Shieldon, change: Switches): Promise<void> {
  const layout = await layoutOf(shieldon);
  const update = new UpdateSettings(shieldon.stores.settings, shieldon.pipeline.settings.schema);

  await new ArrangePipeline(update).run(layout, layout.ids(), disabledAfter(layout, change));
}

/** Store an order and switches in the settings store, as the page stores them, without its order check (which refuses a deny before an allow). */
async function store(shieldon: Shieldon, order: (ids: string[]) => string[], change: Switches = {}): Promise<void> {
  const layout = await layoutOf(shieldon);
  const { values, forget } = layout.rearranged(order(layout.ids()), disabledAfter(layout, change)).toSettings();

  await new UpdateSettings(shieldon.stores.settings, shieldon.pipeline.settings.schema).run(values, forget);
}

/** `ids` with `first` moved right before `before`. */
function moved(ids: string[], first: string, before: string): string[] {
  const rest = ids.filter((id) => id !== first);
  rest.splice(rest.indexOf(before), 0, first);

  return rest;
}

/** A component that denies the paths under `prefix`, not stored yet. */
function denying(name: string, prefix: string): Component {
  return Component.fromArray({
    name,
    match: 'all',
    action: 'deny',
    conditions: [{ field: 'path', operator: 'prefix', value: prefix }],
  });
}

/** A component stored and switched on through `from` is in force in `to`, and its panel shows it on; switched off through `to`, it is off in both. */
async function sharesComponents(
  from: { shieldon: Shieldon; base: string },
  to: { shieldon: Shieldon; base: string },
): Promise<void> {
  expect(from.shieldon.stores.components.constructor.name).toBe('SqlComponentRepository');

  const added = await from.shieldon.stores.components.add(denying('No secrets', '/secret'));
  expect([await status(from.base, '/secret/x'), await status(to.base, '/secret/x')]).toEqual([200, 200]);

  await store(from.shieldon, (ids) => ids, { on: [added.stageId()] });
  expect([await status(from.base, '/secret/x'), await status(to.base, '/secret/x')]).toEqual([403, 403]);
  expect((await layoutOf(to.shieldon)).isEnabled(added.stageId())).toBe(true);
  expect((await to.shieldon.pipeline.current()).layout.enabled().map((entry) => entry.id())).toContain(added.stageId());

  // An edit made through the other is in force in the first.
  await to.shieldon.stores.components.update(denying('No secrets', '/hidden').withId(added.id ?? 0));
  expect([await status(from.base, '/hidden'), await status(from.base, '/secret/x')]).toEqual([403, 200]);

  await store(to.shieldon, (ids) => ids, { off: [added.stageId()] });
  expect([await status(from.base, '/hidden'), await status(to.base, '/hidden')]).toEqual([200, 200]);
}

describe('the pipeline the firewall runs is the one the panel arranges', () => {
  it('lets a request through once its stage is switched off, and blocks it again once it is on, with no restart', async () => {
    const { shieldon, base } = await site({ database: { driver: 'memory' }, stages: { ip: true, user_agent: true } });
    const firewall = shieldon.pipeline;

    expect(await status(base, '/', { 'user-agent': 'BadBot/1.0' })).toBe(403);

    await arrange(shieldon, { off: ['user_agent'] });
    expect(await status(base, '/', { 'user-agent': 'BadBot/1.0' })).toBe(200);

    await arrange(shieldon, { on: ['user_agent'] });
    expect(await status(base, '/', { 'user-agent': 'BadBot/1.0' })).toBe(403);
    expect(shieldon.pipeline).toBe(firewall);

    // A built-in stage the configuration leaves out runs once it is switched on.
    expect(await status(base, '/', { 'x-scanner': 'Acunetix' })).toBe(200);
    await arrange(shieldon, { on: ['header'] });
    expect(await status(base, '/', { 'x-scanner': 'Acunetix' })).toBe(403);
  });

  it('decides by the stored order: two stages that decide, swapped, swap the decision and the stage the log names', async () => {
    const { shieldon, base, logged } = await site({
      database: { driver: 'memory' },
      stages: { user_agent: true, header: true },
    });
    const both = { 'user-agent': 'BadBot/1.0', 'x-scanner': 'acunetix' };

    expect(await status(base, '/', both)).toBe(403);
    await store(shieldon, (ids) => moved(ids, 'header', 'user_agent'));
    expect(await status(base, '/', both)).toBe(403);
    expect((await logged()).map((entry) => entry.reason).reverse()).toEqual([
      Reason.UserAgentDenied,
      Reason.HeaderDenied,
    ]);

    // An allow before a deny lets the request through; after it, the deny wins.
    const allowed = await site({ database: { driver: 'memory' }, stages: { ip: true, user_agent: true } });
    const ipFirst = await allowed.shieldon.pipeline.inspect(new Visitor('192.0.2.1', { userAgent: 'BadBot/1.0' }));
    await store(allowed.shieldon, (ids) => moved(ids, 'user_agent', 'ip'));
    const uaFirst = await allowed.shieldon.pipeline.inspect(new Visitor('192.0.2.1', { userAgent: 'BadBot/1.0' }));

    expect([ipFirst.action, ipFirst.reason]).toEqual([Action.Allow, Reason.IpAllowed]);
    expect([uaFirst.action, uaFirst.reason]).toEqual([Action.Deny, Reason.UserAgentDenied]);
  });

  it('runs a component from the component store once it is switched on, and not once it is off', async () => {
    const components = new InMemoryComponentRepository([
      Component.fromArray(
        {
          name: 'No secrets',
          match: 'all',
          action: 'deny',
          conditions: [{ field: 'path', operator: 'prefix', value: '/secret' }],
        },
        1,
      ),
    ]);
    const { shieldon, base, logged } = await site({ database: { driver: 'memory' }, stages: { ip: true }, components });

    expect(await status(base, '/secret/x')).toBe(200);

    await arrange(shieldon, { on: ['component:1'] });
    expect(await status(base, '/secret/x')).toBe(403);
    expect(await status(base, '/public')).toBe(200);
    expect((await logged()).map((entry) => [entry.reason, entry.detail])).toEqual([[Reason.CustomRule, 'No secrets']]);

    // An edit of the component is in force too: its version changed.
    await components.update(
      Component.fromArray(
        {
          name: 'No secrets',
          match: 'all',
          action: 'deny',
          conditions: [{ field: 'path', operator: 'prefix', value: '/public' }],
        },
        1,
      ),
    );
    expect(await status(base, '/public')).toBe(403);

    await arrange(shieldon, { off: ['component:1'] });
    expect(await status(base, '/public')).toBe(200);
  });

  it('puts a change made through one process in force in another sharing the SQLite database', async () => {
    const path = join(dir, 'shared.sqlite');
    const config: ShieldonConfig = { database: { driver: 'sqlite', path }, stages: { ip: true, user_agent: true } };
    const one = await site(config);
    const two = await site(config);
    const bad = { 'user-agent': 'BadBot/1.0' };

    expect([await status(one.base, '/', bad), await status(two.base, '/', bad)]).toEqual([403, 403]);
    await arrange(one.shieldon, { off: ['user_agent'] });
    expect([await status(one.base, '/', bad), await status(two.base, '/', bad)]).toEqual([200, 200]);
    await arrange(two.shieldon, { on: ['user_agent'] });
    expect([await status(one.base, '/', bad), await status(two.base, '/', bad)]).toEqual([403, 403]);

    // A setting a stage is built from, stored by one, is in force in the other.
    await two.shieldon.stores.settings.put(new Map([['rules.user_agent.deny', ['OtherBot']]]));
    expect([await status(one.base, '/', bad), await status(one.base, '/', { 'user-agent': 'OtherBot' })]).toEqual([
      200, 403,
    ]);

    // The components are in the database too: one stored and switched on through one runs in the other.
    await sharesComponents(one, two);
  });

  it('bans a challenged visitor for as long as the stored setting says, the dashboard’s length', async () => {
    const components = new InMemoryComponentRepository([
      Component.fromArray(
        {
          name: 'Login',
          match: 'all',
          action: 'challenge',
          conditions: [{ field: 'path', operator: 'prefix', value: '/login' }],
        },
        1,
      ),
    ]);
    const now = 1_700_000_000;
    const shieldon = await Shieldon.create(
      { database: { driver: 'memory' }, stages: { ip: true }, components, clock: new FrozenClock(now) },
      {},
    );
    opened.push(shieldon);
    const { rules, settings } = shieldon.stores;
    const firewall = shieldon.firewall();
    const expiry = async (ip: string): Promise<number | null | undefined> =>
      (await rules.find(ip))?.expiresAt?.getTime();

    await settings.put(
      new Map<string, unknown>([
        ['pipeline.enabled', ['component:1']],
        ['bans.temporary_seconds', 7200],
      ]),
    );
    expect((await firewall.inspect(new Visitor('203.0.113.5', { path: '/login' }))).context).toMatchObject({
      retry_after: 7200,
    });
    expect(await expiry('203.0.113.5')).toBe((now + 7200) * 1000);

    // Off on the Settings page: no temporary ban, from the next request.
    await settings.put(new Map([['bans.temporary_seconds', null]]));
    expect((await firewall.inspect(new Visitor('203.0.113.6', { path: '/login' }))).action).toBe(Action.Challenge);
    expect(await rules.find('203.0.113.6')).toBeNull();

    // Unstored: the default hour.
    await settings.forget('bans.temporary_seconds');
    await firewall.inspect(new Visitor('203.0.113.7', { path: '/login' }));
    expect(await expiry('203.0.113.7')).toBe((now + 3600) * 1000);

    // banSeconds, given, wins over the setting.
    await shieldon.firewall({ banSeconds: 60 }).inspect(new Visitor('203.0.113.8', { path: '/login' }));
    expect(await expiry('203.0.113.8')).toBe((now + 60) * 1000);
  });

  it('shows on the panel the stages the firewall runs', async () => {
    const shieldon = await Shieldon.create(
      {
        database: { driver: 'memory' },
        panel: { secretKey: SECRET },
        settings: STATIC,
        stages: { ip: true, rule_list: true, user_agent: true, frequency: true },
      },
      {},
    );
    opened.push(shieldon);
    await new Accounts(shieldon.stores.accounts, new PasswordHasher({ iterations: 1000 }), shieldon.clock).create(
      'ada',
      'Ada',
      'a sample passphrase (fake)',
      Role.Owner,
    );
    await store(shieldon, (ids) => moved(ids, 'user_agent', 'ip'), { off: ['frequency', 'rule_list'] });
    const base = await serve(shieldonPanelHandler(shieldon.panelOptions()));
    const browser = new Client(base, 'Mozilla/5.0');
    await browser.send({ method: 'GET', path: '/api/auth/session' });
    await browser.send(
      { method: 'POST', path: '/api/auth/login' },
      { username: 'ada', password: 'a sample passphrase (fake)' },
    );

    const pipeline = JSON.parse((await browser.send({ method: 'GET', path: '/api/components' })).text) as {
      stages: { id: string; enabled: boolean }[];
    };
    const dashboard = JSON.parse((await browser.send({ method: 'GET', path: '/api/dashboard' })).text) as {
      status: { stages: string[] };
    };
    const system = JSON.parse((await browser.send({ method: 'GET', path: '/api/system' })).text) as {
      health: { checks: { label: string; status: string; detail: string }[] };
    };
    const running = await shieldon.pipeline.current();

    expect(running.layout.enabled().map((entry) => entry.id())).toEqual(['user_agent', 'ip']);
    expect(pipeline.stages.filter((stage) => stage.enabled).map((stage) => stage.id)).toEqual(['user_agent', 'ip']);
    expect(dashboard.status.stages).toEqual(['UserAgentRule', 'IpRule']);
    expect(running.stages.map((stage) => stage.constructor.name)).toEqual(dashboard.status.stages);
    expect(system.health.checks.find((check) => check.label === 'Inspection stages')).toEqual({
      label: 'Inspection stages',
      status: 'ok',
      detail: '2 of 13 on, built as a request builds them.',
    });
  });

  for (const dialect of ['mysql', 'pgsql'].filter((name) => TestDatabases.available(name))) {
    it(`puts a change made through one process in force in another on a real ${dialect} server`, async () => {
      const prefix = TestDatabases.prefix();
      const connections = [await TestDatabases.connection(dialect), await TestDatabases.connection(dialect)];
      const [first, second] = connections;

      if (first === null || second === null || first === undefined || second === undefined) {
        throw new Error(TestDatabases.skipReason(dialect));
      }

      const stages = { ip: true, user_agent: true } as const;
      const one = await site({ database: { connection: first, prefix }, stages });
      const two = await site({ database: { connection: second, prefix }, stages });
      const bad = { 'user-agent': 'BadBot/1.0' };

      try {
        expect([await status(one.base, '/', bad), await status(two.base, '/', bad)]).toEqual([403, 403]);
        await arrange(one.shieldon, { off: ['user_agent'] });
        expect([await status(one.base, '/', bad), await status(two.base, '/', bad)]).toEqual([200, 200]);
        await store(two.shieldon, (ids) => moved(ids, 'user_agent', 'ip'), { on: ['user_agent'] });
        expect(
          await one.shieldon.pipeline.inspect(new Visitor('192.0.2.1', { userAgent: 'BadBot/1.0' })),
        ).toMatchObject({
          action: Action.Deny,
          reason: Reason.UserAgentDenied,
        });
        expect([await status(one.base, '/', bad), await status(two.base, '/', bad)]).toEqual([403, 403]);
        await sharesComponents(one, two);
      } finally {
        const db = one.shieldon.database;

        if (db !== null) {
          await new SqlSchema(db).drop();
          await new PanelSqlSchema(db).drop();
        }

        for (const connection of connections) {
          await connection?.close?.();
        }
      }
    });
  }
});

/** A stage of the app's, described, that denies one path. */
class BlockAdmin implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'block_admin',
      name: 'Admin',
      kind: StageKind.Custom,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/admin') ? Verdict.deny(Reason.CustomRule, { detail: 'admin' }) : null;
  }
}

describe('ArrangedPipeline', () => {
  const clock = new FrozenClock(1_700_000_000);

  function pipeline(stages: Record<string, unknown>, settings = new InMemorySettingsRepository()): ArrangedPipeline {
    return new ArrangedPipeline({
      settings: new SettingsLoader(settings),
      stages: stages as never,
      rules: new InMemoryRuleRepository(clock),
      counters: new InMemoryCounterStore(clock),
      clock,
    });
  }

  it('never builds a stage switched off, and builds again only when the stored settings change', async () => {
    const built: StageContext[] = [];
    const settings = new InMemorySettingsRepository();
    await settings.put(new Map([['pipeline.disabled', ['block_admin']]]));
    const arranged = pipeline(
      {
        ip: true,
        block_admin: {
          describe: BlockAdmin,
          create: (context: StageContext) => {
            built.push(context);
            return new BlockAdmin();
          },
        },
      },
      settings,
    );
    const admin = new Visitor('192.0.2.9', { path: '/admin' });

    expect((await arranged.inspect(admin)).isAllowed()).toBe(true);
    expect(built).toHaveLength(0);

    await settings.forget('pipeline.disabled');
    const states = await Promise.all([arranged.current(), arranged.current(), arranged.current()]);
    expect(new Set(states).size).toBe(1);
    expect((await arranged.inspect(admin)).isAllowed()).toBe(false);
    expect(await arranged.current()).toBe(states[0]);
    expect(built).toHaveLength(1);
    expect(built[0]?.layout.isEnabled('block_admin')).toBe(true);

    await settings.put(new Map([['rules.ip.deny', ['192.0.2.10']]]));
    await arranged.inspect(admin);
    expect(built).toHaveLength(2);
    expect(built[1]?.settings.strings('rules.ip.deny')).toEqual(['192.0.2.10']);
  });

  it('reads no component while none is switched on, and their version while one is', async () => {
    const components = new InMemoryComponentRepository();
    let reads = 0;
    const version = components.version.bind(components);
    components.version = () => {
      reads++;
      return version();
    };
    const settings = new InMemorySettingsRepository();
    const arranged = new ArrangedPipeline({
      settings: new SettingsLoader(settings),
      stages: {},
      components,
      rules: new InMemoryRuleRepository(clock),
      counters: new InMemoryCounterStore(clock),
      clock,
    });

    await arranged.current();
    expect(reads).toBe(0);
    await settings.put(new Map([['pipeline.enabled', ['component:7']]]));
    await arranged.current();
    await arranged.current();
    expect(reads).toBe(2);
    // A component switched on that is not stored runs nothing.
    expect((await arranged.current()).stages).toEqual([]);
  });

  it('keeps no failed build, and tries again on the next request', async () => {
    let fail = true;
    const arranged = pipeline({
      block_admin: {
        create: () => {
          if (fail) {
            throw new Error('not yet');
          }

          return new BlockAdmin();
        },
      },
    });

    await expect(arranged.current()).rejects.toThrow('not yet');
    fail = false;
    expect((await arranged.current()).stages).toHaveLength(1);
  });

  it('refuses a factory that gives no stage', async () => {
    await expect(pipeline({ mine: { create: () => ({}) } }).current()).rejects.toThrow(
      'stages.mine: the factory must give a Stage (an object with inspect()).',
    );
    await expect(pipeline({ mine: { create: () => null } }).current()).rejects.toThrow(TypeError);
  });

  it('resets the counts of the stages in force', async () => {
    const counters = new InMemoryCounterStore(clock);
    const arranged = new ArrangedPipeline({
      settings: new SettingsLoader(new InMemorySettingsRepository()),
      stages: { frequency: true },
      rules: new InMemoryRuleRepository(clock),
      counters,
      clock,
    });
    const visitor = new Visitor('192.0.2.20');

    for (let i = 0; i < 5; i++) {
      await arranged.inspect(visitor);
    }

    expect((await arranged.inspect(visitor)).isAllowed()).toBe(false);
    await arranged.reset(visitor);
    expect((await arranged.inspect(visitor)).isAllowed()).toBe(true);
  });

  it('keeps no build from a read of the store older than the build in place', async () => {
    const settings = new InMemorySettingsRepository();
    const all = settings.all.bind(settings);
    let release: () => void = () => undefined;
    let hold: Promise<void> | null = new Promise<void>((resolve) => {
      release = resolve;
    });
    settings.all = async () => {
      const values = await all();
      const held = hold;
      hold = null;
      await held;

      return values;
    };
    const arranged = pipeline({ block_admin: new BlockAdmin() }, settings);
    // Reads the store before the change, and is slow to go on.
    const first = arranged.current();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await settings.put(new Map([['rules.ip.deny', ['192.0.2.1']]]));
    const second = await arranged.current();
    release();
    const old = await first;

    expect(old.version).not.toBe(second.version);
    expect(await arranged.current()).toBe(second);
  });

  it('keeps the build a newer one replaced from being kept', async () => {
    const settings = new InMemorySettingsRepository();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let slow = true;
    const arranged = pipeline(
      {
        block_admin: {
          create: async () => {
            if (slow) {
              slow = false;
              await gate;
            }

            return new BlockAdmin();
          },
        },
      },
      settings,
    );
    const first = arranged.current();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await settings.put(new Map([['rules.ip.deny', ['192.0.2.1']]]));
    const second = await arranged.current();
    release();
    const old = await first;

    expect(old.version).not.toBe(second.version);
    expect(await arranged.current()).toBe(second);
  });
});

describe('StageRegistry', () => {
  it('registers Shieldon’s own stages, an app’s instance and factory, and refuses what does not fit', () => {
    const registry = StageRegistry.from({
      ip: true,
      header: new HeaderRule({}),
      block_admin: new BlockAdmin(),
      plain: { inspect: () => null },
      made: { create: () => new BlockAdmin(), describe: new StageDescription({ id: 'made', name: 'Made' }) },
      bare: { create: () => new BlockAdmin() },
    });

    expect(
      registry.stages.map(({ entry }) => [
        entry.id(),
        entry.source,
        entry.stageClass?.name ?? null,
        entry.stage.described,
      ]),
    ).toEqual([
      ['ip', 'builtin', 'IpRule', true],
      ['header', 'builtin', 'HeaderRule', true],
      ['block_admin', 'app', 'BlockAdmin', true],
      ['plain', 'app', null, false],
      ['made', 'app', null, true],
      ['bare', 'app', null, false],
    ]);
    expect(registry.find('ip')?.create).toBeNull();
    expect(registry.find('nope')).toBeNull();

    for (const [stages, message] of [
      [[], 'stages must map stage ids to stages.'],
      [{ Bad: true }, 'stages: "Bad" is not a stage id'],
      [{ mine: true }, 'stages.mine: true stands for one of Shieldon\'s own stages, and "mine" is none.'],
      [{ mine: 'x' }, 'stages.mine must be true, a Stage or { create, describe? }.'],
      [{ mine: null }, 'stages.mine must be true, a Stage or { create, describe? }.'],
      [
        { ip: new UserAgentRule({}) },
        'stages.ip: the stage describes itself as "user_agent"; register it under that id.',
      ],
      [
        { mine: { create: () => new BlockAdmin(), describe: BlockAdmin } },
        'stages.mine: the stage describes itself as "block_admin"',
      ],
      [
        { mine: { create: () => new BlockAdmin(), describe: {} } },
        'stages.mine.describe must be a stage class with a static describe(), or a StageDescription.',
      ],
    ] as const) {
      expect(() => StageRegistry.from(stages as never)).toThrow(InvalidArgumentError);
      expect(() => StageRegistry.from(stages as never)).toThrow(message);
    }
  });
});

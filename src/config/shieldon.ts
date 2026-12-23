import { ResolveChallenge } from '../actions/resolve-challenge.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import { SyncEdge } from '../actions/sync-edge.js';
import type { DesiredBlocklist } from '../edge/desired-blocklist.js';
import { desiredBlocklistFor } from '../edge/edge-setup.js';
import { EdgeSync } from '../edge/edge-sync.js';
import { EdgeSyncOnChange, type EdgeSyncOnChangeOptions } from '../edge/edge-sync-on-change.js';
import type { EdgeSyncResult } from '../edge/edge-sync-result.js';
import { FetchEdgeHttp } from '../edge/fetch-edge-http.js';
import { EdgeRanges } from '../http/edge-ranges.js';
import { VisitorFactory } from '../http/visitor-factory.js';
import { KeyedSecretBox } from '../panel/keyed-secret-box.js';
import { PanelEdge } from '../panel/panel-edge.js';
import { PanelSettings } from '../panel/panel-settings.js';
import type { CaptchaInterface } from '../captcha/captcha-interface.js';
import { SystemClock } from '../clock/system-clock.js';
import type { Clock } from '../contracts/clock.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { EdgeStateRepository } from '../contracts/edge-state-repository.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import type { SettingsRepository } from '../contracts/settings-repository.js';
import { DatabaseDriver } from '../enums/database-driver.js';
import { StoreDriver } from '../enums/store-driver.js';
import { Firewall, type FirewallOptions } from '../firewall.js';
import type { InspectionPipeline } from '../inspection/inspection-pipeline.js';
import type { ShieldonOptions } from '../middleware/shield.js';
import type { AccountStore } from '../panel/account-store.js';
import { CacheSessionStore } from '../panel/cache-session-store.js';
import { InMemoryAccountStore } from '../panel/in-memory-account-store.js';
import { InMemorySessionStore } from '../panel/in-memory-session-store.js';
import { InMemoryTwoFactorPolicyStore } from '../panel/in-memory-two-factor-policy-store.js';
import type { PanelOptions } from '../panel/panel.js';
import { PanelSqlSchema } from '../panel/panel-sql-schema.js';
import type { SessionStore } from '../panel/session-store.js';
import { SqlAccountStore } from '../panel/sql-account-store.js';
import { SqlSessionStore } from '../panel/sql-session-store.js';
import { SqlTwoFactorPolicyStore } from '../panel/sql-two-factor-policy-store.js';
import type { TwoFactorPolicyStore } from '../panel/two-factor-policy-store.js';
import { LoadedEdgeRanges, type EdgeRangesSource } from '../panel/edge-ranges-source.js';
import { InMemoryAuditStore } from '../panel/in-memory-audit-store.js';
import type { PanelAuditStore } from '../panel/panel-audit.js';
import { SqlAuditStore } from '../panel/sql-audit-store.js';
import type { PanelStorage, PanelVariable } from '../panel/system-api.js';
import { ArrangedPipeline } from '../pipeline/arranged-pipeline.js';
import { StoredTemporaryBans } from '../rules/stored-temporary-bans.js';
import { TemporaryBans } from '../rules/temporary-bans.js';
import { SettingsLoader } from '../settings/settings-loader.js';
import { InMemoryComponentRepository } from '../storage/in-memory-component-repository.js';
import { CacheCounterStore } from '../storage/cache/cache-counter-store.js';
import { InMemoryCounterStore } from '../storage/in-memory-counter-store.js';
import { InMemoryEdgeStateRepository } from '../storage/in-memory-edge-state-repository.js';
import { InMemoryLogRepository } from '../storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../storage/in-memory-settings-repository.js';
import { Database } from '../storage/sql/database.js';
import { NodeSqliteConnection } from '../storage/sql/node-sqlite-connection.js';
import { SqlComponentRepository } from '../storage/sql/sql-component-repository.js';
import { SqlCounterStore } from '../storage/sql/sql-counter-store.js';
import { SqlEdgeStateRepository } from '../storage/sql/sql-edge-state-repository.js';
import { SqlLogRepository } from '../storage/sql/sql-log-repository.js';
import { SqlRuleRepository } from '../storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../storage/sql/sql-schema.js';
import { SqlSettingsRepository } from '../storage/sql/sql-settings-repository.js';
import { InvalidConfigError } from './invalid-config.js';
import {
  resolveShieldonConfig,
  SHIELDON_ENV,
  type ResolvedShieldonConfig,
  type ShieldonConfig,
  type ShieldonEnv,
} from './shieldon-config.js';

/** The drivers a configuration chose. */
export interface ShieldonDrivers {
  readonly database: DatabaseDriver;
  readonly counters: StoreDriver;
  readonly sessions: StoreDriver;
}

/** Every store a configuration builds. */
export interface ShieldonStores {
  readonly rules: RuleRepository;
  readonly logs: LogRepository;
  readonly settings: SettingsRepository;
  readonly edgeState: EdgeStateRepository;
  /**
   * The components built in the panel: `components` when the configuration
   * gives one, else in the database (SqlComponentRepository), shared by
   * every process on it, or this process's memory for driver memory.
   */
  readonly components: ComponentRepository;
  /** The filters' counters, the challenge form's limit, the panel's sign-in throttle and rate limits. */
  readonly counters: CounterStore;
  readonly accounts: AccountStore;
  readonly twoFactorPolicy: TwoFactorPolicyStore;
  readonly sessions: SessionStore;
  /** The panel's audit log: `panel.audit` when given. */
  readonly audit: PanelAuditStore;
}

/** How Shieldon.firewall() builds the Firewall, besides the stores and the clock. */
export interface ShieldonFirewallOptions extends Omit<FirewallOptions, 'clock' | 'temporaryBans'> {
  /**
   * How long a temporary ban lasts, in seconds; null for no temporary
   * bans. Left out, the stored setting `bans.temporary_seconds` in force
   * decides on each challenge (3600 by default; null there for none), as
   * the panel's dashboard and order check read it. Given, it wins over
   * that setting.
   */
  banSeconds?: number | null;
}

/** How Shieldon.middleware() builds the middleware's options. */
export interface ShieldonMiddlewareSetup extends ShieldonFirewallOptions {
  /** The CAPTCHA a challenged visitor solves; without one, a challenged visitor gets the rejection page. */
  captcha?: CaptchaInterface | null;
}

/** The middleware's options a configuration gives: pass them to shieldonHandler() or shieldonMiddleware(), with any others. */
export type ShieldonMiddlewareParts = Required<
  Pick<ShieldonOptions, 'firewall' | 'captcha' | 'resolve' | 'counters' | 'clock' | 'visitors'>
>;

/** What the app gives panelOptions() of its own: what it builds outside the configuration. */
export interface ShieldonPanelSetup {
  /**
   * A pipeline the app built by hand and runs in its own Firewall, for
   * the dashboard and the Rule components page to describe. The page's
   * order and switches do not reach it (the System page warns so). By
   * default the panel gets `pipeline`, the configured ArrangedPipeline,
   * which runs what the page stores.
   */
  pipeline?: InspectionPipeline;
  /**
   * The edge networks' ranges the Edge page lists (PanelOptions.edgeRanges):
   * by default those of `trustedProxies.rangesDirectory`, the directory
   * the firewall's ranges were loaded from, else the ones Shieldon ships.
   */
  edgeRanges?: EdgeRangesSource;
}

/** What Shieldon.syncEdge() builds the sync with. */
export interface ShieldonEdgeSetup {
  /** The HTTP client the drivers call their provider with: a FetchEdgeHttp by default. */
  http?: EdgeHttp;
  /** Hears EdgeSynced after each run. */
  events?: EventDispatcherInterface | null;
}

/**
 * Everything a configuration says, built: the stores (`stores`), the
 * panel's options (`panelOptions()`), and the Firewall and middleware
 * pieces that need the stores. Nothing is global: mount what it gives.
 *
 * The same objects can be built by hand (the stores' constructors), which
 * stays the way for anything the configuration does not cover.
 */
export class Shieldon {
  /** The SQL database every SQL store runs on; null for driver memory. */
  readonly database: Database | null;

  readonly stores: ShieldonStores;

  readonly clock: Clock;

  /** The drivers the configuration chose, from the config, the environment or the defaults. */
  readonly drivers: ShieldonDrivers;

  /**
   * The firewall's pipeline: the configured stages (`stages`), Shieldon's
   * own and the components built in the panel, in the order and with the
   * switches the Rule components page stores, in force from the next
   * request. firewall(), middleware() and panelOptions() share it.
   */
  readonly pipeline: ArrangedPipeline;

  /**
   * Builds the visitor from the request, as `trustedProxies` says: the
   * firewall's (middleware() gives it) and the panel's (panelOptions()), so
   * both read the same client IP, and the Edge page shows the preset in
   * force.
   */
  readonly visitors: VisitorFactory;

  /** The checked configuration, the panel's secret key included: a private field, so logging or serialising a Shieldon shows neither it nor the connection. */
  readonly #config: ResolvedShieldonConfig;

  /** The environment variables the configuration was read with, for the panel's System page. */
  readonly #env: ShieldonEnv;

  private constructor(
    config: ResolvedShieldonConfig,
    env: ShieldonEnv,
    database: Database | null,
    private readonly owned: NodeSqliteConnection | null,
    visitors: VisitorFactory,
  ) {
    this.#config = config;
    this.visitors = visitors;
    this.#env = env;
    this.database = database;
    this.clock = config.clock ?? new SystemClock();
    this.drivers = Object.freeze({
      database: config.database.driver,
      counters: config.counters.driver,
      sessions: config.sessions.driver,
    });
    this.stores = Object.freeze(this.build(config));

    const { stages, settings, traps, routes, resolver } = config.pipeline;

    this.pipeline = new ArrangedPipeline({
      settings: new SettingsLoader(this.stores.settings, settings),
      stages,
      components: this.stores.components,
      rules: this.stores.rules,
      counters: this.stores.counters,
      clock: this.clock,
      ...(resolver === null ? {} : { resolver }),
      ...(traps === null ? {} : { traps }),
      ...(routes === null ? {} : { routes }),
    });
  }

  /**
   * Check a configuration (with the SHIELDON_* environment variables, the
   * config winning) and build its stores. A SQLite file is opened here;
   * call migrate() to create the tables.
   *
   * @throws {InvalidConfigError} naming the key at fault.
   */
  static async create(config: ShieldonConfig = {}, env: ShieldonEnv = process.env): Promise<Shieldon> {
    const resolved = resolveShieldonConfig(config, env);
    const { driver, path, connection, prefix } = resolved.database;
    const visitors = await Shieldon.visitorsFor(resolved);

    if (driver === DatabaseDriver.Memory) {
      return new Shieldon(resolved, env, null, null, visitors);
    }

    if (connection !== null) {
      return new Shieldon(resolved, env, new Database(connection, prefix), null, visitors);
    }

    const owned = await NodeSqliteConnection.open(path ?? '');

    return new Shieldon(resolved, env, new Database(owned, prefix), owned, visitors);
  }

  /**
   * The VisitorFactory `trustedProxies` describes: the preset's edge with
   * its ranges (refreshed ones from `rangesDirectory` when it holds them)
   * and `proxies`, or `proxies` alone over X-Forwarded-For.
   */
  private static async visitorsFor(config: ResolvedShieldonConfig): Promise<VisitorFactory> {
    const { preset, proxies, rangesDirectory } = config.trustedProxies;

    return preset === null
      ? new VisitorFactory({ trustedProxies: proxies })
      : VisitorFactory.forEdge(preset, { ranges: await EdgeRanges.load(preset, rangesDirectory), proxies });
  }

  /**
   * Create every table the configured stores need, the panel's included,
   * and the indexes a newer version adds: idempotent, run it on each
   * deploy. Nothing to do for driver memory.
   */
  async migrate(): Promise<void> {
    if (this.database !== null) {
      await new SqlSchema(this.database).create();
      await new PanelSqlSchema(this.database).create();
    }
  }

  /** The tables migrate() creates, with the prefix; none for driver memory. */
  tables(): string[] {
    const db = this.database;

    return db === null
      ? []
      : [...Database.TABLES.map((table) => db.name(table)), ...PanelSqlSchema.TABLES.map((table) => db.prefix + table)];
  }

  /** Temporary bans in the configured rules, on the configured clock. */
  temporaryBans(seconds = 3600): TemporaryBans {
    return new TemporaryBans(this.stores.rules, this.clock, seconds);
  }

  /**
   * A Firewall over `pipeline` (the ArrangedPipeline), with temporary bans
   * in the configured rules and the configured clock: as long as the
   * stored `bans.temporary_seconds` says (StoredTemporaryBans), or
   * `banSeconds` when it is given.
   */
  firewall(options: ShieldonFirewallOptions = {}): Firewall {
    const { banSeconds, ...rest } = options;
    const temporaryBans =
      banSeconds === undefined
        ? new StoredTemporaryBans(this.stores.rules, this.clock, async () =>
            (await this.pipeline.current()).settings.nullableInt('bans.temporary_seconds', 3600),
          )
        : banSeconds === null
          ? null
          : this.temporaryBans(banSeconds);

    return new Firewall(this.pipeline, { ...rest, clock: this.clock, temporaryBans });
  }

  /**
   * The middleware's options that need the stores: the Firewall (as
   * firewall() builds it), the CAPTCHA with its check over the configured
   * rules, the counters of the challenge form's limit and the clock.
   * `shieldonHandler({ ...shieldon.middleware({ captcha }), locale: 'fr' }, app)`
   * adds any other option.
   */
  middleware(options: ShieldonMiddlewareSetup = {}): ShieldonMiddlewareParts {
    const { captcha = null, ...firewall } = options;

    return {
      firewall: this.firewall(firewall),
      captcha,
      resolve: captcha === null ? null : new ResolveChallenge(this.stores.rules, this.pipeline, options.events ?? null),
      counters: this.stores.counters,
      clock: this.clock,
      visitors: this.visitors,
    };
  }

  /**
   * What the edge firewalls should block under the settings in force
   * (desiredBlocklistFor()): the permanent bans, without the addresses
   * edgeSafetyFor() keeps off, the crawlers the pipeline's trusted-crawler
   * stage verified among them while `edge.skip_trusted_bots` is on.
   *
   * @throws {InvalidEdgeSettingError} (rejects) when the cap, never_block or the allow list is malformed.
   */
  async desiredBlocklist(): Promise<DesiredBlocklist> {
    const { settings, stages } = await this.pipeline.current();

    return desiredBlocklistFor(this.stores.rules, settings, stages);
  }

  /**
   * A SyncEdge over the drivers `edge.drivers` lists, built from the
   * settings in force (`edge.providers.*`, stored credentials opened with
   * the panel's secret key), the desired blocklist of desiredBlocklist()
   * and the configured edge state, so the Edge pages show what it did.
   * Build one for each run, from a scheduled job and, through
   * EdgeSyncOnChange, soon after a ban: a change made on the panel then
   * applies to the next run. A listed driver that cannot be built has a
   * result with its error. Run it with `edge.dry_run` (the panel's "Dry
   * run" switch): `sync.run(settings.bool('edge.dry_run', false))`, as
   * runEdgeSync() does.
   *
   * @throws {InvalidEdgeSettingError} (rejects) when the cap, never_block or the allow list is malformed.
   */
  async syncEdge(setup: ShieldonEdgeSetup = {}): Promise<SyncEdge> {
    const { settings, stages } = await this.pipeline.current();
    const secretKey = this.#config.panel?.secretKey ?? null;
    const edge = new PanelEdge(
      new PanelSettings(
        this.pipeline.settings,
        secretKey === null ? null : new KeyedSecretBox(secretKey, 'shieldon settings'),
      ),
      this.stores.edgeState,
      setup.http ?? new FetchEdgeHttp(),
    );
    const { built, problems } = await edge.providers(settings);
    const services = Object.fromEntries(Object.keys(problems).map((name) => [name, PanelEdge.DRIVERS[name] ?? name]));

    return new SyncEdge(
      new EdgeSync(desiredBlocklistFor(this.stores.rules, settings, stages), built),
      this.stores.edgeState,
      this.clock,
      { events: setup.events ?? null, unbuilt: problems, services },
    );
  }

  /**
   * An EdgeSyncOnChange that runs runEdgeSync() soon after a ban, an
   * unban or an edge setting changed, while `edge.sync_on_change` is on:
   * give its listeners() to the EventDispatcher the firewall and the
   * actions dispatch to.
   */
  edgeSyncOnChange(setup: ShieldonEdgeSetup = {}, options: EdgeSyncOnChangeOptions = {}): EdgeSyncOnChange {
    return new EdgeSyncOnChange(() => this.runEdgeSync(setup), this.pipeline.settings, options);
  }

  /**
   * Run syncEdge() once, a dry run while `edge.dry_run` is on, for a
   * scheduled job or EdgeSyncOnChange. Nothing to do while `edge.drivers`
   * lists none.
   *
   * @returns The results keyed by the provider's name; empty when no driver is listed.
   * @throws {InvalidEdgeSettingError} (rejects) when the cap, never_block or the allow list is malformed.
   */
  async runEdgeSync(setup: ShieldonEdgeSetup = {}): Promise<Map<string, EdgeSyncResult>> {
    const { settings } = await this.pipeline.current();

    if (PanelEdge.drivers(settings).length === 0) {
      return new Map();
    }

    return (await this.syncEdge(setup)).run(settings.bool('edge.dry_run', false));
  }

  /**
   * The panel's options: the configuration's `panel` section over the
   * configured accounts, sessions, two-factor policy and counters. Give
   * them to shieldonPanelHandler() or shieldonPanelMiddleware(). The
   * panel gets `pipeline`, so what the Rule components page stores is what
   * the firewall runs, and `visitors`, so it reads the client IP as the
   * firewall does and the Edge page shows the preset of `trustedProxies`.
   * `setup` gives what the app builds itself: where the edge networks'
   * ranges come from, when not from `trustedProxies.rangesDirectory`;
   * and, for an app that runs a pipeline it built by hand, that pipeline
   * to describe instead.
   *
   * @throws {InvalidConfigError} when the configuration has no panel.
   */
  panelOptions(setup: ShieldonPanelSetup = {}): PanelOptions {
    const { panel } = this.#config;

    if (panel === null) {
      throw new InvalidConfigError(
        'The configuration has no panel: give panel.secretKey (or SHIELDON_PANEL_SECRET_KEY).',
        'panel.secretKey',
      );
    }

    return {
      ...panel,
      ...(setup.pipeline === undefined
        ? { pipeline: this.pipeline }
        : {
            pipeline: setup.pipeline,
            staticSettings: this.#config.pipeline.settings,
            components: this.stores.components,
            ...(this.#config.pipeline.traps === null ? {} : { traps: this.#config.pipeline.traps }),
            ...(this.#config.pipeline.routes === null ? {} : { routes: this.#config.pipeline.routes }),
          }),
      visitors: this.visitors,
      edgeRanges: setup.edgeRanges ?? new LoadedEdgeRanges(this.#config.trustedProxies.rangesDirectory),
      accounts: this.stores.accounts,
      sessions: this.stores.sessions,
      twoFactorPolicy: this.stores.twoFactorPolicy,
      counters: this.stores.counters,
      audit: this.stores.audit,
      rules: this.stores.rules,
      logs: this.stores.logs,
      settings: this.stores.settings,
      edgeState: this.stores.edgeState,
      clock: this.clock,
      system: {
        storage: this.storage(),
        variables: this.variables(),
        environment: this.#env['NODE_ENV'] ?? null,
      },
    };
  }

  /** Where each kind of data is kept, for the panel's System page. */
  private storage(): PanelStorage[] {
    const db = this.database;
    const driver = this.drivers.database;
    const counters = this.#config.counters;
    const kept = (id: 'rules' | 'logs' | 'settings'): PanelStorage =>
      db === null
        ? {
            id,
            type: 'cache',
            store: 'memory',
            driver: 'memory',
            table: null,
            class: null,
            status: 'single_server',
            config: 'database.driver',
          }
        : {
            id,
            type: 'database',
            store: driver,
            driver: db.dialect,
            table: db.name(id),
            class: null,
            status: driver === DatabaseDriver.Sqlite ? 'single_server' : 'database',
            config: 'database.driver',
          };
    const counted: PanelStorage =
      counters.cache !== null
        ? {
            id: 'counters',
            type: 'cache',
            store: 'cache',
            driver: counters.cache.constructor.name,
            table: null,
            class: null,
            status: 'unknown',
            config: 'counters.cache',
          }
        : db === null || counters.driver === StoreDriver.Memory
          ? {
              id: 'counters',
              type: 'cache',
              store: 'memory',
              driver: 'memory',
              table: null,
              class: null,
              status: 'single_server',
              config: 'counters.driver',
            }
          : { ...kept('rules'), id: 'counters', table: db.name('counters'), config: 'counters.driver' };

    return [
      counted,
      kept('rules'),
      kept('logs'),
      kept('settings'),
      {
        id: 'settings_cache',
        type: 'cache',
        store: null,
        driver: null,
        table: null,
        class: null,
        status: 'uncached',
        config: 'settings',
      },
    ];
  }

  /** The SHIELDON_* variables, the secret key only as set or not. */
  private variables(): PanelVariable[] {
    return Object.entries(SHIELDON_ENV).map(([name, config]) => ({
      name,
      config,
      value: this.#env[name] ?? null,
      secret: name === 'SHIELDON_PANEL_SECRET_KEY',
    }));
  }

  /** Close the SQLite file create() opened; an app's own connection is the app's to close. */
  async close(): Promise<void> {
    await this.owned?.close();
  }

  private build(config: ResolvedShieldonConfig): ShieldonStores {
    const { counters, sessions } = config;
    const db = this.database;
    const clock = this.clock;
    const memoryCounters = (): CounterStore => new InMemoryCounterStore(clock);
    const counterStore =
      counters.cache !== null
        ? new CacheCounterStore(counters.cache, { clock })
        : db === null || counters.driver === StoreDriver.Memory
          ? memoryCounters()
          : new SqlCounterStore(db, clock);
    const sessionStore =
      sessions.cache !== null
        ? new CacheSessionStore(sessions.cache, { clock })
        : db === null || sessions.driver === StoreDriver.Memory
          ? new InMemorySessionStore()
          : new SqlSessionStore(db);

    if (db === null) {
      return {
        rules: new InMemoryRuleRepository(clock),
        logs: new InMemoryLogRepository(),
        settings: new InMemorySettingsRepository(),
        edgeState: new InMemoryEdgeStateRepository(),
        components: config.pipeline.components ?? new InMemoryComponentRepository(),
        counters: counterStore,
        accounts: new InMemoryAccountStore(),
        twoFactorPolicy: new InMemoryTwoFactorPolicyStore(),
        sessions: sessionStore,
        audit: config.panel?.audit ?? new InMemoryAuditStore(),
      };
    }

    return {
      rules: new SqlRuleRepository(db, clock),
      logs: new SqlLogRepository(db),
      settings: new SqlSettingsRepository(db),
      edgeState: new SqlEdgeStateRepository(db),
      components: config.pipeline.components ?? new SqlComponentRepository(db, clock),
      counters: counterStore,
      accounts: new SqlAccountStore(db),
      twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
      sessions: sessionStore,
      audit: config.panel?.audit ?? new SqlAuditStore(db),
    };
  }
}

import { ResolveChallenge } from '../actions/resolve-challenge.js';
import type { CaptchaInterface } from '../captcha/captcha-interface.js';
import { SystemClock } from '../clock/system-clock.js';
import type { Clock } from '../contracts/clock.js';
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
import { TemporaryBans } from '../rules/temporary-bans.js';
import { CacheCounterStore } from '../storage/cache/cache-counter-store.js';
import { InMemoryCounterStore } from '../storage/in-memory-counter-store.js';
import { InMemoryEdgeStateRepository } from '../storage/in-memory-edge-state-repository.js';
import { InMemoryLogRepository } from '../storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../storage/in-memory-settings-repository.js';
import { Database } from '../storage/sql/database.js';
import { NodeSqliteConnection } from '../storage/sql/node-sqlite-connection.js';
import { SqlCounterStore } from '../storage/sql/sql-counter-store.js';
import { SqlEdgeStateRepository } from '../storage/sql/sql-edge-state-repository.js';
import { SqlLogRepository } from '../storage/sql/sql-log-repository.js';
import { SqlRuleRepository } from '../storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../storage/sql/sql-schema.js';
import { SqlSettingsRepository } from '../storage/sql/sql-settings-repository.js';
import { InvalidConfigError } from './invalid-config.js';
import {
  resolveShieldonConfig,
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
  /** The filters' counters, the challenge form's limit, the panel's sign-in throttle and rate limits. */
  readonly counters: CounterStore;
  readonly accounts: AccountStore;
  readonly twoFactorPolicy: TwoFactorPolicyStore;
  readonly sessions: SessionStore;
}

/** How Shieldon.firewall() builds the Firewall, besides the stores and the clock. */
export interface ShieldonFirewallOptions extends Omit<FirewallOptions, 'clock' | 'temporaryBans'> {
  /** How long a temporary ban lasts, in seconds: 3600 by default; null for no temporary bans. */
  banSeconds?: number | null;
}

/** How Shieldon.middleware() builds the middleware's options. */
export interface ShieldonMiddlewareSetup extends ShieldonFirewallOptions {
  /** The CAPTCHA a challenged visitor solves; without one, a challenged visitor gets the rejection page. */
  captcha?: CaptchaInterface | null;
}

/** The middleware's options a configuration gives: pass them to shieldonHandler() or shieldonMiddleware(), with any others. */
export type ShieldonMiddlewareParts = Required<
  Pick<ShieldonOptions, 'firewall' | 'captcha' | 'resolve' | 'counters' | 'clock'>
>;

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

  /** The checked configuration, the panel's secret key included: a private field, so logging or serialising a Shieldon shows neither it nor the connection. */
  readonly #config: ResolvedShieldonConfig;

  private constructor(
    config: ResolvedShieldonConfig,
    database: Database | null,
    private readonly owned: NodeSqliteConnection | null,
  ) {
    this.#config = config;
    this.database = database;
    this.clock = config.clock ?? new SystemClock();
    this.drivers = Object.freeze({
      database: config.database.driver,
      counters: config.counters.driver,
      sessions: config.sessions.driver,
    });
    this.stores = Object.freeze(this.build(config));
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

    if (driver === DatabaseDriver.Memory) {
      return new Shieldon(resolved, null, null);
    }

    if (connection !== null) {
      return new Shieldon(resolved, new Database(connection, prefix), null);
    }

    const owned = await NodeSqliteConnection.open(path ?? '');

    return new Shieldon(resolved, new Database(owned, prefix), owned);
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

  /** A Firewall over `pipeline`, with temporary bans in the configured rules and the configured clock. */
  firewall(pipeline: InspectionPipeline, options: ShieldonFirewallOptions = {}): Firewall {
    const { banSeconds = 3600, ...rest } = options;

    return new Firewall(pipeline, {
      ...rest,
      clock: this.clock,
      temporaryBans: banSeconds === null ? null : this.temporaryBans(banSeconds),
    });
  }

  /**
   * The middleware's options that need the stores: the Firewall (as
   * firewall() builds it), the CAPTCHA with its check over the configured
   * rules, the counters of the challenge form's limit and the clock.
   * `shieldonHandler({ ...shieldon.middleware(pipeline, { captcha }), locale: 'fr' }, app)`
   * adds any other option.
   */
  middleware(pipeline: InspectionPipeline, options: ShieldonMiddlewareSetup = {}): ShieldonMiddlewareParts {
    const { captcha = null, ...firewall } = options;

    return {
      firewall: this.firewall(pipeline, firewall),
      captcha,
      resolve: captcha === null ? null : new ResolveChallenge(this.stores.rules, pipeline, options.events ?? null),
      counters: this.stores.counters,
      clock: this.clock,
    };
  }

  /**
   * The panel's options: the configuration's `panel` section over the
   * configured accounts, sessions, two-factor policy and counters. Give
   * them to shieldonPanelHandler() or shieldonPanelMiddleware().
   *
   * @throws {InvalidConfigError} when the configuration has no panel.
   */
  panelOptions(): PanelOptions {
    const { panel } = this.#config;

    if (panel === null) {
      throw new InvalidConfigError(
        'The configuration has no panel: give panel.secretKey (or SHIELDON_PANEL_SECRET_KEY).',
        'panel.secretKey',
      );
    }

    return {
      ...panel,
      accounts: this.stores.accounts,
      sessions: this.stores.sessions,
      twoFactorPolicy: this.stores.twoFactorPolicy,
      counters: this.stores.counters,
      clock: this.clock,
    };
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
        counters: counterStore,
        accounts: new InMemoryAccountStore(),
        twoFactorPolicy: new InMemoryTwoFactorPolicyStore(),
        sessions: sessionStore,
      };
    }

    return {
      rules: new SqlRuleRepository(db, clock),
      logs: new SqlLogRepository(db),
      settings: new SqlSettingsRepository(db),
      edgeState: new SqlEdgeStateRepository(db),
      counters: counterStore,
      accounts: new SqlAccountStore(db),
      twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
      sessions: sessionStore,
    };
  }
}

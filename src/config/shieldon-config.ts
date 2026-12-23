import { readFile } from 'node:fs/promises';
import type { AppRoutes } from '../contracts/app-routes.js';
import type { Cache } from '../contracts/cache.js';
import type { Clock } from '../contracts/clock.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import type { HostnameResolver } from '../contracts/hostname-resolver.js';
import { DatabaseDriver } from '../enums/database-driver.js';
import { StoreDriver } from '../enums/store-driver.js';
import { type TrustedEdge, trustedEdgeFromName } from '../enums/trusted-edge.js';
import { InvalidArgumentError } from '../errors.js';
import { TrapFile } from '../honeypot/trap-file.js';
import { TrapSet } from '../honeypot/trap-set.js';
import { IpRange } from '../net/ip-range.js';
import type { PanelOptions } from '../panel/panel.js';
import { StageRegistry, type StageMap } from '../pipeline/stage-registry.js';
import type { SettingsTree } from '../settings/settings.js';
import type { SqlConnection } from '../storage/sql/sql-connection.js';
import { enumCases, enumTryFrom } from '../support/enum.js';
import { InvalidConfigError } from './invalid-config.js';

/** Where every table is kept: the PHP package's `database` section. */
export interface DatabaseConfig {
  /**
   * `memory` (this process only: tests and demos), `sqlite` (a file opened
   * with node:sqlite), `mysql` or `pgsql` (the app's connection). Taken
   * from `connection.driver`, or `sqlite` for a `path`, when left out.
   */
  driver?: DatabaseDriver;
  /** The SQLite file (`sqlite`). */
  path?: string;
  /** The app's SqlConnection: required for `mysql` and `pgsql`, or instead of `path` for `sqlite`. */
  connection?: SqlConnection;
  /** The table prefix: "shieldon_" by default, as the SQL stores. */
  prefix?: string;
}

/** Where the counters, or the panel's sessions, are kept. */
export interface StoreConfig {
  /** `database` (the default, `memory` when `database.driver` is), `cache` or `memory`. */
  driver?: StoreDriver;
  /** The app's Cache (a Redis adapter, a FileCache): required for `cache`. */
  cache?: Cache;
}

/** The admin panel: its options, and where its sessions are kept. */
export interface PanelConfig {
  /** At least 32 random characters, kept out of the code (`SHIELDON_PANEL_SECRET_KEY`). */
  secretKey?: string;
  /** "/shieldon" by default (`SHIELDON_PANEL_PATH`). */
  path?: string;
  /** 30 by default (`SHIELDON_PANEL_SESSION_MINUTES`). */
  sessionMinutes?: number;
  secureCookie?: boolean;
  cookieName?: string;
  appName?: string;
  locale?: string;
  /** Where the sessions are kept (`SHIELDON_PANEL_SESSIONS_DRIVER`). */
  sessions?: StoreConfig;
  /** The objects of PanelOptions a JSON file cannot hold (the client IP comes from `trustedProxies`, as the firewall's). */
  hasher?: NonNullable<PanelOptions['hasher']>;
  nonce?: NonNullable<PanelOptions['nonce']>;
  logos?: NonNullable<PanelOptions['logos']>;
  audit?: NonNullable<PanelOptions['audit']>;
}

/**
 * How the client's address is read behind an edge network or a proxy (PHP
 * `shieldon.trusted_proxies`): the firewall's VisitorFactory
 * (Shieldon.visitors, which middleware() gives) and the panel's are built
 * from it, so both see the same client and the panel shows the preset in
 * force.
 */
export interface TrustedProxiesConfig {
  /**
   * The edge network in front of the site: cloudflare, aws, google (or
   * gcp) or azure (`SHIELDON_TRUSTED_PROXY_PRESET`). Its published ranges
   * are trusted and its header carries the client's address
   * (VisitorFactory.forEdge()). None by default: the client is the
   * connection's address, or the last untrusted entry of X-Forwarded-For
   * when it comes from one of `proxies`.
   */
  preset?: string | null;
  /** Addresses and CIDR ranges of what sits between the edge and the server, such as a load balancer's subnet. */
  proxies?: readonly string[];
  /**
   * The directory EdgeRanges.write() keeps the refreshed ranges in: the
   * preset's ranges are loaded from it when create() runs, and the Edge
   * ranges page lists its copies. The ranges Shieldon ships by default.
   */
  rangesDirectory?: string | null;
}

/**
 * The configuration Shieldon.create() builds the stores from, the
 * counterpart of the PHP package's config/shieldon.php: plain data (a
 * parsed JSON file) plus the objects only code can give (a connection, a
 * cache, a clock).
 */
export interface ShieldonConfig {
  database?: DatabaseConfig;
  /** Where the filters' and the panel's counters are kept (`SHIELDON_COUNTERS_DRIVER`). */
  counters?: StoreConfig;
  /**
   * The admin panel: none without a `secretKey` (here or in
   * SHIELDON_PANEL_SECRET_KEY). `sessions` alone still says where the
   * command line finds the sessions to end.
   */
  panel?: PanelConfig;
  /** The stores' clock: the system clock by default. */
  clock?: Clock;
  /**
   * The firewall's stages by id, in their default order (PHP
   * `shieldon.stages`): `true` for Shieldon's own stage of that id, built
   * from the settings; a Stage instance; or `{ create, describe? }`, a
   * factory called only while the stage is switched on. The Rule
   * components page reorders them and switches them on and off; Shieldon's
   * own stages left out are listed there switched off. StageRegistry.DEFAULT
   * (the PHP package's list) by default.
   */
  stages?: StageMap;
  /**
   * The static settings (the sections of the PHP package's
   * config/shieldon.php: `rules`, `filters`, `bans`, `honeypot`,
   * `probes`, `ipv6_prefix`...), nested: what each stage is built from
   * where nothing is stored, and each setting's default on the panel.
   */
  settings?: SettingsTree;
  /**
   * The components built in the panel: by default in the database
   * (SqlComponentRepository, the "components" table migrate() creates),
   * shared by every process on it, or this process's memory for driver
   * memory (InMemoryComponentRepository).
   */
  components?: ComponentRepository;
  /** The honeypot's traps (a TrapFile or a TrapSet); without them the honeypot lets every request through. */
  traps?: TrapFile | TrapSet;
  /** The app's routes, which win over a scanner probe's pattern. */
  routes?: AppRoutes;
  /** The DNS lookups of the reverse-DNS and trusted-crawler stages: a SystemResolver by default. */
  resolver?: HostnameResolver;
  /** How the client's address is read behind an edge network or a proxy: the connection's address by default. */
  trustedProxies?: TrustedProxiesConfig;
}

/** The environment variables read: `process.env` by default. */
export type ShieldonEnv = Readonly<Record<string, string | undefined>>;

/**
 * A store choice, its cache when it needs one.
 *
 * @internal Not exported from the package root.
 */
export interface ResolvedStore {
  readonly driver: StoreDriver;
  readonly cache: Cache | null;
}

/**
 * The panel's options a configuration gives (the stores aside).
 *
 * @internal Not exported from the package root.
 */
export type ResolvedPanelConfig = Readonly<
  Pick<PanelOptions, 'secretKey'> & Omit<PanelConfig, 'secretKey' | 'sessions'>
>;

/**
 * How the client's address is read, checked.
 *
 * @internal Not exported from the package root.
 */
export interface ResolvedTrustedProxies {
  readonly preset: TrustedEdge | null;
  readonly proxies: readonly string[];
  readonly rangesDirectory: string | null;
}

/**
 * Where every table is kept, checked.
 *
 * @internal Not exported from the package root.
 */
export interface ResolvedDatabase {
  readonly driver: DatabaseDriver;
  readonly path: string | null;
  readonly connection: SqlConnection | null;
  readonly prefix: string;
}

/**
 * A checked configuration: every choice made, from the config, the
 * environment or the defaults.
 *
 * @internal Not exported from the package root.
 */
export interface ResolvedShieldonConfig {
  readonly database: ResolvedDatabase;
  readonly counters: ResolvedStore;
  /** Where the panel's sessions are kept, even without a panel (`shieldon admin password` ends them). */
  readonly sessions: ResolvedStore;
  readonly panel: ResolvedPanelConfig | null;
  readonly clock: Clock | null;
  /** The firewall's pipeline: its stages, static settings and what its stages are built with. */
  readonly pipeline: ResolvedPipelineConfig;
  readonly trustedProxies: ResolvedTrustedProxies;
}

/**
 * What the firewall's pipeline is built from, checked.
 *
 * @internal Not exported from the package root.
 */
export interface ResolvedPipelineConfig {
  readonly stages: StageMap;
  readonly settings: SettingsTree;
  readonly components: ComponentRepository | null;
  readonly traps: TrapFile | TrapSet | null;
  readonly routes: AppRoutes | null;
  readonly resolver: HostnameResolver | null;
}

/** The environment variables Shieldon.create() reads, under the keys they stand for. */
export const SHIELDON_ENV = Object.freeze({
  SHIELDON_DB_DRIVER: 'database.driver',
  SHIELDON_DB_PATH: 'database.path',
  SHIELDON_DB_PREFIX: 'database.prefix',
  SHIELDON_COUNTERS_DRIVER: 'counters.driver',
  SHIELDON_PANEL_SESSIONS_DRIVER: 'panel.sessions.driver',
  SHIELDON_PANEL_PATH: 'panel.path',
  SHIELDON_PANEL_SECRET_KEY: 'panel.secretKey',
  SHIELDON_PANEL_SESSION_MINUTES: 'panel.sessionMinutes',
  SHIELDON_TRUSTED_PROXY_PRESET: 'trustedProxies.preset',
} as const);

const PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]{0,31})?$/;

const KEYS: Readonly<Record<string, readonly string[]>> = {
  '': [
    'database',
    'counters',
    'panel',
    'clock',
    'stages',
    'settings',
    'components',
    'traps',
    'routes',
    'resolver',
    'trustedProxies',
  ],
  database: ['driver', 'path', 'connection', 'prefix'],
  counters: ['driver', 'cache'],
  panel: [
    'secretKey',
    'path',
    'sessionMinutes',
    'secureCookie',
    'cookieName',
    'appName',
    'locale',
    'sessions',
    'hasher',
    'nonce',
    'logos',
    'audit',
  ],
  'panel.sessions': ['driver', 'cache'],
  trustedProxies: ['preset', 'proxies', 'rangesDirectory'],
};

type Section = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Section {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasMethods(value: unknown, ...methods: string[]): boolean {
  return isRecord(value) && methods.every((method) => typeof value[method] === 'function');
}

/** A section of the config: an object of known keys, or {} when left out. */
function section(value: unknown, key: string): Section {
  if (value === undefined) {
    return {};
  }

  if (!isRecord(value)) {
    throw new InvalidConfigError(`${key === '' ? 'The config' : key} must be an object.`, key);
  }

  for (const name of Object.keys(value)) {
    if (!(KEYS[key] ?? []).includes(name)) {
      const full = key === '' ? name : `${key}.${name}`;

      throw new InvalidConfigError(`Unknown config key "${full}".`, full);
    }
  }

  return value;
}

/** A value, and how a message names where it came from: `key`, or `VARIABLE (key)`. */
interface Picked {
  readonly value: unknown;
  readonly label: string;
  readonly fromEnv: boolean;
}

/** A value a message can show: short and plain, nothing that could hold a password or a URL. */
const SHOWN = /^[\w .-]{0,32}$/;

/** What a refusal says about the value given, without showing one that may hold a secret. */
function shown(value: unknown): string {
  return typeof value === 'number' || (typeof value === 'string' && SHOWN.test(value))
    ? `${JSON.stringify(value)} given`
    : 'the value given is not shown (it may hold a secret)';
}

/** Reads the environment: an empty variable counts as unset. */
class Sources {
  constructor(private readonly env: ShieldonEnv) {}

  /** The variable that stands for `key`, and its value, when it is set. */
  fromEnv(key: string): Picked | null {
    for (const [name, standsFor] of Object.entries(SHIELDON_ENV)) {
      const value = this.env[name];

      if (standsFor === key && value !== undefined && value !== '') {
        return { value, label: `${name} (${key})`, fromEnv: true };
      }
    }

    return null;
  }

  /** The config's value, else the environment's, else null. */
  pick(value: unknown, key: string): Picked | null {
    return value === undefined ? this.fromEnv(key) : { value, label: key, fromEnv: false };
  }
}

function string(picked: Picked | null): string | null {
  if (picked !== null && typeof picked.value !== 'string') {
    throw new InvalidConfigError(`${picked.label} must be a string.`, keyOf(picked));
  }

  return picked === null ? null : (picked.value as string);
}

function choice<const E extends Readonly<Record<string, string>>>(
  enumObject: E,
  picked: Picked | null,
): E[keyof E] | null {
  if (picked === null) {
    return null;
  }

  const value = enumTryFrom(enumObject, picked.value);

  if (value === null) {
    throw new InvalidConfigError(
      `${picked.label} must be one of ${enumCases(enumObject).join(', ')}, ${shown(picked.value)}.`,
      keyOf(picked),
    );
  }

  return value;
}

function integer(picked: Picked | null): number | null {
  if (picked === null) {
    return null;
  }

  const { value } = picked;
  const number = picked.fromEnv && typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;

  if (typeof number !== 'number' || !Number.isSafeInteger(number)) {
    throw new InvalidConfigError(`${picked.label} must be a whole number, ${shown(value)}.`, keyOf(picked));
  }

  return number;
}

/** The key a picked value stands for: its label without the variable. */
function keyOf(picked: Picked): string {
  return picked.fromEnv ? picked.label.slice(picked.label.indexOf('(') + 1, -1) : picked.label;
}

function optionalBoolean(value: unknown, key: string): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new InvalidConfigError(`${key} must be true or false.`, key);
  }

  return value;
}

/** The config's own value, without the environment's. */
function fromConfig(value: unknown, key: string): Picked | null {
  return value === undefined ? null : { value, label: key, fromEnv: false };
}

/** The SQL drivers a connection can be of. */
const CONNECTED: readonly string[] = [DatabaseDriver.Sqlite, DatabaseDriver.MySql, DatabaseDriver.PostgreSql];

/** The database: chosen by the config when it says anything of where (a driver, a path, a connection), else by the environment. */
function database(config: Section, sources: Sources): ResolvedDatabase {
  const given = section(config['database'], 'database');
  const connection = given['connection'] ?? null;
  const prefixPicked = sources.pick(given['prefix'], 'database.prefix');
  const prefix = string(prefixPicked) ?? 'shieldon_';

  if (connection !== null && !hasMethods(connection, 'run', 'all', 'transaction')) {
    throw new InvalidConfigError(
      'database.connection must be a SqlConnection: driver, run(), all() and transaction().',
      'database.connection',
    );
  }

  const connected = connection as SqlConnection | null;

  if (connected !== null && !CONNECTED.includes(connected.driver)) {
    throw new InvalidConfigError(
      `database.connection's driver must be sqlite, mysql or pgsql, ${shown(connected.driver)}.`,
      'database.connection',
    );
  }

  const configPath = fromConfig(given['path'], 'database.path');
  let driver = choice(DatabaseDriver, fromConfig(given['driver'], 'database.driver'));
  let pathPicked: Picked | null = configPath;
  let note = '';

  driver ??= connected === null ? null : (connected.driver as DatabaseDriver);

  if (driver === null && configPath !== null) {
    driver = DatabaseDriver.Sqlite;
  }

  if (driver === null) {
    // The config says nothing of where: the environment says it all.
    const envDriver = sources.fromEnv('database.driver');

    pathPicked = sources.fromEnv('database.path');
    driver = choice(DatabaseDriver, envDriver) ?? (pathPicked === null ? null : DatabaseDriver.Sqlite);
    note = envDriver === null ? '' : ' (SHIELDON_DB_DRIVER)';
  } else if (driver === DatabaseDriver.Sqlite && connected === null && configPath === null) {
    // The config says sqlite, the environment where the file is.
    pathPicked = sources.fromEnv('database.path');
  }

  const path = string(pathPicked);

  if (driver === null) {
    throw new InvalidConfigError(
      'database.driver is required: memory, sqlite, mysql or pgsql (or SHIELDON_DB_DRIVER).',
      'database.driver',
    );
  }

  if (!PREFIX.test(prefix)) {
    throw new InvalidConfigError(
      `${prefixPicked?.label ?? 'database.prefix'} must be empty or up to 32 letters, digits and underscores not starting with a digit, ${shown(prefix)}.`,
      'database.prefix',
    );
  }

  const pathLabel = pathPicked?.label ?? 'database.path';

  if (driver === DatabaseDriver.Memory) {
    if (path !== null || connected !== null) {
      const [label, key] =
        path === null ? ['database.connection', 'database.connection'] : [pathLabel, 'database.path'];

      throw new InvalidConfigError(
        `${label} has no use with driver memory${note}: everything is kept in this process.`,
        key,
      );
    }
  } else if (driver === DatabaseDriver.Sqlite) {
    if ((path === null) === (connected === null)) {
      throw new InvalidConfigError(
        path === null
          ? 'database.path is required for driver sqlite (or SHIELDON_DB_PATH), or a database.connection of the app.'
          : 'Give database.path or database.connection for driver sqlite, not both.',
        'database.path',
      );
    }
  } else {
    if (connected === null) {
      throw new InvalidConfigError(
        `database.connection is required for driver ${driver}${note}: the app's SqlConnection (the README's "Choosing the storage").`,
        'database.connection',
      );
    }

    if (path !== null) {
      throw new InvalidConfigError(`database.path goes with driver sqlite, not ${driver}.`, 'database.path');
    }
  }

  if (connected !== null && connected.driver !== driver) {
    throw new InvalidConfigError(
      `database.connection is a ${connected.driver} connection, but database.driver is ${driver}.`,
      'database.connection',
    );
  }

  return { driver, path, connection: connected, prefix };
}

function store(given: Section, key: string, sources: Sources, memoryDatabase: boolean): ResolvedStore {
  const fallback = memoryDatabase ? StoreDriver.Memory : StoreDriver.Database;
  let picked = sources.pick(given['driver'], `${key}.driver`);
  let driver = choice(StoreDriver, picked);

  if (driver === StoreDriver.Database && memoryDatabase) {
    if (picked?.fromEnv !== false) {
      // A variable that cannot apply to a memory database is left out, as one the config overrides.
      picked = null;
      driver = null;
    } else {
      throw new InvalidConfigError(
        `${key}.driver database needs a SQL database, but database.driver is memory: use memory or cache.`,
        `${key}.driver`,
      );
    }
  }

  const cache = given['cache'] ?? null;

  if (cache !== null && !hasMethods(cache, 'get', 'set', 'delete')) {
    throw new InvalidConfigError(`${key}.cache must be a Cache: get(), set() and delete().`, `${key}.cache`);
  }

  if (driver === StoreDriver.Cache && cache === null) {
    const note = picked?.fromEnv === true ? ` (${picked.label.slice(0, picked.label.indexOf(' '))})` : '';

    throw new InvalidConfigError(
      `${key}.cache is required for driver cache${note}: the app's Cache (a Redis adapter, a FileCache).`,
      `${key}.cache`,
    );
  }

  driver ??= fallback;

  if (driver !== StoreDriver.Cache && cache !== null) {
    throw new InvalidConfigError(`${key}.cache goes with driver cache, not ${driver}.`, `${key}.cache`);
  }

  return { driver, cache: cache as Cache | null };
}

function panel(given: Section | null, sources: Sources): ResolvedPanelConfig | null {
  // An empty secret key, as `process.env[...] ?? ''` gives, counts as left out.
  const secretPicked = sources.pick(given?.['secretKey'] === '' ? undefined : given?.['secretKey'], 'panel.secretKey');
  const secretKey = string(secretPicked);

  // Where the sessions are kept is also the command line's (`shieldon admin password` ends them), panel or not.
  if (secretKey === null && Object.keys(given ?? {}).every((name) => name === 'sessions')) {
    return null;
  }

  const options = given ?? {};

  if (secretKey === null) {
    throw new InvalidConfigError(
      'panel.secretKey is required: at least 32 random characters (or SHIELDON_PANEL_SECRET_KEY).',
      'panel.secretKey',
    );
  }

  if (secretKey.length < 32) {
    throw new InvalidConfigError(
      `${secretPicked?.label ?? 'panel.secretKey'} must be at least 32 characters.`,
      'panel.secretKey',
    );
  }

  const resolved: Record<string, unknown> = { secretKey };
  const path = string(sources.pick(options['path'], 'panel.path'));
  const minutes = integer(sources.pick(options['sessionMinutes'], 'panel.sessionMinutes'));

  if (path !== null) {
    resolved['path'] = path;
  }

  if (minutes !== null) {
    if (minutes < 1) {
      throw new InvalidConfigError('panel.sessionMinutes must be at least 1.', 'panel.sessionMinutes');
    }

    resolved['sessionMinutes'] = minutes;
  }

  const secure = optionalBoolean(options['secureCookie'], 'panel.secureCookie');

  if (secure !== undefined) {
    resolved['secureCookie'] = secure;
  }

  for (const name of ['cookieName', 'appName', 'locale']) {
    const value = string(sources.pick(options[name], `panel.${name}`));

    if (value !== null) {
      resolved[name] = value;
    }
  }

  for (const name of ['hasher', 'nonce', 'logos', 'audit']) {
    if (options[name] !== undefined) {
      resolved[name] = options[name];
    }
  }

  return resolved as unknown as ResolvedPanelConfig;
}

/**
 * Check a configuration and make every choice it leaves open. A key set
 * in `config` wins over its environment variable (SHIELDON_ENV), and the
 * variable over the default: the config is what the code says, the
 * environment what the deploy says where the code says nothing. The
 * database's place is one choice: when the config says anything of it (a
 * driver, a path, a connection), SHIELDON_DB_DRIVER is not read, and
 * SHIELDON_DB_PATH only gives the file of a `sqlite` driver the config
 * names without one. A variable that cannot apply (a `database` store
 * over a memory database) is left out the same way. A refusal names the
 * variable when one is at fault, and never shows a value that may hold a
 * secret.
 *
 * @throws {InvalidConfigError} naming the key at fault.
 * @internal Not exported from the package root: Shieldon.create() runs it.
 */
export function resolveShieldonConfig(config: ShieldonConfig, env: ShieldonEnv = process.env): ResolvedShieldonConfig {
  const given = section(config, '');
  const sources = new Sources(env);
  const db = database(given, sources);
  const memory = db.driver === DatabaseDriver.Memory;
  const panelSection = given['panel'] === undefined ? null : section(given['panel'], 'panel');
  const clock = given['clock'] ?? null;

  if (clock !== null && !hasMethods(clock, 'now')) {
    throw new InvalidConfigError('clock must be a Clock: now().', 'clock');
  }

  return {
    database: db,
    counters: store(section(given['counters'], 'counters'), 'counters', sources, memory),
    sessions: store(section(panelSection?.['sessions'], 'panel.sessions'), 'panel.sessions', sources, memory),
    panel: panel(panelSection, sources),
    clock: clock as Clock | null,
    pipeline: pipeline(given),
    trustedProxies: trustedProxies(section(given['trustedProxies'], 'trustedProxies'), sources),
  };
}

/** The trusted proxies: the preset named (from the config or SHIELDON_TRUSTED_PROXY_PRESET), the proxies a list of addresses and ranges. */
function trustedProxies(given: Section, sources: Sources): ResolvedTrustedProxies {
  // An empty preset, as an empty variable gives, counts as none.
  const picked = sources.pick(
    given['preset'] === null || given['preset'] === '' ? undefined : given['preset'],
    'trustedProxies.preset',
  );
  let preset: TrustedEdge | null = null;

  if (picked !== null) {
    const name = String(string(picked));

    try {
      preset = trustedEdgeFromName(name);
    } catch {
      throw new InvalidConfigError(
        `${picked.label} must be cloudflare, aws, google (or gcp) or azure, ${shown(name)}.`,
        'trustedProxies.preset',
      );
    }
  }

  const proxies: unknown = given['proxies'] ?? [];

  if (!Array.isArray(proxies)) {
    throw new InvalidConfigError(
      'trustedProxies.proxies must be a list of addresses and CIDR ranges.',
      'trustedProxies.proxies',
    );
  }

  for (const proxy of proxies as unknown[]) {
    try {
      IpRange.parse(proxy as string);
    } catch {
      throw new InvalidConfigError(
        `Every entry of trustedProxies.proxies must be an IP address or CIDR range, ${shown(proxy)}.`,
        'trustedProxies.proxies',
      );
    }
  }

  const directory = given['rangesDirectory'] ?? null;

  if (directory !== null && (typeof directory !== 'string' || directory === '')) {
    throw new InvalidConfigError(
      'trustedProxies.rangesDirectory must be a directory path.',
      'trustedProxies.rangesDirectory',
    );
  }

  return { preset, proxies: [...(proxies as string[])], rangesDirectory: directory };
}

/** The config's pipeline: its stages checked as StageRegistry.from() reads them, and the objects the stages are built with. */
function pipeline(given: Section): ResolvedPipelineConfig {
  const stages = given['stages'] ?? StageRegistry.DEFAULT;
  const settings = given['settings'] ?? {};
  const components = given['components'] ?? null;
  const traps = given['traps'] ?? null;
  const routes = given['routes'] ?? null;
  const resolver = given['resolver'] ?? null;

  try {
    StageRegistry.from(stages as StageMap);
  } catch (error) {
    if (error instanceof InvalidArgumentError) {
      throw new InvalidConfigError(error.message, 'stages');
    }

    throw error;
  }

  if (!isRecord(settings)) {
    throw new InvalidConfigError('settings must be an object: the static settings, nested by section.', 'settings');
  }

  if (components !== null && !hasMethods(components, 'all', 'only', 'survey', 'version')) {
    throw new InvalidConfigError('components must be a ComponentRepository.', 'components');
  }

  if (traps !== null && !(traps instanceof TrapFile) && !(traps instanceof TrapSet)) {
    throw new InvalidConfigError('traps must be a TrapFile or a TrapSet.', 'traps');
  }

  if (routes !== null && !hasMethods(routes, 'answering')) {
    throw new InvalidConfigError('routes must be AppRoutes: answering().', 'routes');
  }

  if (resolver !== null && !hasMethods(resolver, 'hostname', 'addresses')) {
    throw new InvalidConfigError('resolver must be a HostnameResolver: hostname() and addresses().', 'resolver');
  }

  return {
    stages: stages as StageMap,
    settings,
    components: components as ComponentRepository | null,
    traps,
    routes: routes as AppRoutes | null,
    resolver: resolver as HostnameResolver | null,
  };
}

/**
 * Read a configuration from a JSON file: the keys of ShieldonConfig in
 * camelCase, without the objects only code can give (a connection, a
 * cache). Checked by Shieldon.create(), with the environment.
 *
 * @throws {InvalidConfigError} when the file is not a JSON object.
 */
export async function readShieldonConfigFile(file: string): Promise<ShieldonConfig> {
  let text: string;
  let value: unknown;

  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new InvalidConfigError(`${file} is not a readable file: ${(error as Error).message}`, '');
  }

  try {
    value = JSON.parse(text);
  } catch (error) {
    // V8's message quotes the text around the fault, which may be a secret key: only where it is.
    const at = /\(line \d+ column \d+\)/.exec((error as Error).message);

    throw new InvalidConfigError(`${file} is not valid JSON${at === null ? '' : ` ${at[0]}`}.`, '');
  }

  if (!isRecord(value)) {
    throw new InvalidConfigError(`${file} must hold a JSON object.`, '');
  }

  return value;
}

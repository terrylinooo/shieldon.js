import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { InvalidConfigError } from '../config/invalid-config.js';
import { InvalidArgumentError } from '../errors.js';
import { Shieldon } from '../config/shieldon.js';
import { readShieldonConfigFile, type ShieldonConfig, type ShieldonEnv } from '../config/shieldon-config.js';
import type { AccountStore } from '../panel/account-store.js';
import type { SessionStore } from '../panel/session-store.js';
import type { PanelAuditTrail } from '../panel/panel-audit.js';
import { PasswordHasher } from '../panel/password-hasher.js';
import type { Database } from '../storage/sql/database.js';

/** Where a command's configuration comes from: its options, and what the app gave. */
export interface SourceArgs {
  sqlite: string | undefined;
  prefix: string | undefined;
  config: string | undefined;
}

/** The configuration an app's own script gives the command (shieldonCli()). */
export type GivenConfig = ShieldonConfig | (() => ShieldonConfig | Promise<ShieldonConfig>);

/** What the panel's options of a config module give the admin command. */
export interface PanelStores {
  accounts: AccountStore;
  sessions: SessionStore | null;
  hasher: PasswordHasher;
  /** Where the command's account changes are recorded: the audit log of the configuration, or the module's `audit`. */
  audit: PanelAuditTrail | null;
}

/** A configuration the command opened, or the stores of a module of the panel's options. */
export type Source =
  | { kind: 'shieldon'; shieldon: Shieldon; database: Database; hasher: PasswordHasher | null }
  | { kind: 'stores'; stores: PanelStores };

const CONFIG_KEYS = ['database', 'counters', 'panel', 'clock'];

const PREFIX_WITH_STORES =
  "--prefix does not go with a --config module of the panel's options: it gives its stores with their own prefix.";

/** The panel's options a config module exports, or a Shieldon configuration. */
async function fromModule(file: string, prefix: string | undefined): Promise<Source | ShieldonConfig> {
  const module = (await import(pathToFileURL(resolve(file)).href)) as { default?: unknown };
  const exported = typeof module.default === 'function' ? await (module.default as () => unknown)() : module.default;
  const options = (exported ?? {}) as Partial<Record<string, unknown>>;

  if (Object.keys(options).some((key) => CONFIG_KEYS.includes(key)) && options['accounts'] === undefined) {
    return options;
  }

  if (prefix !== undefined) {
    throw new InvalidArgumentError(PREFIX_WITH_STORES);
  }

  const accounts = options['accounts'] as Partial<AccountStore> | undefined;

  if (typeof accounts?.findByUsername !== 'function' || typeof accounts.insert !== 'function') {
    throw new InvalidConfigError(
      `${file} must export by default the panel's options, with an AccountStore as "accounts", or a configuration ({ database, counters, panel }).`,
      '',
    );
  }

  return {
    kind: 'stores',
    stores: {
      accounts: accounts as AccountStore,
      sessions: (options['sessions'] as SessionStore | undefined) ?? null,
      hasher: options['hasher'] instanceof PasswordHasher ? options['hasher'] : new PasswordHasher(),
      audit:
        typeof (options['audit'] as Partial<PanelAuditTrail> | undefined)?.record === 'function'
          ? (options['audit'] as PanelAuditTrail)
          : null,
    },
  };
}

/** The variables a command reads: where the database and the sessions are, nothing of the panel's or the counters'. */
const COMMAND_ENV: readonly string[] = [
  'SHIELDON_DB_DRIVER',
  'SHIELDON_DB_PATH',
  'SHIELDON_DB_PREFIX',
  'SHIELDON_PANEL_SESSIONS_DRIVER',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The part of a configuration a command uses: the database, the clock and
 * where the sessions are (`admin password` ends them), with their
 * variables. The panel's secret key, its other options and the counters
 * are the server's: a command never fails on them. Sessions on a cache the
 * command is not given are left out; the server still ends them, since
 * each session keeps a fingerprint of the password it signed in with.
 */
function forCommand(config: ShieldonConfig, env: ShieldonEnv): [ShieldonConfig, ShieldonEnv, PasswordHasher | null] {
  if (!isRecord(config)) {
    return [config, env, null];
  }

  const panel = config['panel'];
  const sessions = isRecord(panel) ? panel['sessions'] : undefined;
  const reachable = isRecord(sessions) && (sessions['driver'] !== 'cache' || sessions['cache'] !== undefined);
  const hasher = isRecord(panel) && panel['hasher'] instanceof PasswordHasher ? panel['hasher'] : null;
  const kept = Object.fromEntries(Object.entries(config).filter(([key]) => key !== 'counters' && key !== 'panel'));
  const variables = Object.fromEntries(
    Object.entries(env).filter(
      ([name, value]) =>
        COMMAND_ENV.includes(name) &&
        (name !== 'SHIELDON_PANEL_SESSIONS_DRIVER' || (sessions === undefined && value !== 'cache')),
    ),
  );

  return [reachable ? { ...kept, panel: { sessions } } : kept, variables, hasher];
}

/**
 * The configuration a command runs on: the app's (shieldonCli()), or
 * `--sqlite <file>`, or `--config <file.json | module>`, or the
 * SHIELDON_DB_* variables alone; with the environment in every case but a
 * module of the panel's options. `--prefix` sets `database.prefix`, but
 * not over the app's configuration. Only the database and the sessions
 * are read (forCommand()).
 *
 * @throws {InvalidArgumentError} when the options say nothing, or too much.
 * @throws {InvalidConfigError} when the configuration is refused.
 * @internal Not exported from the package root.
 */
export async function openSource(args: SourceArgs, given: GivenConfig | undefined, env: ShieldonEnv): Promise<Source> {
  if (given !== undefined && (args.sqlite !== undefined || args.config !== undefined || args.prefix !== undefined)) {
    throw new InvalidArgumentError(
      'The app gives this command its configuration: leave out --sqlite, --config and --prefix.',
    );
  }

  if (args.sqlite !== undefined && args.config !== undefined) {
    throw new InvalidArgumentError(
      'Say where the accounts are: --sqlite <file> or --config <module> (or <file.json>), one of them.',
    );
  }

  let config: ShieldonConfig;

  if (given !== undefined) {
    config = typeof given === 'function' ? await given() : given;
  } else if (args.sqlite !== undefined) {
    config = { database: { driver: 'sqlite', path: args.sqlite } };
  } else if (args.config?.toLowerCase().endsWith('.json') === true) {
    config = await readShieldonConfigFile(args.config);
  } else if (args.config !== undefined) {
    const loaded = await fromModule(args.config, args.prefix);

    if ('kind' in loaded) {
      return loaded;
    }

    config = loaded;
  } else if ((env['SHIELDON_DB_DRIVER'] ?? '') !== '' || (env['SHIELDON_DB_PATH'] ?? '') !== '') {
    config = {};
  } else {
    throw new InvalidArgumentError(
      'Say where the accounts are: --sqlite <file> or --config <module> (or <file.json>), one of them, or SHIELDON_DB_DRIVER.',
    );
  }

  if (args.prefix !== undefined) {
    config = { ...config, database: { ...config.database, prefix: args.prefix } };
  }

  const [used, variables, hasher] = forCommand(config, env);
  const shieldon = await Shieldon.create(used, variables);

  const { database } = shieldon;

  if (database === null) {
    throw new InvalidConfigError(
      "database.driver memory keeps everything in this process only: the command cannot reach a server's stores. Use sqlite, mysql or pgsql.",
      'database.driver',
    );
  }

  return { kind: 'shieldon', shieldon, database, hasher };
}

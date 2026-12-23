/*
 * The command line on a configuration: `shieldon migrate`, and `shieldon
 * admin` with --config <file.json>, a module that exports a
 * configuration, the SHIELDON_* variables alone, or the app's own
 * configuration through shieldonCli().
 */
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../src/cli/main.js';
import type { CliIo } from '../../src/cli/prompt.js';
import { shieldonCli } from '../../src/cli/shieldon-cli.js';
import { Shieldon } from '../../src/config/shieldon.js';
import { VERSION } from '../../src/firewall.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { MapCache } from '../../src/storage/map-cache.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';
import type { SqlConnection } from '../../src/storage/sql/sql-connection.js';
import { PanelSqlSchema } from '../../src/panel/panel-sql-schema.js';
import { SqlSchema } from '../../src/storage/sql/sql-schema.js';
import { TestDatabases } from '../fakes/test-databases.js';

function streams(input = ''): CliIo & { out: () => string; err: () => string } {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const out: Buffer[] = [];
  const err: Buffer[] = [];

  stdout.on('data', (chunk: Buffer) => out.push(chunk));
  stderr.on('data', (chunk: Buffer) => err.push(chunk));
  stdin.end(input);

  return {
    stdin,
    stdout,
    stderr,
    out: () => Buffer.concat(out).toString('utf8'),
    err: () => Buffer.concat(err).toString('utf8'),
  };
}

const TABLES =
  'rules, logs, settings, counters, pool_members, edge_syncs, edge_entries, components, panel_users, panel_sessions, panel_files, panel_audit';

/** The tables migrate lists, under a prefix. */
function tables(prefix: string): string {
  return TABLES.split(', ')
    .map((table) => prefix + table)
    .join(', ');
}

let dir: string;
let database: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shieldon-cli-config-'));
  database = join(dir, 'shieldon.sqlite');
  vi.spyOn(PasswordHasher.prototype, 'hash').mockImplementation((password: string) =>
    PasswordHasher.format(password, randomBytes(16), 1),
  );
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function json(config: unknown): string {
  const file = join(dir, `config-${randomBytes(4).toString('hex')}.json`);
  writeFileSync(file, JSON.stringify(config));

  return file;
}

/** The names of the SQLite file's tables. */
async function tablesIn(file: string): Promise<string[]> {
  const connection = await NodeSqliteConnection.open(file);
  const rows = await connection.all(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  await connection.close();

  return rows.map((row) => String(row['name']));
}

describe('shieldon migrate', () => {
  it('creates every table of a SQLite file, and again without harm', async () => {
    for (let run = 0; run < 2; run++) {
      const io = streams();

      expect(await main(['migrate', '--sqlite', database], io, { env: {} })).toBe(0);
      expect(io.out()).toBe(`The tables are ready (sqlite): ${tables('shieldon_')}.\n`);
    }

    expect(await tablesIn(database)).toHaveLength(12);
  });

  it('reads a JSON configuration, --prefix over its prefix, and the variables alone', async () => {
    const file = json({ database: { driver: 'sqlite', path: database, prefix: 'json_' } });
    const io = streams();

    expect(await main(['migrate', '--config', file], io, { env: {} })).toBe(0);
    expect(io.out()).toContain(tables('json_'));

    const prefixed = streams();
    expect(await main(['migrate', '--config', file, '--prefix', 'flag_'], prefixed, { env: {} })).toBe(0);
    expect(prefixed.out()).toContain(tables('flag_'));

    const env = streams();
    expect(
      await main(['migrate'], env, {
        env: { SHIELDON_DB_DRIVER: 'sqlite', SHIELDON_DB_PATH: database, SHIELDON_DB_PREFIX: 'env_' },
      }),
    ).toBe(0);
    expect(env.out()).toContain(tables('env_'));

    const path = streams();
    expect(await main(['migrate'], path, { env: { SHIELDON_DB_PATH: database } })).toBe(0);
    expect(path.out()).toContain(tables('shieldon_'));

    expect((await tablesIn(database)).filter((name) => name.endsWith('_rules')).sort()).toEqual([
      'env_rules',
      'flag_rules',
      'json_rules',
      'shieldon_rules',
    ]);
  });

  it('reads a module that exports a configuration', async () => {
    const file = join(dir, 'shieldon.config.mjs');
    writeFileSync(
      file,
      `export default async () => ({ database: { path: ${JSON.stringify(database)}, prefix: 'mod_' } });\n`,
    );
    const io = streams();

    expect(await main(['migrate', '--config', file], io, { env: {} })).toBe(0);
    expect(io.out()).toContain(tables('mod_'));
  });

  it('says what is wrong: no database, driver memory, a module of stores, a bad key or file', async () => {
    const stores = join(dir, 'stores.mjs');
    writeFileSync(stores, 'export default { accounts: { findByUsername() {}, insert() {} } };\n');

    for (const [args, env, message] of [
      [['migrate'], {}, 'Say where the accounts are: --sqlite <file> or --config <module>'],
      [['migrate'], { SHIELDON_DB_DRIVER: 'memory' }, 'database.driver memory keeps everything in this process only'],
      [['migrate', '--config', stores], {}, "A module of the panel's options gives stores, not a database"],
      [
        ['migrate', '--config', json({ database: { driver: 'mysql' } })],
        {},
        'database.connection is required for driver mysql',
      ],
      [['migrate', '--config', json({ databse: {} })], {}, 'Unknown config key "databse".'],
      [['migrate', '--config', join(dir, 'missing.json')], {}, 'is not a readable file'],
      [['migrate', '--sqlite', join(dir, 'no/such/dir.db')], {}, ''],
      [['migrate', '--sqlite', 'a.db', '--config', 'b.json'], {}, 'one of them'],
    ] as const) {
      const io = streams();

      expect(await main(args, io, { env }), args.join(' ')).toBe(1);
      expect(io.err(), args.join(' ')).toContain(message);
      expect(io.err()).not.toBe('');
    }
  });

  it('shows its help, and refuses an argument', async () => {
    const help = streams();
    expect(await main(['migrate', '--help'], help)).toBe(0);
    expect(help.out()).toContain('Usage: shieldon migrate [options]');

    const extra = streams();
    expect(await main(['migrate', 'now', 'please'], extra)).toBe(1);
    expect(extra.err()).toContain('Unexpected argument "now please"');
  });
});

describe('shieldon admin, on a configuration', () => {
  it('creates and lists accounts with a JSON configuration, then with the variables alone', async () => {
    const file = json({ database: { driver: 'sqlite', path: database } });

    expect(
      await main(['admin', 'create', 'ada', '--password-stdin', '--config', file], streams('a long passphrase\n'), {
        env: {},
      }),
    ).toBe(0);

    const list = streams();
    expect(
      await main(['admin', 'list'], list, { env: { SHIELDON_DB_DRIVER: 'sqlite', SHIELDON_DB_PATH: database } }),
    ).toBe(0);
    expect(list.out()).toContain('ada');
    expect(await tablesIn(database)).toEqual([
      'shieldon_panel_audit',
      'shieldon_panel_files',
      'shieldon_panel_sessions',
      'shieldon_panel_users',
    ]);
  });

  it("uses the configuration's hasher, and ends the sessions where it keeps them", async () => {
    vi.restoreAllMocks();
    const cache = new MapCache();
    const hasher = new PasswordHasher({ iterations: 3 });
    const config = {
      database: { driver: 'sqlite' as const, path: database },
      panel: {
        secretKey: 'a-secret-key-that-is-long-enough-0123456',
        hasher,
        sessions: { driver: 'cache' as const, cache },
      },
    };

    expect(
      await shieldonCli(['admin', 'create', 'ada', '--password-stdin'], {
        config,
        io: streams('a long passphrase\n'),
        env: {},
      }),
    ).toBe(0);

    const shieldon = await Shieldon.create(config, {});
    const ada = await shieldon.stores.accounts.findByUsername('ada');
    expect(await shieldon.stores.accounts.password(ada?.id ?? 0)).toMatch(/^\$pbkdf2-sha256\$i=3\$/);
    await shieldon.stores.sessions.write(
      { key: 'k', accountId: ada?.id ?? 0, data: '{}', lastSeenAt: 0 },
      10_000_000_000,
    );

    const io = streams('a newer passphrase\n');
    expect(
      await shieldonCli(['admin', 'password', 'ada', '--password-stdin'], { config: () => config, io, env: {} }),
    ).toBe(0);
    expect(await shieldon.stores.sessions.read('k', 0)).toBeNull();
    await shieldon.close();
  });

  it("runs on the app's own connection given to shieldonCli(), and leaves it open", async () => {
    const connection = await NodeSqliteConnection.open();
    const config = { database: { connection } };

    expect(await shieldonCli(['migrate'], { config, io: streams(), env: {} })).toBe(0);
    expect(
      await shieldonCli(['admin', 'create', 'ada', '--password-stdin'], {
        config,
        io: streams('a long passphrase\n'),
        env: {},
      }),
    ).toBe(0);
    expect(await connection.all('SELECT username FROM shieldon_panel_users')).toEqual([{ username: 'ada' }]);

    const both = streams();
    expect(await shieldonCli(['admin', 'list', '--sqlite', database], { config, io: both, env: {} })).toBe(1);
    expect(both.err()).toBe(
      'The app gives this command its configuration: leave out --sqlite, --config and --prefix.\n',
    );

    const prefixed = streams();
    expect(await shieldonCli(['migrate', '--prefix', 'x_'], { config, io: prefixed, env: {} })).toBe(1);
    expect(prefixed.err()).toContain('leave out --sqlite, --config and --prefix');
    await connection.close();
  });

  it("reads only the database and the sessions: the server's secret key and counters never stop it", async () => {
    // A shared shieldon.json with a panel whose secret key lives in the server's environment only.
    const file = json({ database: { driver: 'sqlite', path: database }, panel: { path: '/admin' }, counters: {} });

    for (const env of [
      {},
      { SHIELDON_PANEL_SECRET_KEY: 'short' },
      { SHIELDON_COUNTERS_DRIVER: 'cache', SHIELDON_PANEL_SESSIONS_DRIVER: 'cache' },
      { SHIELDON_PANEL_SESSION_MINUTES: 'ten', SHIELDON_PANEL_PATH: '/x' },
    ]) {
      const migrate = streams();
      expect(await main(['migrate', '--config', file], migrate, { env }), JSON.stringify(env)).toBe(0);
      expect(migrate.err()).toBe('');

      const list = streams();
      expect(await main(['admin', 'list', '--config', file], list, { env }), JSON.stringify(env)).toBe(0);
    }

    // The Redis deploy's variables beside --sqlite.
    const sqlite = streams();
    expect(
      await main(['migrate', '--sqlite', database], sqlite, {
        env: { SHIELDON_COUNTERS_DRIVER: 'cache', SHIELDON_PANEL_SESSIONS_DRIVER: 'cache' },
      }),
    ).toBe(0);

    // Sessions on a cache the JSON file names but cannot hold are left out, not refused.
    const cached = json({ database: { driver: 'sqlite', path: database }, panel: { sessions: { driver: 'cache' } } });
    expect(await main(['admin', 'list', '--config', cached], streams(), { env: {} })).toBe(0);

    // The database's own mistakes are still refused.
    const memory = streams();
    expect(
      await main(['migrate', '--config', json({ database: { driver: 'memory', path: 'x' } })], memory, { env: {} }),
    ).toBe(1);
    expect(memory.err()).toContain('database.path has no use with driver memory');

    // A configuration that is not an object is refused as the server would refuse it.
    const list = streams();
    expect(await shieldonCli(['migrate'], { config: [] as never, io: list, env: {} })).toBe(1);
    expect(list.err()).toBe('The config must be an object.\n');
  });

  it('never prints a secret key from a JSON file that does not parse', async () => {
    const file = join(dir, 'broken.json');
    writeFileSync(file, '{"panel":{"secretKey":Zk3pQ9vT7mW2xR8yL4nB6cD1fH5jK0sA}}');
    const io = streams();

    expect(await main(['migrate', '--config', file], io, { env: {} })).toBe(1);
    expect(io.err()).toBe(`${file} is not valid JSON.\n`);
    expect(io.err()).not.toContain('Zk3');
  });

  for (const dialect of ['mysql', 'pgsql'].filter((name) => TestDatabases.available(name))) {
    it(`migrates and manages accounts on a real ${dialect} server, through the app's script`, async () => {
      const connection = await TestDatabases.connection(dialect);

      if (connection === null) {
        throw new Error(TestDatabases.skipReason(dialect));
      }

      const prefix = TestDatabases.prefix();
      const config = { database: { driver: dialect as 'mysql', connection, prefix } };

      try {
        const migrate = streams();
        expect(await shieldonCli(['migrate'], { config, io: migrate, env: {} })).toBe(0);
        expect(migrate.out()).toBe(`The tables are ready (${dialect}): ${tables(prefix)}.\n`);
        expect(
          await shieldonCli(['admin', 'create', 'ada', '--password-stdin'], {
            config,
            io: streams('a long passphrase\n'),
            env: {},
          }),
        ).toBe(0);

        const list = streams();
        expect(await shieldonCli(['admin', 'list'], { config, io: list, env: {} })).toBe(0);
        expect(list.out()).toMatch(/\nada .*Owner +off +never\n$/);
      } finally {
        const shieldon = await Shieldon.create(config, {});
        const db = shieldon.database;

        if (db !== null) {
          await new SqlSchema(db).drop();
          await new PanelSqlSchema(db).drop();
        }

        await connection.close?.();
      }
    });
  }

  it('refuses driver memory, and says so when the tables cannot be created', async () => {
    const memory = streams();
    expect(await main(['admin', 'list'], memory, { env: { SHIELDON_DB_DRIVER: 'memory' } })).toBe(1);
    expect(memory.err()).toContain("the command cannot reach a server's stores");

    const failing: SqlConnection = {
      driver: 'mysql',
      run: () => Promise.reject(new Error('Access denied for user')),
      all: () => Promise.resolve([]),
      transaction: (callback) => callback(failing),
    };
    const down = streams();
    expect(
      await shieldonCli(['admin', 'list'], { config: { database: { connection: failing } }, io: down, env: {} }),
    ).toBe(1);
    expect(down.err()).toBe('Access denied for user\n');
  });

  it("runs on the process's streams by default", async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    expect(await shieldonCli(['--version'])).toBe(0);
    expect(write).toHaveBeenCalledWith(`shieldon ${VERSION}\n`);
  });
});

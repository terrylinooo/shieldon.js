import { afterEach, describe, expect, it } from 'vitest';
import { Dialect, dialectQuote, dialectUpsert } from '../../../src/enums/dialect.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { enumCases } from '../../../src/support/enum.js';
import { Database } from '../../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../../src/storage/sql/node-sqlite-connection.js';
import type { SqlConnection } from '../../../src/storage/sql/sql-connection.js';
import { SqlSchema } from '../../../src/storage/sql/sql-schema.js';
import { RecordingConnection } from '../../fakes/recording-connection.js';

const open: NodeSqliteConnection[] = [];

async function sqlite(): Promise<NodeSqliteConnection> {
  const connection = await NodeSqliteConnection.open();
  open.push(connection);

  return connection;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((connection) => connection.close()));
});

describe('Database', () => {
  it.each(['', 'shieldon_', 'App_2', '_x'])('accepts an empty or identifier prefix (%j)', async (prefix) => {
    expect(new Database(await sqlite(), prefix).table('rules')).toBe(`"${prefix}rules"`);
  });

  it.each(['1x', 'shieldon_\n', 'a-b', 'a b', 'x"; DROP TABLE users; --', 'p'.repeat(33)])(
    'rejects a prefix that is not an identifier (%j)',
    async (prefix) => {
      const connection = await sqlite();

      expect(() => new Database(connection, prefix)).toThrow(InvalidArgumentError);
    },
  );

  it('rejects an unsupported driver', () => {
    expect(() => new Database(new RecordingConnection('sqlsrv'))).toThrow(
      new InvalidArgumentError('The "sqlsrv" SQL driver is not supported; use mysql, pgsql or sqlite.'),
    );
    const numbered = Object.assign(new RecordingConnection('x'), { driver: 1 }) as unknown as SqlConnection;

    expect(() => new Database(numbered)).toThrow('The "?" SQL driver is not supported');
  });

  it('rejects a table that is not one of its own', async () => {
    const db = new Database(await sqlite());

    expect(() => db.table('users')).toThrow(new InvalidArgumentError('"users" is not a Shieldon table.'));
  });

  it('requires a connection with run(), all() and transaction()', () => {
    const connection = new RecordingConnection('sqlite');

    for (const missing of ['run', 'all', 'transaction']) {
      const partial: SqlConnection = {
        driver: 'sqlite',
        run: (sql, params) => connection.run(sql, params),
        all: (sql, params) => connection.all(sql, params),
        transaction: (callback) => connection.transaction(callback),
      };
      Reflect.deleteProperty(partial, missing);

      expect(() => new Database(partial)).toThrow(
        new InvalidArgumentError('The SQL connection must have run(), all() and transaction() methods.'),
      );
    }
  });

  it('quotes identifiers per dialect', () => {
    expect(dialectQuote(Dialect.MySql, 't')).toBe('`t`');
    expect(dialectQuote(Dialect.PostgreSql, 't')).toBe('"t"');
    expect(dialectQuote(Dialect.Sqlite, 't')).toBe('"t"');
  });

  it('builds an upsert per dialect', () => {
    expect(dialectUpsert(Dialect.MySql, '`t`', ['a', 'b'], ['a'], ['b'])).toBe(
      'INSERT INTO `t` (a, b) VALUES (?, ?) ON DUPLICATE KEY UPDATE b = VALUES(b)',
    );
    expect(dialectUpsert(Dialect.PostgreSql, '"t"', ['a', 'b'], ['a'], ['b'])).toBe(
      'INSERT INTO "t" (a, b) VALUES (?, ?) ON CONFLICT (a) DO UPDATE SET b = excluded.b',
    );
  });

  it('runs a callback in a transaction and rolls it back on failure', async () => {
    const db = new Database(await sqlite());
    await new SqlSchema(db).create();

    await expect(
      db.atomically(async (tx) => {
        await tx.run(`INSERT INTO ${tx.table('settings')} (name, value) VALUES ('a', '1')`);

        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await db.value(`SELECT COUNT(*) FROM ${db.table('settings')}`)).toBe(0);
    expect(await db.atomically(() => Promise.resolve('done'))).toBe('done');
    expect(db.inTransaction).toBe(false);
  });

  it('joins a transaction the caller already opened', async () => {
    const db = new Database(await sqlite());
    await new SqlSchema(db).create();

    await expect(
      db.atomically(async (outer) => {
        await outer.atomically(async (inner) => {
          expect(inner).toBe(outer);
          await inner.run(`INSERT INTO ${inner.table('settings')} (name, value) VALUES ('a', '1')`);
        });

        expect(outer.inTransaction).toBe(true);

        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');

    expect(await db.value(`SELECT COUNT(*) FROM ${db.table('settings')}`)).toBe(0);
  });

  it('reads the first column of the first row, or null', async () => {
    const db = new Database(await sqlite());

    expect(await db.value('SELECT 7 AS a, 8 AS b')).toBe(7);
    expect(await db.value('SELECT NULL AS a')).toBeNull();
    expect(await db.value('SELECT 1 WHERE 1 = 0')).toBeNull();
    expect(await db.all('SELECT ? AS a, ? AS b', ['x', 2])).toEqual([{ a: 'x', b: 2 }]);
  });

  it.each(enumCases(Dialect))('creates prefixed tables and indexes for every dialect (%s)', (dialect) => {
    // A connection that claims to be another driver; statements() only builds SQL.
    const sql = new SqlSchema(new Database(new RecordingConnection(dialect), 'app_')).statements().join('\n');

    for (const name of [
      'app_rules',
      'app_logs',
      'app_settings',
      'app_counters',
      'app_pool_members',
      'app_pool_members_pool_member_unique',
    ]) {
      expect(sql).toContain(name);
    }

    expect(sql).not.toContain('shieldon_');

    // Hex hashes need one byte per character, not the four utf8mb4 reserves.
    if (dialect === Dialect.MySql) {
      expect(sql).toContain('member CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL');
    } else {
      expect(sql).toContain('member CHAR(64) NOT NULL');
      expect(sql).not.toContain('ascii');
    }
  });

  it('writes the schema of the PHP stores', () => {
    const statements = (dialect: Dialect): string[] =>
      new SqlSchema(new Database(new RecordingConnection(dialect))).statements();

    expect(statements(Dialect.Sqlite)).toHaveLength(8 + 13);
    expect(statements(Dialect.Sqlite)[0]).toBe(
      'CREATE TABLE IF NOT EXISTS "shieldon_rules" (\n    ip VARCHAR(45) NOT NULL PRIMARY KEY,\n    type VARCHAR(16) NOT NULL,\n    reason VARCHAR(32) NOT NULL,\n    created_at INTEGER NOT NULL,\n    expires_at INTEGER NULL,\n    attempts INTEGER NOT NULL DEFAULT 0,\n    last_attempt_at INTEGER NULL\n)',
    );
    expect(statements(Dialect.Sqlite)[1]).toBe(
      'CREATE INDEX IF NOT EXISTS "shieldon_rules_type_created_at_index" ON "shieldon_rules" (type, created_at)',
    );
    expect(statements(Dialect.PostgreSql).join('\n')).toContain(
      'id BIGSERIAL PRIMARY KEY,\n    ip VARCHAR(45) COLLATE "C" NOT NULL',
    );
    expect(statements(Dialect.MySql)).toHaveLength(8);
    // The PHP package's components table; `match` is reserved in MySQL.
    expect(statements(Dialect.MySql)[7]).toContain('`match` VARCHAR(8) NOT NULL');
    expect(statements(Dialect.Sqlite).at(-1)).toContain('"description" VARCHAR(500) NOT NULL DEFAULT \'\'');
    expect(statements(Dialect.MySql)[0]).toContain(
      'KEY `shieldon_rules_expires_at_index` (expires_at)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin',
    );
    expect(statements(Dialect.MySql)[4]).toContain(
      'UNIQUE KEY `shieldon_pool_members_pool_member_unique` (pool, member)',
    );
  });
});

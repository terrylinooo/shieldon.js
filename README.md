# shieldon

**Work in progress.** A TypeScript port of
[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core, the web
application firewall for PHP, to Node.js.

- ESM only, Node.js 22.13 or later, written in strict TypeScript.
- No runtime dependencies: only `node:` builtins.
- I/O (DNS, HTTP, storage, cache) is asynchronous and sits behind small
  interfaces you can replace.

The port follows the PHP code as the source of truth. Progress, conventions
and every intentional difference from PHP are tracked in
[PORTING.md](PORTING.md). Nothing is ready to use yet.

## SQL stores

The SQL stores (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`) use the tables of the PHP PDO
stores, so a PHP and a Node application can share one database. SQLite is
built in:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/app/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` is still experimental: Node 22 and 24 print an
`ExperimentalWarning` the first time it loads (only when you open a
`NodeSqliteConnection`). Its calls are synchronous, so while a statement
waits for another process's lock (60 s at most by default, as PHP's PDO)
the whole event loop waits with it. One process per database file is
fine; for several processes on one file, set a short `timeout`
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) and WAL
(`PRAGMA journal_mode = WAL`), or use MySQL or PostgreSQL.

In `db.atomically(async (tx) => ...)`, send every statement through `tx`
(and stores built on `tx`): stores built on `db` do not join the
transaction. On a pool they run outside it; on `NodeSqliteConnection`
they are rejected, since they would wait for it forever.

`NodeSqliteConnection`'s types describe only the part of `DatabaseSync`
it uses, so the package's declarations need no particular `@types/node`.

MySQL and PostgreSQL need a `SqlConnection`: a few lines over the driver
you already use. Statements come with `?` placeholders, and
`transaction()` must run every statement of its callback on one
connection.

```ts
// mysql2
import mysql from 'mysql2/promise';
import type { SqlConnection, SqlExecutor } from 'shieldon';

const pool = mysql.createPool({ uri: process.env.DATABASE_URL });

const on = (client: mysql.Pool | mysql.PoolConnection): SqlExecutor => ({
  run: async (sql, params = []) => {
    const [result] = await client.execute(sql, [...params]);
    return { changes: (result as mysql.ResultSetHeader).affectedRows };
  },
  all: async (sql, params = []) => (await client.execute(sql, [...params]))[0] as Record<string, unknown>[],
});

const connection: SqlConnection = {
  driver: 'mysql',
  ...on(pool),
  transaction: async (callback) => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await callback(on(conn));
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
};
```

```ts
// pg: number the placeholders ($1, $2, ...)
import pg from 'pg';
import type { SqlConnection, SqlExecutor } from 'shieldon';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const numbered = (sql: string): string => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

const on = (client: pg.Pool | pg.PoolClient): SqlExecutor => ({
  run: async (sql, params = []) => ({ changes: (await client.query(numbered(sql), [...params])).rowCount ?? 0 }),
  all: async (sql, params = []) => (await client.query(numbered(sql), [...params])).rows,
});

const connection: SqlConnection = {
  driver: 'pgsql',
  ...on(pool),
  transaction: async (callback) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(on(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};
```

Without a database, `CacheCounterStore` keeps the filter counters in any
`Cache`: `MapCache` in one process, `FileCache` in a directory shared by
the processes of one host, or an adapter over Redis or Memcached.
`FileCache.clear()` deletes only the files `FileCache` writes, so the
directory may be shared with other files.

The `mysql2` and `pg` adapters above are not yet run against real MySQL
and PostgreSQL servers in CI; the SQL they get is checked statement by
statement. To run the store contract tests on a server, point
`SHIELDON_TEST_MYSQL_ADAPTER` or `SHIELDON_TEST_PGSQL_ADAPTER` at a module
whose default export opens such a connection.

## Development

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

## License

MIT, see [LICENSE](LICENSE).

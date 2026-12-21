# 存储

[全部文档](README.md)

防火墙保存三类数据：已存储的规则（封禁与允许记录）、过滤器计数器，以及可选的日志、运行时设置和边缘同步状态。每一类都位于一个契约接口之后（`RuleRepository`、`CounterStore`、`LogRepository`、`SettingsRepository`、`EdgeStateRepository`），并提供一个用于测试和单进程场景的内存实现、若干 SQL 实现，计数器还可以使用任意缓存。本页介绍基于 SQLite、MySQL 和 PostgreSQL 的 SQL 存储、事务以及缓存。

## SQL 存储 {#sql-stores}

SQL 存储（`SqlRuleRepository`、`SqlLogRepository`、`SqlSettingsRepository`、`SqlCounterStore`、`SqlEdgeStateRepository`）使用与 PHP PDO 存储相同的数据表，因此 PHP 应用和 Node 应用可以共用同一个数据库。SQLite 是内置支持的：

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` 仍处于实验阶段：Node 22 和 24 在首次加载它时会打印一条 `ExperimentalWarning`（仅在你打开 `NodeSqliteConnection` 时）。它的调用是同步的，因此当某条语句在等待另一个进程的锁时（默认最多 60 秒，与 PHP 的 PDO 相同），整个事件循环也会随之等待。每个数据库文件只由一个进程使用是没问题的；如果多个进程共用一个文件，请设置较短的 `timeout`（`NodeSqliteConnection.open(file, { timeout: 2000 })`）并启用 WAL（`PRAGMA journal_mode = WAL`），或者改用 MySQL 或 PostgreSQL。

在 `db.atomically(async (tx) => ...)` 中，请让每条语句都通过 `tx` 执行（以及基于 `tx` 构建的存储）：基于 `db` 构建的存储不会加入该事务。在连接池上，它们会在事务之外执行；在 `NodeSqliteConnection` 上，它们会被拒绝，因为它们会永远等待该事务结束。

`NodeSqliteConnection` 的类型只描述了它所用到的那部分 `DatabaseSync`，因此该包的类型声明不依赖特定版本的 `@types/node`。

MySQL 和 PostgreSQL 需要一个 `SqlConnection`：在你已在使用的驱动之上写几行代码即可。语句使用 `?` 占位符，而 `transaction()` 必须在同一个连接上执行其回调中的所有语句。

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

## 缓存 {#caches}

不使用数据库时，`CacheCounterStore` 可以把过滤器计数器保存在任意 `Cache` 中：单进程用 `MapCache`，同一主机上的多个进程可共用一个目录的 `FileCache`，也可以使用基于 Redis 或 Memcached 的适配器。`FileCache.clear()` 只会删除 `FileCache` 自己写入的文件，因此该目录可以与其他文件共用。

CI 会通过上面的 `mysql2` 和 `pg` 适配器（直接取自本页，原样使用），在真实的 MySQL 8.4 和 PostgreSQL 17 服务器上运行存储契约测试。若要在你自己的服务器上运行这些测试，请安装 `mysql2` 或 `pg`，并将 `SHIELDON_TEST_MYSQL_URL` 或 `SHIELDON_TEST_PGSQL_URL` 设置为连接 URL（上面的适配器随后会在其上运行）；或者让 `SHIELDON_TEST_MYSQL_ADAPTER` 或 `SHIELDON_TEST_PGSQL_ADAPTER` 指向一个模块，由该模块的默认导出打开你自己的连接。两者都未设置时，测试只在 SQLite 上运行。

## 多进程与多服务器 {#several-processes-and-servers}

每个处理请求的进程都必须共用规则存储和计数器存储：如果计数器只保存在某个进程的内存中，客户端就能向每个进程各发送一份上限内的请求。请使用 SQL 存储，或基于所有进程共用的缓存的 `CacheCounterStore`。各类状态存放在哪里，请参阅[在多台服务器上运行](several-servers.md)。

## 另请参阅 {#see-also}

- [配置](configuration.md#run-time-settings)：设置存储。
- [在多台服务器上运行](several-servers.md)。

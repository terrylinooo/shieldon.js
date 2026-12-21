# 儲存

[所有文件](README.md)

防火牆會保存三類資料：已儲存的規則（封鎖與允許）、過濾器計數器，以及可選的日誌、執行期設定與邊緣同步的狀態。每一類資料都隱藏在一個介面契約（`RuleRepository`、`CounterStore`、`LogRepository`、`SettingsRepository`、`EdgeStateRepository`）之後，並提供適用於測試與單一行程的記憶體實作、SQL 實作，而計數器還可以使用任何快取。本頁說明 SQLite、MySQL 與 PostgreSQL 上的 SQL 儲存區、交易，以及快取。

## SQL 儲存區 {#sql-stores}

SQL 儲存區（`SqlRuleRepository`、`SqlLogRepository`、`SqlSettingsRepository`、`SqlCounterStore`、`SqlEdgeStateRepository`）使用與 PHP PDO 儲存區相同的資料表，因此 PHP 與 Node 應用程式可以共用同一個資料庫。SQLite 為內建支援：

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` 目前仍屬實驗性功能：Node 22 與 24 在第一次載入它時會印出 `ExperimentalWarning`（僅在您開啟 `NodeSqliteConnection` 時發生）。它的呼叫是同步的，因此當某個陳述式在等待其他行程的鎖定時（預設最多 60 秒，與 PHP 的 PDO 相同），整個事件迴圈也會跟著等待。每個資料庫檔案只由一個行程使用並無問題；若有多個行程共用同一個檔案，請設定較短的 `timeout`（`NodeSqliteConnection.open(file, { timeout: 2000 })`）並啟用 WAL（`PRAGMA journal_mode = WAL`），或改用 MySQL 或 PostgreSQL。

在 `db.atomically(async (tx) => ...)` 中，請讓每個陳述式都經由 `tx` 執行（包括建立在 `tx` 之上的儲存區）：建立在 `db` 之上的儲存區不會加入該交易。在連線池上，它們會在交易之外執行；在 `NodeSqliteConnection` 上則會被拒絕，因為它們會永遠等待該交易結束。

`NodeSqliteConnection` 的型別只描述它所用到的 `DatabaseSync` 部分，因此套件的型別宣告不需要特定版本的 `@types/node`。

MySQL 與 PostgreSQL 需要一個 `SqlConnection`：在您既有的驅動程式之上寫幾行程式即可。陳述式會使用 `?` 佔位符號，而 `transaction()` 必須在同一個連線上執行其回呼中的每個陳述式。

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

## 快取 {#caches}

不使用資料庫時，`CacheCounterStore` 可將過濾器計數器存放在任何 `Cache` 中：單一行程用 `MapCache`，同一台主機上多個行程共用一個目錄時用 `FileCache`，或使用 Redis、Memcached 的轉接器。`FileCache.clear()` 只會刪除 `FileCache` 自己寫入的檔案，因此該目錄可以與其他檔案共用。

CI 會透過上述的 `mysql2` 與 `pg` 轉接器（直接取自本頁的程式碼），在真實的 MySQL 8.4 與 PostgreSQL 17 伺服器上執行儲存區的契約測試。若要在您自己的伺服器上執行，請安裝 `mysql2` 或 `pg`，並將 `SHIELDON_TEST_MYSQL_URL` 或 `SHIELDON_TEST_PGSQL_URL` 設為連線 URL（上述轉接器便會在其上執行），或將 `SHIELDON_TEST_MYSQL_ADAPTER` 或 `SHIELDON_TEST_PGSQL_ADAPTER` 指向一個模組，其預設匯出會開啟您自己的連線。兩者皆未設定時，測試只會在 SQLite 上執行。

## 多個行程與多台伺服器 {#several-processes-and-servers}

每個處理請求的行程都必須共用規則儲存區與計數器儲存區：若計數器存放在單一行程的記憶體中，用戶端就能對每個行程各送出一整份上限的請求。請使用 SQL 儲存區，或建立在所有行程共用之快取上的 `CacheCounterStore`。各項資料存放在何處，請參閱[多伺服器部署](several-servers.md)。

## 延伸閱讀 {#see-also}

- [組態設定](configuration.md#run-time-settings)：設定儲存區。
- [多伺服器部署](several-servers.md)。

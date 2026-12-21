# ストレージ

[すべてのドキュメント](README.md)

ファイアウォールが保持するデータは 3 種類あります。保存されたルール（BAN と許可）、フィルターのカウンター、そして任意でログ、実行時設定、エッジ同期の状態です。それぞれがコントラクト（`RuleRepository`、`CounterStore`、`LogRepository`、`SettingsRepository`、`EdgeStateRepository`）の背後にあり、テストや単一プロセス向けのインメモリ実装、SQL 実装、そしてカウンターについては任意のキャッシュを使った実装が用意されています。このページでは、SQLite、MySQL、PostgreSQL 上の SQL ストア、トランザクション、そしてキャッシュについて説明します。

## SQL ストア {#sql-stores}

SQL ストア（`SqlRuleRepository`、`SqlLogRepository`、`SqlSettingsRepository`、`SqlCounterStore`、`SqlEdgeStateRepository`）は PHP の PDO ストアと同じテーブルを使用するため、PHP アプリケーションと Node アプリケーションで 1 つのデータベースを共有できます。SQLite は組み込みでサポートされています：

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` はまだ実験的な機能です。Node 22 と 24 では、初めて読み込まれたときに `ExperimentalWarning` が表示されます（`NodeSqliteConnection` を開いたときのみ）。その呼び出しは同期的なため、ある文が別プロセスのロックを待っている間（デフォルトでは PHP の PDO と同じく最大 60 秒）、イベントループ全体も一緒に待たされます。1 つのデータベースファイルを 1 つのプロセスで使う分には問題ありません。複数のプロセスで 1 つのファイルを使う場合は、短い `timeout`（`NodeSqliteConnection.open(file, { timeout: 2000 })`）と WAL（`PRAGMA journal_mode = WAL`）を設定するか、MySQL または PostgreSQL を使用してください。

`db.atomically(async (tx) => ...)` の中では、すべての文を `tx`（および `tx` から構築したストア）経由で送信してください。`db` から構築したストアはトランザクションに参加しません。プールの場合はトランザクションの外で実行され、`NodeSqliteConnection` の場合はトランザクションを永遠に待ち続けることになるため拒否されます。

`NodeSqliteConnection` の型は、使用する `DatabaseSync` の一部分のみを記述しているため、パッケージの型宣言は特定の `@types/node` に依存しません。

MySQL と PostgreSQL には `SqlConnection` が必要です。すでに使用しているドライバーの上に数行書くだけで作れます。文は `?` プレースホルダー付きで渡され、`transaction()` はコールバック内のすべての文を 1 つの接続上で実行する必要があります。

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

## キャッシュ {#caches}

データベースを使わない場合、`CacheCounterStore` はフィルターのカウンターを任意の `Cache` に保持します。1 つのプロセスなら `MapCache`、1 台のホスト上の複数プロセスで共有するディレクトリなら `FileCache`、あるいは Redis や Memcached のアダプターを使えます。`FileCache.clear()` は `FileCache` が書き込んだファイルのみを削除するため、ディレクトリを他のファイルと共有しても問題ありません。

CI では、上記の `mysql2` と `pg` のアダプター（このページに書かれているとおりのもの）を使って、実際の MySQL 8.4 と PostgreSQL 17 のサーバー上でストアのコントラクトテストを実行しています。自分のサーバーでテストを実行するには、`mysql2` または `pg` をインストールし、`SHIELDON_TEST_MYSQL_URL` または `SHIELDON_TEST_PGSQL_URL` に接続 URL を設定する（すると上記のアダプターがその接続で実行されます）か、`SHIELDON_TEST_MYSQL_ADAPTER` または `SHIELDON_TEST_PGSQL_ADAPTER` に、独自の接続を開くデフォルトエクスポートを持つモジュールを指定してください。どちらも設定しない場合、テストは SQLite のみで実行されます。

## 複数のプロセスとサーバー {#several-processes-and-servers}

リクエストを処理するすべてのプロセスで、ルールストアとカウンターストアを共有する必要があります。1 つのプロセスのメモリにカウンターを保持すると、クライアントはプロセスごとに上限いっぱいまでリクエストを送れてしまいます。SQL ストアを使うか、すべてのプロセスが共有するキャッシュの上で `CacheCounterStore` を使用してください。各データがどこに保存されるかについては、[複数サーバーでの運用](several-servers.md)を参照してください。

## 関連項目 {#see-also}

- [設定](configuration.md#run-time-settings)：設定ストア。
- [複数サーバーでの運用](several-servers.md)。

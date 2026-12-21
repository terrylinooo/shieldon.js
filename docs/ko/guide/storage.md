# 저장소

[전체 문서](README.md)

방화벽은 세 종류의 데이터를 보관합니다. 저장된 규칙(차단 및 허용), 필터 카운터, 그리고 선택적으로 로그·런타임 설정·엣지 동기화 상태입니다. 각각은 계약(`RuleRepository`, `CounterStore`, `LogRepository`, `SettingsRepository`, `EdgeStateRepository`) 뒤에 있으며, 테스트와 단일 프로세스용 인메모리 구현, SQL 구현, 그리고 카운터의 경우 모든 종류의 캐시 구현이 제공됩니다. 이 페이지에서는 SQLite, MySQL, PostgreSQL 기반 SQL 저장소와 트랜잭션, 그리고 캐시를 다룹니다.

## SQL 저장소 {#sql-stores}

SQL 저장소(`SqlRuleRepository`, `SqlLogRepository`, `SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`)는 PHP PDO 저장소와 같은 테이블을 사용하므로, PHP 애플리케이션과 Node 애플리케이션이 하나의 데이터베이스를 공유할 수 있습니다. SQLite는 기본으로 내장되어 있습니다:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite`는 아직 실험적 기능입니다. Node 22와 24는 처음 로드될 때(`NodeSqliteConnection`을 열 때만) `ExperimentalWarning`을 출력합니다. 호출이 동기식이므로, 한 구문이 다른 프로세스의 잠금을 기다리는 동안(기본값으로 최대 60초, PHP의 PDO와 동일) 이벤트 루프 전체가 함께 기다립니다. 데이터베이스 파일 하나에 프로세스 하나라면 문제없습니다. 여러 프로세스가 한 파일을 사용한다면 짧은 `timeout`(`NodeSqliteConnection.open(file, { timeout: 2000 })`)과 WAL(`PRAGMA journal_mode = WAL`)을 설정하거나, MySQL 또는 PostgreSQL을 사용하세요.

`db.atomically(async (tx) => ...)` 안에서는 모든 구문을 `tx`(및 `tx` 위에 만든 저장소)를 통해 보내세요. `db` 위에 만든 저장소는 트랜잭션에 참여하지 않습니다. 커넥션 풀에서는 트랜잭션 밖에서 실행되고, `NodeSqliteConnection`에서는 트랜잭션을 영원히 기다리게 되므로 거부됩니다.

`NodeSqliteConnection`의 타입은 실제로 사용하는 `DatabaseSync`의 일부만 기술하므로, 패키지의 타입 선언은 특정 버전의 `@types/node`를 요구하지 않습니다.

MySQL과 PostgreSQL에는 `SqlConnection`이 필요합니다. 이미 사용 중인 드라이버 위에 몇 줄만 작성하면 됩니다. 구문은 `?` 플레이스홀더와 함께 전달되며, `transaction()`은 콜백의 모든 구문을 하나의 커넥션에서 실행해야 합니다.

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

## 캐시 {#caches}

데이터베이스가 없다면 `CacheCounterStore`가 필터 카운터를 어떤 `Cache`에든 보관합니다. 단일 프로세스에서는 `MapCache`, 한 호스트의 여러 프로세스가 공유하는 디렉터리에서는 `FileCache`, 또는 Redis나 Memcached 어댑터를 사용할 수 있습니다. `FileCache.clear()`는 `FileCache`가 쓴 파일만 삭제하므로, 해당 디렉터리를 다른 파일과 함께 사용해도 됩니다.

CI는 위의 `mysql2` 및 `pg` 어댑터를 이 페이지에 적힌 그대로 가져와, 실제 MySQL 8.4와 PostgreSQL 17 서버에서 저장소 계약 테스트를 실행합니다. 직접 운영하는 서버에서 실행하려면 `mysql2` 또는 `pg`를 설치하고 `SHIELDON_TEST_MYSQL_URL` 또는 `SHIELDON_TEST_PGSQL_URL`에 연결 URL을 설정하거나(그러면 위의 어댑터가 그 서버에서 실행됩니다), `SHIELDON_TEST_MYSQL_ADAPTER` 또는 `SHIELDON_TEST_PGSQL_ADAPTER`에 직접 만든 커넥션을 여는 기본 내보내기(default export)를 가진 모듈을 지정하세요. 둘 다 없으면 테스트는 SQLite에서만 실행됩니다.

## 여러 프로세스와 서버 {#several-processes-and-servers}

요청을 처리하는 모든 프로세스는 규칙 저장소와 카운터 저장소를 공유해야 합니다. 카운터를 한 프로세스의 메모리에만 두면 클라이언트가 프로세스마다 한도만큼 요청을 보낼 수 있습니다. SQL 저장소를 사용하거나, 모든 프로세스가 공유하는 캐시 위에 `CacheCounterStore`를 사용하세요. 어떤 상태가 어디에 저장되는지는 [다중 서버 운영](several-servers.md)을 참고하세요.

## 참고 {#see-also}

- [설정](configuration.md#run-time-settings): 설정 저장소.
- [다중 서버 운영](several-servers.md).

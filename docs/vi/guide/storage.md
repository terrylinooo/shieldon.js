# Lưu trữ

[Tất cả tài liệu](README.md)

Tường lửa lưu ba loại dữ liệu: các quy tắc đã lưu (lệnh cấm và lệnh cho phép),
bộ đếm của các bộ lọc, và tùy chọn thêm nhật ký, cài đặt khi chạy và trạng
thái đồng bộ biên. Mỗi loại nằm sau một hợp đồng (contract) (`RuleRepository`,
`CounterStore`, `LogRepository`, `SettingsRepository`,
`EdgeStateRepository`), với một bản triển khai trong bộ nhớ dành cho kiểm thử
và chạy một tiến trình, các bản triển khai SQL, và riêng với bộ đếm thì có thể
dùng bất kỳ bộ nhớ đệm nào. Trang này trình bày các kho SQL trên SQLite, MySQL
và PostgreSQL, giao dịch (transaction), và các bộ nhớ đệm.

## Kho SQL {#sql-stores}

Các kho SQL (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`) dùng
các bảng giống với các kho PDO của PHP, nên một ứng dụng PHP và một ứng dụng
Node có thể dùng chung một cơ sở dữ liệu. SQLite được tích hợp sẵn:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` vẫn đang trong trạng thái thử nghiệm: Node 22 và 24 in ra một
`ExperimentalWarning` vào lần đầu nó được nạp (chỉ khi bạn mở một
`NodeSqliteConnection`). Các lời gọi của nó là đồng bộ, nên trong lúc một câu
lệnh chờ khóa của tiến trình khác (mặc định tối đa 60 giây, giống PDO của
PHP), toàn bộ event loop cũng phải chờ theo. Một tiến trình cho mỗi tệp cơ sở
dữ liệu thì không vấn đề gì; với nhiều tiến trình trên cùng một tệp, hãy đặt
`timeout` ngắn (`NodeSqliteConnection.open(file, { timeout: 2000 })`) và bật
WAL (`PRAGMA journal_mode = WAL`), hoặc dùng MySQL hay PostgreSQL.

Trong `db.atomically(async (tx) => ...)`, hãy gửi mọi câu lệnh qua `tx` (và
qua các kho được tạo trên `tx`): các kho được tạo trên `db` không tham gia vào
giao dịch. Trên một pool, chúng chạy bên ngoài giao dịch; trên
`NodeSqliteConnection`, chúng bị từ chối, vì nếu không chúng sẽ chờ giao dịch
mãi mãi.

Các kiểu của `NodeSqliteConnection` chỉ mô tả phần `DatabaseSync` mà nó dùng,
nên phần khai báo của gói không đòi hỏi phiên bản `@types/node` cụ thể nào.

MySQL và PostgreSQL cần một `SqlConnection`: vài dòng mã bọc quanh driver bạn
đang dùng. Các câu lệnh dùng placeholder `?`, và `transaction()` phải chạy mọi
câu lệnh trong callback của nó trên cùng một kết nối.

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

## Bộ nhớ đệm {#caches}

Khi không có cơ sở dữ liệu, `CacheCounterStore` giữ bộ đếm của các bộ lọc
trong bất kỳ `Cache` nào: `MapCache` trong một tiến trình, `FileCache` trong
một thư mục dùng chung cho các tiến trình trên cùng một máy, hoặc một adapter
bọc quanh Redis hay Memcached. `FileCache.clear()` chỉ xóa các tệp do chính
`FileCache` ghi ra, nên thư mục đó có thể dùng chung với các tệp khác.

CI chạy các bài kiểm thử hợp đồng của kho lưu trữ trên máy chủ MySQL 8.4 và
PostgreSQL 17 thật, thông qua các adapter `mysql2` và `pg` ở trên, lấy nguyên
văn từ trang này. Để chạy chúng trên máy chủ của riêng bạn, hãy cài `mysql2`
hoặc `pg` và đặt `SHIELDON_TEST_MYSQL_URL` hoặc `SHIELDON_TEST_PGSQL_URL`
thành một URL kết nối (khi đó adapter ở trên sẽ chạy trên đó), hoặc trỏ
`SHIELDON_TEST_MYSQL_ADAPTER` hoặc `SHIELDON_TEST_PGSQL_ADAPTER` tới một
module có default export mở một kết nối của riêng bạn. Nếu không có cả hai,
các bài kiểm thử chỉ chạy trên SQLite.

## Nhiều tiến trình và máy chủ {#several-processes-and-servers}

Mọi tiến trình phục vụ yêu cầu đều phải dùng chung kho quy tắc và kho bộ đếm:
một bộ đếm nằm trong bộ nhớ của một tiến trình sẽ cho phép client gửi đủ giới
hạn của mình tới từng tiến trình. Hãy dùng các kho SQL, hoặc
`CacheCounterStore` trên một bộ nhớ đệm mà mọi tiến trình đều dùng chung. Xem
[Chạy trên nhiều máy chủ](several-servers.md) để biết dữ liệu nào nằm ở đâu.

## Xem thêm {#see-also}

- [Cấu hình](configuration.md#run-time-settings): kho cài đặt.
- [Chạy trên nhiều máy chủ](several-servers.md).

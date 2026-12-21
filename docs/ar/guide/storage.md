# التخزين

[جميع الوثائق](README.md)

يحتفظ جدار الحماية بثلاثة أنواع من البيانات: القواعد المخزنة (الحظر
والسماح)، وعدادات المرشّحات، واختيارياً السجلات وإعدادات وقت التشغيل وحالة
المزامنة الطرفية. يقف كل منها خلف عقد (`RuleRepository`،
`CounterStore`، `LogRepository`، `SettingsRepository`،
`EdgeStateRepository`) له تنفيذ في الذاكرة للاختبارات وللعملية الواحدة،
وتنفيذات SQL، وللعدادات أي ذاكرة تخزين مؤقت (cache). تغطي هذه الصفحة مخازن
SQL على SQLite وMySQL وPostgreSQL، والمعاملات (transactions)، وذاكرات
التخزين المؤقت.

## مخازن SQL {#sql-stores}

تستخدم مخازن SQL (`SqlRuleRepository`، `SqlLogRepository`،
`SqlSettingsRepository`، `SqlCounterStore`، `SqlEdgeStateRepository`)
جداول مخازن PDO في PHP نفسها، بحيث يمكن لتطبيق PHP وتطبيق Node مشاركة
قاعدة بيانات واحدة. SQLite مدمج:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

لا يزال `node:sqlite` تجريبياً: يطبع Node 22 و24 تحذير
`ExperimentalWarning` في أول مرة يُحمَّل فيها (فقط عند فتح
`NodeSqliteConnection`). استدعاءاته متزامنة، لذا فبينما ينتظر استعلام ما
قفلاً تمسكه عملية أخرى (60 ثانية كحد أقصى افتراضياً، مثل PDO في PHP) تنتظر
حلقة الأحداث (event loop) بأكملها معه. عملية واحدة لكل ملف قاعدة بيانات لا
مشكلة فيها؛ أما لعدة عمليات على ملف واحد، فاضبط `timeout` قصيرة
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) ووضع WAL
(`PRAGMA journal_mode = WAL`)، أو استخدم MySQL أو PostgreSQL.

داخل `db.atomically(async (tx) => ...)`، أرسل كل استعلام عبر `tx` (والمخازن
المبنية على `tx`): فالمخازن المبنية على `db` لا تنضم إلى المعاملة. على
مجمّع اتصالات (pool) تعمل خارجها؛ وعلى `NodeSqliteConnection` تُرفض، لأنها
ستنتظرها إلى الأبد.

لا تصف أنواع `NodeSqliteConnection` إلا الجزء الذي تستخدمه من
`DatabaseSync`، لذا لا تحتاج تعريفات الحزمة إلى إصدار معيّن من
`@types/node`.

يحتاج MySQL وPostgreSQL إلى `SqlConnection`: بضعة أسطر فوق المشغّل (driver)
الذي تستخدمه بالفعل. تأتي الاستعلامات بعناصر نائبة `?`، ويجب أن تشغّل
`transaction()` كل استعلامات الدالة المُمرَّرة إليها على اتصال واحد.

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

## ذاكرات التخزين المؤقت {#caches}

بدون قاعدة بيانات، يحتفظ `CacheCounterStore` بعدادات المرشّحات في أي
`Cache`: ‏`MapCache` في عملية واحدة، أو `FileCache` في مجلد تتشاركه عمليات
مضيف واحد، أو مُحوِّل (adapter) فوق Redis أو Memcached. لا يحذف
`FileCache.clear()` إلا الملفات التي يكتبها `FileCache`، لذا يمكن مشاركة
المجلد مع ملفات أخرى.

يشغّل نظام CI اختبارات عقود المخازن على خوادم MySQL 8.4 وPostgreSQL 17
حقيقية عبر مُحوِّلَي `mysql2` و`pg` أعلاه، مأخوذَين من هذه الصفحة كما هما.
لتشغيلها على خادمك، ثبّت `mysql2` أو `pg` واضبط `SHIELDON_TEST_MYSQL_URL`
أو `SHIELDON_TEST_PGSQL_URL` على عنوان URL للاتصال (فيعمل المُحوِّل أعلاه
عليه)، أو وجّه `SHIELDON_TEST_MYSQL_ADAPTER` أو
`SHIELDON_TEST_PGSQL_ADAPTER` إلى وحدة (module) يفتح تصديرها الافتراضي
اتصالاً خاصاً بك. بدون أيٍّ منهما، تعمل الاختبارات على SQLite فقط.

## عدة عمليات وخوادم {#several-processes-and-servers}

يجب أن تتشارك كل عملية تخدم الطلبات مخزن القواعد ومخزن العدادات: فالعداد
المحفوظ في ذاكرة عملية واحدة يسمح للعميل بإرسال الحد المسموح له إلى كل
عملية على حدة. استخدم مخازن SQL، أو `CacheCounterStore` فوق ذاكرة تخزين
مؤقت تتشاركها كل العمليات. راجع
[التشغيل على عدة خوادم](several-servers.md) لمعرفة ما يُحفظ وأين.

## انظر أيضًا {#see-also}

- [الإعدادات](configuration.md#run-time-settings): مخزن الإعدادات.
- [التشغيل على عدة خوادم](several-servers.md).

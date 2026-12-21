# Depolama

[Tüm dokümantasyon](README.md)

Güvenlik duvarı üç tür veri tutar: kayıtlı kurallar (yasaklamalar ve
izinler), filtre sayaçları ve isteğe bağlı olarak günlükler, çalışma zamanı
ayarları ile uç senkronizasyonunun durumu. Her biri bir sözleşmenin
(`RuleRepository`, `CounterStore`, `LogRepository`, `SettingsRepository`,
`EdgeStateRepository`) arkasında durur; testler ve tek bir süreç için
bellek içi bir uygulaması, SQL uygulamaları ve sayaçlar için herhangi bir
önbellek seçeneği vardır. Bu sayfada SQLite, MySQL ve PostgreSQL üzerindeki
SQL depoları, işlemler (transaction) ve önbellekler ele alınmaktadır.

## SQL depoları {#sql-stores}

SQL depoları (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`), PHP
PDO depolarının tablolarını kullanır; böylece bir PHP uygulaması ile bir
Node uygulaması tek bir veritabanını paylaşabilir. SQLite yerleşik olarak
gelir:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` hâlâ deneyseldir: Node 22 ve 24, ilk yüklendiğinde bir
`ExperimentalWarning` yazdırır (yalnızca bir `NodeSqliteConnection`
açtığınızda). Çağrıları eşzamanlıdır; bu yüzden bir ifade başka bir
sürecin kilidini beklerken (PHP'nin PDO'sunda olduğu gibi varsayılan olarak
en fazla 60 sn) tüm olay döngüsü de onunla birlikte bekler. Veritabanı
dosyası başına tek bir süreç sorun değildir; tek bir dosya üzerinde birden
fazla süreç için kısa bir `timeout`
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) ve WAL
(`PRAGMA journal_mode = WAL`) ayarlayın ya da MySQL veya PostgreSQL
kullanın.

`db.atomically(async (tx) => ...)` içinde her ifadeyi `tx` üzerinden
(ve `tx` üzerine kurulan depolar üzerinden) gönderin: `db` üzerine kurulan
depolar işleme katılmaz. Bir havuz üzerinde işlemin dışında çalışırlar;
`NodeSqliteConnection` üzerinde ise reddedilirler, çünkü onu sonsuza kadar
beklerlerdi.

`NodeSqliteConnection` türleri, `DatabaseSync` arayüzünün yalnızca
kullandığı kısmını tanımlar; bu nedenle paketin bildirimleri belirli bir
`@types/node` sürümü gerektirmez.

MySQL ve PostgreSQL bir `SqlConnection` gerektirir: zaten kullandığınız
sürücü üzerine birkaç satır. İfadeler `?` yer tutucularıyla gelir ve
`transaction()`, geri çağrısının her ifadesini tek bir bağlantı üzerinde
çalıştırmalıdır.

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

## Önbellekler {#caches}

Veritabanı olmadan, `CacheCounterStore` filtre sayaçlarını herhangi bir
`Cache` içinde tutar: tek bir süreçte `MapCache`, aynı ana makinedeki
süreçlerin paylaştığı bir dizinde `FileCache` ya da Redis veya Memcached
üzerine kurulu bir adaptör. `FileCache.clear()` yalnızca `FileCache`
tarafından yazılan dosyaları siler; bu nedenle dizin başka dosyalarla
paylaşılabilir.

CI, depo sözleşme testlerini gerçek MySQL 8.4 ve PostgreSQL 17
sunucularında, bu sayfadan olduğu gibi alınan yukarıdaki `mysql2` ve `pg`
adaptörleri üzerinden çalıştırır. Bunları kendi sunucunuzda
çalıştırmak için `mysql2` veya `pg` kurun ve `SHIELDON_TEST_MYSQL_URL` ya
da `SHIELDON_TEST_PGSQL_URL` değişkenini bir bağlantı URL'sine ayarlayın
(yukarıdaki adaptör bu durumda onun üzerinde çalışır) ya da
`SHIELDON_TEST_MYSQL_ADAPTER` veya `SHIELDON_TEST_PGSQL_ADAPTER`
değişkenini, varsayılan dışa aktarımı kendi bağlantınızı açan bir modüle
yönlendirin. İkisi de yoksa testler yalnızca SQLite üzerinde çalışır.

## Birden fazla süreç ve sunucu {#several-processes-and-servers}

İstekleri karşılayan her süreç, kural deposunu ve sayaç deposunu
paylaşmalıdır: tek bir sürecin belleğinde tutulan bir sayaç, bir istemcinin
sınırına kadar olan isteği her sürece ayrı ayrı göndermesine izin verir.
SQL depolarını ya da her sürecin paylaştığı bir önbellek üzerinde
`CacheCounterStore` kullanın. Neyin nerede tutulduğu için
[Birden fazla sunucuda çalıştırma](several-servers.md) sayfasına bakın.

## Ayrıca bkz. {#see-also}

- [Yapılandırma](configuration.md#run-time-settings): ayarlar deposu.
- [Birden fazla sunucuda çalıştırma](several-servers.md).

# Penyimpanan

[Semua dokumentasi](README.md)

Firewall menyimpan tiga jenis data: aturan yang tersimpan (pemblokiran dan
izin), penghitung filter, dan secara opsional log, pengaturan runtime, serta
state sinkronisasi edge. Masing-masing berada di balik sebuah kontrak
(`RuleRepository`, `CounterStore`, `LogRepository`, `SettingsRepository`,
`EdgeStateRepository`) dengan implementasi in-memory untuk pengujian dan satu
proses, implementasi SQL, dan untuk penghitung, cache apa pun. Halaman ini
membahas store SQL di SQLite, MySQL, dan PostgreSQL, transaksi, serta cache.

## Store SQL {#sql-stores}

Store SQL (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`)
menggunakan tabel yang sama dengan store PDO di PHP, sehingga aplikasi PHP dan
aplikasi Node dapat berbagi satu basis data. SQLite sudah tersedia bawaan:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` masih eksperimental: Node 22 dan 24 menampilkan
`ExperimentalWarning` saat modul ini pertama kali dimuat (hanya ketika Anda
membuka `NodeSqliteConnection`). Pemanggilannya bersifat sinkron, sehingga
selama sebuah statement menunggu lock milik proses lain (paling lama 60 detik
secara bawaan, sama seperti PDO di PHP), seluruh event loop ikut menunggu. Satu
proses per berkas basis data tidak masalah; untuk beberapa proses pada satu berkas,
atur `timeout` yang singkat
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) dan WAL
(`PRAGMA journal_mode = WAL`), atau gunakan MySQL atau PostgreSQL.

Di dalam `db.atomically(async (tx) => ...)`, kirim setiap statement melalui
`tx` (dan store yang dibangun di atas `tx`): store yang dibangun di atas `db`
tidak ikut serta dalam transaksi. Pada pool, store tersebut berjalan di luar
transaksi; pada `NodeSqliteConnection`, store tersebut ditolak, karena akan
menunggu transaksi itu selamanya.

Tipe `NodeSqliteConnection` hanya mendeskripsikan bagian dari `DatabaseSync`
yang digunakannya, sehingga deklarasi paket ini tidak memerlukan versi
`@types/node` tertentu.

MySQL dan PostgreSQL memerlukan sebuah `SqlConnection`: beberapa baris kode di
atas driver yang sudah Anda gunakan. Statement datang dengan placeholder `?`,
dan `transaction()` harus menjalankan setiap statement dari callback-nya pada
satu koneksi.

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

## Cache {#caches}

Tanpa basis data, `CacheCounterStore` menyimpan penghitung filter di `Cache` apa
pun: `MapCache` dalam satu proses, `FileCache` di sebuah direktori yang
dibagikan oleh proses-proses dalam satu host, atau adapter di atas Redis atau
Memcached. `FileCache.clear()` hanya menghapus berkas yang ditulis oleh
`FileCache`, sehingga direktorinya boleh dipakai bersama dengan berkas lain.

CI menjalankan pengujian kontrak store pada server MySQL 8.4 dan PostgreSQL 17
sungguhan melalui adapter `mysql2` dan `pg` di atas, yang diambil dari halaman
ini apa adanya. Untuk menjalankannya di server Anda sendiri, instal `mysql2`
atau `pg` dan atur `SHIELDON_TEST_MYSQL_URL` atau `SHIELDON_TEST_PGSQL_URL` ke
sebuah URL koneksi (adapter di atas kemudian berjalan di sana), atau arahkan
`SHIELDON_TEST_MYSQL_ADAPTER` atau `SHIELDON_TEST_PGSQL_ADAPTER` ke sebuah
modul yang default export-nya membuka koneksi milik Anda sendiri. Tanpa
keduanya, pengujian hanya berjalan di SQLite.

## Beberapa proses dan server {#several-processes-and-servers}

Setiap proses yang melayani permintaan harus berbagi store aturan dan store
penghitung: penghitung yang disimpan di memori satu proses memungkinkan klien
mengirim permintaan sebanyak batasnya ke setiap proses. Gunakan store SQL,
atau `CacheCounterStore` di atas cache yang dibagikan oleh setiap proses.
Lihat [Berjalan di beberapa server](several-servers.md) untuk mengetahui
apa yang disimpan di mana.

## Lihat juga {#see-also}

- [Konfigurasi](configuration.md#run-time-settings): store pengaturan.
- [Berjalan di beberapa server](several-servers.md).

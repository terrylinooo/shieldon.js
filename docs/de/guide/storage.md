# Speicher

[Gesamte Dokumentation](README.md)

Die Firewall hält drei Arten von Daten vor: die gespeicherten Regeln
(Sperren und Freigaben), die Filterzähler und optional die Protokolle, die
Laufzeiteinstellungen und den Zustand der Edge-Synchronisation. Jede
davon liegt hinter einem Vertrag (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`) mit einer
In-Memory-Implementierung für Tests und einen einzelnen Prozess,
SQL-Implementierungen und für die Zähler einem beliebigen Cache. Diese
Seite behandelt die SQL-Stores auf SQLite, MySQL und PostgreSQL,
Transaktionen und die Caches.

## SQL-Stores {#sql-stores}

Die SQL-Stores (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`)
verwenden die Tabellen der PHP-PDO-Stores, sodass eine PHP- und eine
Node-Anwendung sich eine Datenbank teilen können. SQLite ist eingebaut:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` ist noch experimentell: Node 22 und 24 geben beim ersten
Laden eine `ExperimentalWarning` aus (nur wenn Sie eine
`NodeSqliteConnection` öffnen). Seine Aufrufe sind synchron, sodass
während eine Anweisung auf die Sperre eines anderen Prozesses wartet
(standardmäßig höchstens 60 s, wie bei PHPs PDO), die gesamte Event-Loop
mitwartet. Ein Prozess pro Datenbankdatei ist kein Problem; für mehrere
Prozesse auf einer Datei setzen Sie ein kurzes `timeout`
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) und WAL
(`PRAGMA journal_mode = WAL`), oder verwenden Sie MySQL bzw. PostgreSQL.

Senden Sie in `db.atomically(async (tx) => ...)` jede Anweisung über `tx`
(und über Stores, die auf `tx` aufbauen): Stores, die auf `db` aufbauen,
nehmen nicht an der Transaktion teil. Auf einem Pool laufen sie außerhalb
davon; bei `NodeSqliteConnection` werden sie abgewiesen, da sie sonst
ewig auf sie warten würden.

Die Typen von `NodeSqliteConnection` beschreiben nur den Teil von
`DatabaseSync`, den sie nutzt, sodass die Deklarationen des Pakets keine
bestimmte Version von `@types/node` benötigen.

MySQL und PostgreSQL benötigen eine `SqlConnection`: ein paar Zeilen über
dem Treiber, den Sie ohnehin verwenden. Anweisungen kommen mit
`?`-Platzhaltern, und `transaction()` muss jede Anweisung seines Callbacks
auf einer einzigen Verbindung ausführen.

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

## Caches {#caches}

Ohne Datenbank hält `CacheCounterStore` die Filterzähler in einem
beliebigen `Cache`: `MapCache` in einem Prozess, `FileCache` in einem
Verzeichnis, das sich die Prozesse eines Hosts teilen, oder einem Adapter
für Redis oder Memcached. `FileCache.clear()` löscht nur die Dateien, die
`FileCache` schreibt, sodass das Verzeichnis auch mit anderen Dateien
geteilt werden kann.

Die CI führt die Vertragstests der Stores auf echten MySQL-8.4- und
PostgreSQL-17-Servern über die obigen Adapter für `mysql2` und `pg` aus,
genau so übernommen, wie sie auf dieser Seite stehen. Um sie auf Ihrem
eigenen Server auszuführen, installieren Sie `mysql2` oder `pg` und setzen
`SHIELDON_TEST_MYSQL_URL` bzw. `SHIELDON_TEST_PGSQL_URL` auf eine
Verbindungs-URL (der obige Adapter läuft dann darauf), oder Sie lassen
`SHIELDON_TEST_MYSQL_ADAPTER` bzw. `SHIELDON_TEST_PGSQL_ADAPTER` auf ein
Modul zeigen, dessen Default-Export eine eigene Verbindung öffnet. Ohne
beides laufen die Tests nur auf SQLite.

## Mehrere Prozesse und Server {#several-processes-and-servers}

Jeder Prozess, der Anfragen bedient, muss den Regel-Store und den
Zähler-Store mit den anderen teilen: Ein Zähler im Speicher eines
einzelnen Prozesses erlaubt es einem Client, sein Limit an jeden Prozess
zu senden. Verwenden Sie die SQL-Stores oder `CacheCounterStore` über
einem Cache, den alle Prozesse teilen. Unter
[Betrieb auf mehreren Servern](several-servers.md) steht, was wo liegt.

## Siehe auch {#see-also}

- [Konfiguration](configuration.md#run-time-settings): der Einstellungs-Store.
- [Betrieb auf mehreren Servern](several-servers.md).

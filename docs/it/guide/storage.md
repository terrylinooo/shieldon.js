# Archiviazione

[Tutta la documentazione](README.md)

Il firewall conserva tre tipi di dati: le regole salvate (ban e
autorizzazioni), i contatori dei filtri e, facoltativamente, i log, le
impostazioni a runtime e lo stato della sincronizzazione edge. Ciascuno
si trova dietro un contratto (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`) con
un'implementazione in memoria per i test e per un singolo processo,
implementazioni SQL e, per i contatori, qualsiasi cache. Questa pagina
copre gli store SQL su SQLite, MySQL e PostgreSQL, le transazioni e le
cache.

## Store SQL {#sql-stores}

Gli store SQL (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`)
usano le tabelle degli store PDO di PHP, quindi un'applicazione PHP e una
Node possono condividere un unico database. SQLite è integrato:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` è ancora sperimentale: Node 22 e 24 stampano un
`ExperimentalWarning` la prima volta che viene caricato (solo quando apri
una `NodeSqliteConnection`). Le sue chiamate sono sincrone, quindi mentre
un'istruzione attende il lock di un altro processo (al massimo 60 s per
impostazione predefinita, come PDO di PHP) l'intero event loop attende
con essa. Un processo per file di database va bene; per più processi su
un unico file, imposta un `timeout` breve
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) e WAL
(`PRAGMA journal_mode = WAL`), oppure usa MySQL o PostgreSQL.

In `db.atomically(async (tx) => ...)`, invia ogni istruzione tramite `tx`
(e gli store costruiti su `tx`): gli store costruiti su `db` non
partecipano alla transazione. Su un pool vengono eseguiti al di fuori di
essa; su `NodeSqliteConnection` vengono rifiutati, poiché la
attenderebbero per sempre.

I tipi di `NodeSqliteConnection` descrivono solo la parte di
`DatabaseSync` che utilizza, quindi le dichiarazioni del pacchetto non
richiedono una versione particolare di `@types/node`.

MySQL e PostgreSQL richiedono una `SqlConnection`: poche righe sopra il
driver che già usi. Le istruzioni arrivano con segnaposto `?`, e
`transaction()` deve eseguire ogni istruzione della sua callback su
un'unica connessione.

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

Senza un database, `CacheCounterStore` conserva i contatori dei filtri in
qualsiasi `Cache`: `MapCache` in un singolo processo, `FileCache` in una
directory condivisa dai processi di un host, oppure un adattatore per
Redis o Memcached. `FileCache.clear()` elimina solo i file scritti da
`FileCache`, quindi la directory può essere condivisa con altri file.

La CI esegue i test di contratto degli store su server reali MySQL 8.4 e
PostgreSQL 17 tramite gli adattatori `mysql2` e `pg` mostrati sopra,
presi da questa pagina così come sono scritti. Per eseguirli sul tuo
server, installa `mysql2` o `pg` e imposta `SHIELDON_TEST_MYSQL_URL` o
`SHIELDON_TEST_PGSQL_URL` su un URL di connessione (l'adattatore qui
sopra viene quindi eseguito su di esso), oppure fai puntare
`SHIELDON_TEST_MYSQL_ADAPTER` o `SHIELDON_TEST_PGSQL_ADAPTER` a un modulo
il cui export predefinito apre una tua connessione. Senza nessuna delle
due, i test vengono eseguiti solo su SQLite.

## Più processi e server {#several-processes-and-servers}

Ogni processo che serve richieste deve condividere lo store delle regole
e lo store dei contatori: un contatore conservato nella memoria di un
solo processo consente a un client di inviare fino al proprio limite a
ciascun processo. Usa gli store SQL, oppure `CacheCounterStore` sopra una
cache condivisa da tutti i processi. Consulta
[Esecuzione su più server](several-servers.md) per sapere cosa risiede
dove.

## Vedi anche {#see-also}

- [Configurazione](configuration.md#run-time-settings): lo store delle impostazioni.
- [Esecuzione su più server](several-servers.md).

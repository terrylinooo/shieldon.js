# Almacenamiento

[Toda la documentación](README.md)

El firewall guarda tres tipos de datos: las reglas almacenadas (bloqueos
y permisos), los contadores de los filtros y, opcionalmente, los registros,
los ajustes en tiempo de ejecución y el estado de la sincronización con la
capa perimetral. Cada uno está detrás de un contrato (`RuleRepository`,
`CounterStore`, `LogRepository`, `SettingsRepository`,
`EdgeStateRepository`) con una implementación en memoria para pruebas y un
único proceso, implementaciones SQL y, para los contadores, cualquier
caché. Esta página cubre los almacenes SQL sobre SQLite, MySQL y
PostgreSQL, las transacciones y las cachés.

## Almacenes SQL {#sql-stores}

Los almacenes SQL (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`) usan
las tablas de los almacenes PDO de PHP, de modo que una aplicación PHP y
una de Node pueden compartir una misma base de datos. SQLite viene
incluido:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` sigue siendo experimental: Node 22 y 24 muestran un
`ExperimentalWarning` la primera vez que se carga (solo cuando abres una
`NodeSqliteConnection`). Sus llamadas son síncronas, así que mientras una
sentencia espera el bloqueo de otro proceso (60 s como máximo por defecto,
igual que PDO en PHP) todo el bucle de eventos espera con ella. Un proceso
por archivo de base de datos no da problemas; para varios procesos sobre
un mismo archivo, fija un `timeout` corto
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) y WAL
(`PRAGMA journal_mode = WAL`), o usa MySQL o PostgreSQL.

Dentro de `db.atomically(async (tx) => ...)`, envía cada sentencia a través
de `tx` (y de los almacenes construidos sobre `tx`): los almacenes
construidos sobre `db` no se unen a la transacción. Sobre un pool se
ejecutan fuera de ella; sobre `NodeSqliteConnection` se rechazan, ya que la
esperarían para siempre.

Los tipos de `NodeSqliteConnection` describen solo la parte de
`DatabaseSync` que utiliza, de modo que las declaraciones del paquete no
necesitan ninguna versión concreta de `@types/node`.

MySQL y PostgreSQL necesitan una `SqlConnection`: unas pocas líneas sobre
el driver que ya uses. Las sentencias llegan con marcadores `?`, y
`transaction()` debe ejecutar todas las sentencias de su callback en una
misma conexión.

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

## Cachés {#caches}

Sin base de datos, `CacheCounterStore` guarda los contadores de los
filtros en cualquier `Cache`: `MapCache` en un solo proceso, `FileCache` en
un directorio compartido por los procesos de un mismo host, o un adaptador
sobre Redis o Memcached. `FileCache.clear()` elimina solo los archivos que
escribe `FileCache`, por lo que el directorio puede compartirse con otros
archivos.

La CI ejecuta las pruebas de contrato de los almacenes sobre servidores
reales de MySQL 8.4 y PostgreSQL 17 mediante los adaptadores `mysql2` y
`pg` de arriba, tomados de esta página tal cual están escritos. Para
ejecutarlas en tu propio servidor, instala `mysql2` o `pg` y define
`SHIELDON_TEST_MYSQL_URL` o `SHIELDON_TEST_PGSQL_URL` con una URL de
conexión (entonces el adaptador de arriba se ejecuta sobre ella), o apunta
`SHIELDON_TEST_MYSQL_ADAPTER` o `SHIELDON_TEST_PGSQL_ADAPTER` a un módulo
cuya exportación por defecto abra una conexión propia. Sin ninguna de
ellas, las pruebas se ejecutan solo sobre SQLite.

## Varios procesos y servidores {#several-processes-and-servers}

Todos los procesos que atienden peticiones deben compartir el almacén de
reglas y el almacén de contadores: un contador guardado en la memoria de
un solo proceso permite a un cliente enviar hasta su límite a cada
proceso. Usa
los almacenes SQL, o `CacheCounterStore` sobre una caché que compartan
todos los procesos. Consulta
[Ejecución en varios servidores](several-servers.md) para saber qué vive
dónde.

## Consulta también {#see-also}

- [Configuración](configuration.md#run-time-settings): el almacén de ajustes.
- [Ejecución en varios servidores](several-servers.md).

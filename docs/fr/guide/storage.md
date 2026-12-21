# Stockage

[Toute la documentation](README.md)

Le pare-feu conserve trois types de données : les règles enregistrées
(bannissements et autorisations), les compteurs des filtres et, en option, les
journaux, les paramètres d'exécution et l'état de la synchronisation
en périphérie. Chacun repose sur un contrat (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`) avec une
implémentation en mémoire pour les tests et un processus unique, des
implémentations SQL et, pour les compteurs, n'importe quel cache. Cette page
couvre les magasins SQL sur SQLite, MySQL et PostgreSQL, les transactions et
les caches.

## Magasins SQL {#sql-stores}

Les magasins SQL (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`)
utilisent les tables des magasins PDO de PHP, de sorte qu'une application PHP
et une application Node peuvent partager une même base de données. SQLite est
intégré :

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` est encore expérimental : Node 22 et 24 affichent un
`ExperimentalWarning` la première fois qu'il est chargé (uniquement lorsque
vous ouvrez une `NodeSqliteConnection`). Ses appels sont synchrones : pendant
qu'une instruction attend le verrou d'un autre processus (60 s au plus par
défaut, comme le PDO de PHP), toute la boucle d'événements attend avec elle.
Un seul processus par fichier de base de données ne pose aucun problème ; pour
plusieurs processus sur un même fichier, définissez un `timeout` court
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) et le mode WAL
(`PRAGMA journal_mode = WAL`), ou utilisez MySQL ou PostgreSQL.

Dans `db.atomically(async (tx) => ...)`, envoyez chaque instruction via `tx`
(et via des magasins construits sur `tx`) : les magasins construits sur `db`
ne participent pas à la transaction. Sur un pool, ils s'exécutent en dehors de
celle-ci ; sur `NodeSqliteConnection`, ils sont refusés, puisqu'ils
l'attendraient indéfiniment.

Les types de `NodeSqliteConnection` ne décrivent que la partie de
`DatabaseSync` qu'il utilise, de sorte que les déclarations du paquet ne
nécessitent aucune version particulière de `@types/node`.

MySQL et PostgreSQL nécessitent une `SqlConnection` : quelques lignes autour du
pilote que vous utilisez déjà. Les instructions utilisent des paramètres
substituables `?`, et `transaction()` doit exécuter toutes les instructions de
sa fonction de rappel sur une même connexion.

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

Sans base de données, `CacheCounterStore` conserve les compteurs des filtres
dans n'importe quel `Cache` : `MapCache` dans un seul processus, `FileCache`
dans un répertoire partagé par les processus d'un même hôte, ou un adaptateur
pour Redis ou Memcached. `FileCache.clear()` ne supprime que les fichiers que
`FileCache` écrit, de sorte que le répertoire peut être partagé avec d'autres
fichiers.

La CI exécute les tests de contrat des magasins sur de vrais serveurs MySQL 8.4
et PostgreSQL 17 via les adaptateurs `mysql2` et `pg` ci-dessus, repris tels
quels de cette page. Pour les exécuter sur votre propre serveur, installez
`mysql2` ou `pg` et définissez `SHIELDON_TEST_MYSQL_URL` ou
`SHIELDON_TEST_PGSQL_URL` sur une URL de connexion (l'adaptateur ci-dessus
s'exécute alors dessus), ou faites pointer `SHIELDON_TEST_MYSQL_ADAPTER` ou
`SHIELDON_TEST_PGSQL_ADAPTER` vers un module dont l'export par défaut ouvre
votre propre connexion. Sans l'un ou l'autre, les tests s'exécutent uniquement
sur SQLite.

## Plusieurs processus et serveurs {#several-processes-and-servers}

Tous les processus qui servent des requêtes doivent partager le magasin de
règles et le magasin de compteurs : un compteur conservé dans la mémoire d'un
seul processus permet à un client d'envoyer sa limite à chaque processus.
Utilisez les magasins SQL, ou `CacheCounterStore` sur un cache partagé par
tous les processus. Consultez
[Fonctionnement sur plusieurs serveurs](several-servers.md) pour savoir où se
trouve chaque élément.

## Voir aussi {#see-also}

- [Configuration](configuration.md#run-time-settings) : le magasin des
  paramètres.
- [Fonctionnement sur plusieurs serveurs](several-servers.md).

# Armazenamento

[Toda a documentação](README.md)

O firewall mantém três tipos de dados: as regras armazenadas (banimentos e
permissões), os contadores dos filtros e, opcionalmente, os logs, as
configurações em tempo de execução e o estado da sincronização com a
borda. Cada um fica por trás de um contrato (`RuleRepository`,
`CounterStore`, `LogRepository`, `SettingsRepository`,
`EdgeStateRepository`) com uma implementação em memória para testes e para
um único processo, implementações SQL e, para os contadores, qualquer
cache. Esta página trata dos stores SQL em SQLite, MySQL e
PostgreSQL, das transações e dos caches.

## Stores SQL {#sql-stores}

Os stores SQL (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`) usam
as tabelas dos stores PDO do PHP, então uma aplicação PHP e uma
aplicação Node podem compartilhar o mesmo banco de dados. O SQLite já vem
embutido:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` ainda é experimental: o Node 22 e o 24 exibem um
`ExperimentalWarning` na primeira vez que ele é carregado (apenas quando
você abre uma `NodeSqliteConnection`). Suas chamadas são síncronas, então,
enquanto uma instrução aguarda o lock de outro processo (no máximo 60 s
por padrão, como no PDO do PHP), todo o event loop aguarda junto. Um
processo por arquivo de banco de dados não é problema; para vários
processos no mesmo arquivo, defina um `timeout` curto
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) e o WAL
(`PRAGMA journal_mode = WAL`), ou use MySQL ou PostgreSQL.

Em `db.atomically(async (tx) => ...)`, envie todas as instruções por meio
de `tx` (e de stores construídos sobre `tx`): stores
construídos sobre `db` não participam da transação. Em um pool, eles são executados
fora dela; em `NodeSqliteConnection`, são rejeitados, já que esperariam
por ela para sempre.

Os tipos de `NodeSqliteConnection` descrevem apenas a parte de
`DatabaseSync` que ela usa, então as declarações do pacote não exigem
nenhuma versão específica de `@types/node`.

MySQL e PostgreSQL precisam de uma `SqlConnection`: algumas linhas sobre o
driver que você já usa. As instruções chegam com placeholders `?`, e
`transaction()` precisa executar todas as instruções do seu callback em
uma única conexão.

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

Sem um banco de dados, `CacheCounterStore` mantém os contadores dos
filtros em qualquer `Cache`: `MapCache` em um único processo, `FileCache`
em um diretório compartilhado pelos processos de um mesmo host, ou um
adaptador sobre Redis ou Memcached. `FileCache.clear()` apaga apenas os
arquivos que o `FileCache` grava, então o diretório pode ser compartilhado
com outros arquivos.

A CI executa os testes de contrato dos stores em servidores reais
de MySQL 8.4 e PostgreSQL 17 por meio dos adaptadores `mysql2` e `pg`
acima, copiados desta página exatamente como estão escritos. Para
executá-los no seu próprio servidor, instale `mysql2` ou `pg` e defina
`SHIELDON_TEST_MYSQL_URL` ou `SHIELDON_TEST_PGSQL_URL` com uma URL de
conexão (o adaptador acima passa a rodar sobre ela), ou aponte
`SHIELDON_TEST_MYSQL_ADAPTER` ou `SHIELDON_TEST_PGSQL_ADAPTER` para um
módulo cujo export padrão abra uma conexão sua. Sem nenhum dos dois, os
testes rodam apenas no SQLite.

## Vários processos e servidores {#several-processes-and-servers}

Todo processo que atende requisições precisa compartilhar o store
de regras e o store de contadores: um contador mantido na memória
de um único processo permite que um cliente envie o seu limite a cada
processo. Use os stores SQL, ou `CacheCounterStore` sobre um cache
que todos os processos compartilhem. Veja
[Executando em vários servidores](several-servers.md) para saber o que
fica onde.

## Veja também {#see-also}

- [Configuração](configuration.md#run-time-settings): o store de configurações.
- [Executando em vários servidores](several-servers.md).

# Хранилище

[Вся документация](README.md)

Файрвол хранит три вида данных: сохранённые правила (блокировки и разрешения),
счётчики фильтров и, по желанию, журналы, настройки времени выполнения и
состояние синхронизации с периферией. Каждый вид скрыт за контрактом
(`RuleRepository`, `CounterStore`, `LogRepository`, `SettingsRepository`,
`EdgeStateRepository`), у которого есть реализация в памяти для тестов и
одного процесса, SQL-реализации, а для счётчиков — любой кеш. На этой
странице описаны SQL-хранилища на SQLite, MySQL и PostgreSQL, транзакции и
кеши.

## SQL-хранилища {#sql-stores}

SQL-хранилища (`SqlRuleRepository`, `SqlLogRepository`,
`SqlSettingsRepository`, `SqlCounterStore`, `SqlEdgeStateRepository`)
используют те же таблицы, что и PDO-хранилища PHP, поэтому приложение на PHP
и приложение на Node могут работать с одной базой данных. Поддержка SQLite
встроена:

```ts
import { Database, NodeSqliteConnection, SqlRuleRepository, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy
const rules = new SqlRuleRepository(db);
```

`node:sqlite` всё ещё экспериментальный: Node 22 и 24 выводят
`ExperimentalWarning` при первой загрузке модуля (только когда вы открываете
`NodeSqliteConnection`). Его вызовы синхронные, поэтому, пока SQL-запрос ждёт
блокировку другого процесса (по умолчанию не более 60 с, как в PDO в PHP),
вместе с ним ждёт и весь цикл событий. Один процесс на файл базы данных —
нормально; для нескольких процессов на одном файле задайте короткий `timeout`
(`NodeSqliteConnection.open(file, { timeout: 2000 })`) и WAL
(`PRAGMA journal_mode = WAL`) или используйте MySQL или PostgreSQL.

Внутри `db.atomically(async (tx) => ...)` отправляйте каждый запрос через
`tx` (и через хранилища, построенные на `tx`): хранилища, построенные на
`db`, к транзакции не присоединяются. На пуле соединений они выполняются вне
её; на `NodeSqliteConnection` они отклоняются, поскольку ждали бы её
бесконечно.

Типы `NodeSqliteConnection` описывают только используемую им часть
`DatabaseSync`, поэтому объявления пакета не требуют какой-то определённой
версии `@types/node`.

Для MySQL и PostgreSQL нужен `SqlConnection`: несколько строк поверх уже
используемого вами драйвера. Запросы приходят с плейсхолдерами `?`, а
`transaction()` должен выполнять все запросы своего колбэка на одном
соединении.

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

## Кеши {#caches}

Без базы данных `CacheCounterStore` хранит счётчики фильтров в любом `Cache`:
`MapCache` — в одном процессе, `FileCache` — в каталоге, общем для процессов
одного хоста, или адаптер поверх Redis или Memcached. `FileCache.clear()`
удаляет только файлы, которые записывает сам `FileCache`, поэтому каталог
можно делить с другими файлами.

CI запускает контрактные тесты хранилищ на настоящих серверах MySQL 8.4 и
PostgreSQL 17 через приведённые выше адаптеры `mysql2` и `pg`, взятые с этой
страницы в точности как написано. Чтобы запустить их на своём сервере,
установите `mysql2` или `pg` и задайте в `SHIELDON_TEST_MYSQL_URL` или
`SHIELDON_TEST_PGSQL_URL` URL подключения (тогда на нём выполняется адаптер
выше) либо укажите в `SHIELDON_TEST_MYSQL_ADAPTER` или
`SHIELDON_TEST_PGSQL_ADAPTER` модуль, экспорт по умолчанию которого открывает
ваше собственное соединение. Без этих переменных тесты выполняются только на
SQLite.

## Несколько процессов и серверов {#several-processes-and-servers}

Все процессы, обслуживающие запросы, должны использовать общее хранилище
правил и общее хранилище счётчиков: счётчик, хранящийся в памяти одного
процесса, позволяет клиенту отправить свой лимит запросов в каждый процесс.
Используйте SQL-хранилища или `CacheCounterStore` поверх кеша, общего для всех
процессов. О том, что где хранится, см.
[Работа на нескольких серверах](several-servers.md).

## См. также {#see-also}

- [Конфигурация](configuration.md#run-time-settings): хранилище настроек.
- [Работа на нескольких серверах](several-servers.md).

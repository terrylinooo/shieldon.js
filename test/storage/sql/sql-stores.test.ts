import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Timestamp } from '../../../src/clock/timestamp.js';
import { Action } from '../../../src/enums/action.js';
import { Dialect, dialectQuote } from '../../../src/enums/dialect.js';
import { Reason } from '../../../src/enums/reason.js';
import { RuleType } from '../../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { LogQuery } from '../../../src/logs/log-query.js';
import { Rule } from '../../../src/rules/rule.js';
import { sha256Hex } from '../../../src/support/crypto.js';
import { Database } from '../../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../../src/storage/sql/node-sqlite-connection.js';
import { SqlComponentRepository } from '../../../src/storage/sql/sql-component-repository.js';
import { SqlCounterStore } from '../../../src/storage/sql/sql-counter-store.js';
import { SqlLogRepository } from '../../../src/storage/sql/sql-log-repository.js';
import { SqlRuleRepository } from '../../../src/storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../../../src/storage/sql/sql-schema.js';
import { SqlEdgeStateRepository } from '../../../src/storage/sql/sql-edge-state-repository.js';
import { SqlSettingsRepository } from '../../../src/storage/sql/sql-settings-repository.js';
import { componentRepositoryContract, sampleComponent } from '../../contracts/component-repository-contract.js';
import { counterStoreContract } from '../../contracts/counter-store-contract.js';
import { logRepositoryContract } from '../../contracts/log-repository-contract.js';
import { ruleRepositoryContract } from '../../contracts/rule-repository-contract.js';
import { edgeStateRepositoryContract } from '../../contracts/edge-state-repository-contract.js';
import { settingsRepositoryContract } from '../../contracts/settings-repository-contract.js';
import { RecordingConnection } from '../../fakes/recording-connection.js';
import { TestDatabases, type TestConnection } from '../../fakes/test-databases.js';

/** A database file that two connections can share, and its clean-up. */
function sharedFile(dialect: string): { connect: () => Promise<TestConnection>; remove: () => Promise<void> } {
  // An in-memory SQLite database belongs to one connection, so SQLite
  // shares a file here.
  const file = dialect === 'sqlite' ? join(tmpdir(), `shieldon-${randomBytes(6).toString('hex')}.sqlite`) : null;
  const connections: TestConnection[] = [];

  return {
    connect: async () => {
      const connection =
        file === null ? await TestDatabases.connection(dialect) : await NodeSqliteConnection.open(file);

      if (connection === null) {
        throw new Error(TestDatabases.skipReason(dialect));
      }

      connections.push(connection);

      return connection;
    },
    remove: async () => {
      for (const connection of connections) {
        await connection.close?.();
      }

      if (file !== null) {
        await rm(file, { force: true });
      }
    },
  };
}

for (const dialect of TestDatabases.DIALECTS) {
  describe.skipIf(!TestDatabases.available(dialect))(dialect, () => {
    let db: Database;
    let clock: FrozenClock;
    let store: SqlCounterStore;
    let rules: SqlRuleRepository;
    let logs: SqlLogRepository;
    let settings: SqlSettingsRepository;
    let edgeState: SqlEdgeStateRepository;
    let components: SqlComponentRepository;

    beforeEach(async () => {
      const created = await TestDatabases.create(dialect);

      if (created === null) {
        throw new Error(TestDatabases.skipReason(dialect));
      }

      db = created;
      clock = new FrozenClock(1_700_000_000);
      store = new SqlCounterStore(db, clock);
      rules = new SqlRuleRepository(db, clock);
      logs = new SqlLogRepository(db);
      settings = new SqlSettingsRepository(db);
      edgeState = new SqlEdgeStateRepository(db);
      components = new SqlComponentRepository(db, clock);
    });

    afterEach(async () => {
      await new SqlSchema(db).drop();
      await (db.connection as TestConnection).close?.();
    });

    describe('counters', () => {
      counterStoreContract(() => ({ store, clock }));
    });

    describe('rules', () => {
      ruleRepositoryContract(() => ({ rules, clock }));
    });

    describe('logs', () => {
      logRepositoryContract(() => ({ logs }));
    });

    describe('edge state', () => {
      edgeStateRepositoryContract(() => ({ edgeState }));
    });

    describe('settings', () => {
      settingsRepositoryContract(() => ({ settings }));
    });

    describe('components', () => {
      componentRepositoryContract(() => ({ components }));
    });

    it('stores components with their times, and builds each row once per version', async () => {
      const added = await components.add(sampleComponent('a'));
      const [row] = await db.all(`SELECT created_at, updated_at FROM ${db.table('components')}`);

      expect(Number(row?.['created_at'])).toBe(1_700_000_000);
      expect(Number(row?.['updated_at'])).toBe(1_700_000_000);

      const first = await components.find(added.id ?? 0);
      expect(await components.find(added.id ?? 0)).toBe(first);

      await components.update(sampleComponent('b', added.id ?? 0));
      expect(await components.find(added.id ?? 0)).not.toBe(first);
    });

    it('sees a component another connection stored, from its next read', async () => {
      const other = new SqlComponentRepository(new Database(db.connection, db.prefix), clock);
      const before = await other.version();
      const added = await components.add(sampleComponent('shared'));

      expect(await other.version()).not.toBe(before);
      expect((await other.find(added.id ?? 0))?.name).toBe('shared');
    });

    it('refuses a component row that does not fit when asked for it, and surveys it instead', async () => {
      const good = await components.add(sampleComponent('good'));
      const table = db.table('components');
      const quote = (column: string): string => dialectQuote(db.dialect, column);

      await db.run(
        `INSERT INTO ${table} (${['name', 'description', 'match', 'action', 'conditions', 'created_at', 'updated_at'].map(quote).join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['broken', '', 'some', 'deny', '{"cut off', 1, 1],
      );
      const [[fitting], broken] = await components.survey();
      const [brokenId] = [...broken.keys()];

      expect(fitting?.id).toBe(good.id);
      expect(broken.get(brokenId ?? 0)).toMatch(/^Component \d+ in the components table does not fit: /);
      await expect(components.all()).rejects.toThrow(/in the components table does not fit/);
      await expect(components.find(brokenId ?? 0)).rejects.toThrow(/does not fit/);
      expect((await components.only([good.id ?? 0])).map((item) => item.name)).toEqual(['good']);
      expect(await components.count()).toBe(2);
      expect(await components.delete(brokenId ?? 0)).toBe(true);
    });

    it('reads a stored setting that is not valid JSON as null', async () => {
      await db.run(`INSERT INTO ${db.table('settings')} (name, value) VALUES (?, ?)`, ['broken', '{"cut off']);

      expect(await settings.get('broken', 'default')).toBeNull();
      expect(await settings.all()).toEqual(new Map([['broken', null]]));
    });

    it('creates its tables idempotently', async () => {
      await rules.save(Rule.allow('192.0.2.1', clock.now()));

      await new SqlSchema(db).create();

      expect(await rules.count()).toBe(1);
    });

    it('adds an index a newer version brings to a table there is', async () => {
      const index = db.name('rules', '_type_reason_created_at_index');
      await db.run(
        dialect === 'mysql'
          ? `DROP INDEX ${dialectQuote(db.dialect, index)} ON ${db.table('rules')}`
          : `DROP INDEX ${dialectQuote(db.dialect, index)}`,
      );

      await new SqlSchema(db).create();
      await new SqlSchema(db).create();

      const count =
        dialect === 'mysql'
          ? await db.value(
              'SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND index_name = ?',
              [index],
            )
          : dialect === 'pgsql'
            ? await db.value('SELECT COUNT(*) FROM pg_indexes WHERE indexname = ?', [index])
            : await db.value("SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = ?", [index]);

      expect(Number(count)).toBeGreaterThan(0);
    });

    it('stores pool members as hashes, never as given', async () => {
      await store.touch('p', 'secret-session-id', 60);

      const members = (await db.all(`SELECT member FROM ${db.table('pool_members')}`)).map((row) => row['member']);

      expect(members).toEqual([sha256Hex('secret-session-id')]);
    });

    it('prunes expired counters and pool members', async () => {
      await store.increment('short', 10);
      await store.increment('long', 100);
      await store.touch('p', 'alice', 10);
      await store.touch('p', 'bob', 100);
      clock.advance(10);

      expect(await store.prune()).toBe(1);

      clock.advance(1);

      expect(await store.prune()).toBe(1);
      expect(await store.get('long')).toBe(1);
      expect(await store.touch('p', 'bob', 100)).toBe(1);
    });

    it('counts each increment once across connections', async () => {
      const shared = sharedFile(dialect);

      try {
        const first = new Database(await shared.connect(), db.prefix);
        await new SqlSchema(first).create();
        const one = new SqlCounterStore(first, clock);
        const two = new SqlCounterStore(new Database(await shared.connect(), db.prefix), clock);

        for (let i = 1; i <= 10; i++) {
          expect(await (i % 2 === 0 ? one : two).increment('shared', 60)).toBe(i);
        }

        expect(await two.touch('p', 'alice', 60)).toBe(1);
        expect(await one.touch('p', 'bob', 60)).toBe(2);
        expect(await two.touch('p', 'alice', 60)).toBe(1);
      } finally {
        await shared.remove();
      }
    });

    it('counts each attempt once across connections', async () => {
      const shared = sharedFile(dialect);

      try {
        const first = new Database(await shared.connect(), db.prefix);
        await new SqlSchema(first).create();
        const one = new SqlRuleRepository(first, clock);
        const two = new SqlRuleRepository(new Database(await shared.connect(), db.prefix), clock);
        const now = clock.now();
        await one.save(
          Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, Timestamp.at(Timestamp.of(now) + 3600)),
        );

        for (let i = 1; i <= 10; i++) {
          expect(await (i % 2 === 0 ? one : two).recordAttempt('192.0.2.1', 5, 1800)).toBe(i);
        }

        expect((await one.find('192.0.2.1'))?.attempts).toBe(10);
      } finally {
        await shared.remove();
      }
    });

    it('serves concurrent requests, each increment counted once', async () => {
      const counts = await Promise.all(Array.from({ length: 20 }, () => store.increment('busy', 60)));

      expect([...counts].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    });
  });
}

describe('the MySQL and PostgreSQL statements', () => {
  const clock = new FrozenClock(1_700_000_000);

  function stores(driver: Dialect): { connection: RecordingConnection; db: Database } {
    const connection = new RecordingConnection(driver);

    return { connection, db: new Database(connection, 'app_') };
  }

  it('counts on MySQL through LAST_INSERT_ID() on the connection of one transaction', async () => {
    const { connection, db } = stores(Dialect.MySql);
    connection.answers.set('LAST_INSERT_ID()', [{ 'LAST_INSERT_ID()': '7' }]);

    expect(await new SqlCounterStore(db, clock).increment('k', 60)).toBe(7);
    expect(connection.statements.map(({ params, tx }) => [params, tx])).toEqual([
      [['k', 1_700_000_060, 1_700_000_000, 1_700_000_000], true],
      [[], true],
    ]);
    expect(connection.sql()).toContain(
      'INSERT INTO `app_counters` (name, value, expires_at) VALUES (?, LAST_INSERT_ID(1), ?) ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(IF(expires_at <= ?, 1, value + 1)), expires_at = IF(expires_at <= ?, VALUES(expires_at), expires_at)',
    );
  });

  it('counts on PostgreSQL with RETURNING, in one statement', async () => {
    const { connection, db } = stores(Dialect.PostgreSql);
    connection.answers.set('RETURNING value', [{ value: '3' }]);
    connection.answers.set('RETURNING attempts', [{ attempts: 2 }]);

    expect(await new SqlCounterStore(db, clock).increment('k', 60)).toBe(3);
    expect(await new SqlRuleRepository(db, clock).recordAttempt('192.0.2.1', 5, 1800)).toBe(2);
    expect(connection.statements.map(({ tx }) => tx)).toEqual([false, false]);
    expect(connection.sql()).toContain(
      'ON CONFLICT (name) DO UPDATE SET value = CASE WHEN "app_counters".expires_at <= ? THEN 1 ELSE "app_counters".value + 1 END',
    );
    expect(connection.sql()).toContain('WHERE ip = ? AND (expires_at IS NULL OR expires_at > ?) RETURNING attempts');
  });

  it('adds a component on PostgreSQL with RETURNING id, in one statement', async () => {
    const { connection, db } = stores(Dialect.PostgreSql);
    connection.answers.set('RETURNING id', [{ id: '9' }]);

    const added = await new SqlComponentRepository(db, clock).add(sampleComponent('pg'));

    expect(added.id).toBe(9);
    expect(connection.statements.map(({ tx }) => tx)).toEqual([false]);
    expect(connection.sql()).toContain('"created_at", "updated_at") VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id');
  });

  it('reads the rows PostgreSQL gives as text', async () => {
    const { connection, db } = stores(Dialect.PostgreSql);
    connection.answers.set('FROM "app_logs"', [
      {
        id: '12',
        ip: '192.0.2.1',
        action: 'deny',
        reason: null,
        detail: null,
        method: 'GET',
        path: '/',
        user_agent: '',
        occurred_at: '1700000000',
      },
    ]);
    connection.answers.set('FROM "app_rules"', [
      {
        ip: '192.0.2.1',
        type: 'deny',
        reason: 'manual_ban',
        created_at: '1700000000',
        expires_at: null,
        attempts: '2',
        last_attempt_at: '1700000001',
      },
    ]);

    const [entry] = await new SqlLogRepository(db).query(new LogQuery());
    const rule = await new SqlRuleRepository(db, clock).find('192.0.2.1');

    expect(entry?.id).toBe(12);
    expect(entry?.action).toBe(Action.Deny);
    expect(entry?.occurredAt).toEqual(Timestamp.at(1_700_000_000));
    expect(rule).toEqual(
      new Rule(
        '192.0.2.1',
        RuleType.Deny,
        Reason.ManualBan,
        Timestamp.at(1_700_000_000),
        null,
        2,
        Timestamp.at(1_700_000_001),
      ),
    );
  });

  it('refuses a look-alike query whose limit or offset is not a whole number, before any SQL', async () => {
    const { connection, db } = stores(Dialect.Sqlite);
    const logs = new SqlLogRepository(db);

    const cases: [Record<string, unknown>, new (...args: never[]) => Error][] = [
      [{ limit: '1; DROP TABLE x', offset: 0 }, TypeError],
      [{ limit: 10, offset: '0 --' }, TypeError],
      [{ limit: 0, offset: 0 }, InvalidArgumentError],
    ];

    for (const [paging, error] of cases) {
      const query = Object.assign(Object.create(LogQuery.prototype) as object, new LogQuery(), paging) as LogQuery;

      await expect(logs.query(query)).rejects.toThrow(error);
    }

    expect(connection.statements).toEqual([]);
  });

  it('refuses a stored value no enum case has', async () => {
    const { connection, db } = stores(Dialect.Sqlite);
    connection.answers.set('FROM "app_logs"', [{ id: 1, ip: '192.0.2.1', action: 'explode', occurred_at: 0 }]);

    await expect(new SqlLogRepository(db).query(new LogQuery())).rejects.toThrow(
      new RangeError('"explode" is not a valid backing value for enum Action'),
    );
  });

  it('adds the indexes a MySQL table lacks, and only those', async () => {
    const { connection, db } = stores(Dialect.MySql);
    connection.answers.set('information_schema', [{ 'COUNT(*)': 1 }]);
    await new SqlSchema(db).create();

    expect(connection.sql()).not.toContain('CREATE INDEX');

    const missing = stores(Dialect.MySql);
    missing.connection.answers.set('information_schema', [{ 'COUNT(*)': 0 }]);
    await new SqlSchema(missing.db).create();
    const sql = missing.connection.sql();

    expect(sql).toContain('CREATE INDEX `app_rules_type_created_at_index` ON `app_rules` (type, created_at)');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX `app_pool_members_pool_member_unique` ON `app_pool_members` (pool, member)',
    );
    expect(missing.connection.statements.find((s) => s.sql.includes('information_schema'))?.params).toEqual([
      'app_rules',
      'app_rules_type_created_at_index',
    ]);
  });

  it('upserts rules, settings and pool members with ON DUPLICATE KEY UPDATE on MySQL', async () => {
    const { connection, db } = stores(Dialect.MySql);
    await new SqlRuleRepository(db, clock).save(Rule.allow('192.0.2.1', clock.now()));
    await new SqlSettingsRepository(db).put(new Map([['a', 1]]));
    await new SqlCounterStore(db, clock).touch('p', 'm', 60);

    expect(connection.sql()).toContain(
      'INSERT INTO `app_rules` (ip, type, reason, created_at, expires_at, attempts, last_attempt_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE type = VALUES(type), reason = VALUES(reason)',
    );
    expect(connection.sql()).toContain(
      'INSERT INTO `app_settings` (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
    );
    expect(connection.sql()).toContain(
      'ON DUPLICATE KEY UPDATE seen_at = VALUES(seen_at), expires_at = VALUES(expires_at)',
    );
  });

  it('hashes keys and pool names longer than a column', async () => {
    const { connection, db } = stores(Dialect.Sqlite);
    const long = 'k'.repeat(192);
    await new SqlCounterStore(db, clock).get(long);
    await new SqlCounterStore(db, clock).get('k'.repeat(191));

    expect(connection.statements.map((s) => s.params[0])).toEqual([`sha256:${sha256Hex(long)}`, 'k'.repeat(191)]);
  });

  it('runs on the system clock by default', async () => {
    const { connection, db } = stores(Dialect.Sqlite);
    await new SqlCounterStore(db).get('k');
    await new SqlRuleRepository(db).count();
    const now = Timestamp.of(new Date());

    for (const statement of connection.statements) {
      expect(Math.abs(Number(statement.params.at(-1)) - now)).toBeLessThan(5);
    }
  });
});

describe('the documented MySQL and PostgreSQL adapters', () => {
  it.each([
    ['mysql', "import mysql from 'mysql2/promise';", 'process.env.SHIELDON_TEST_MYSQL_URL'],
    ['pgsql', "import pg from 'pg';", 'process.env.SHIELDON_TEST_PGSQL_URL'],
  ])('are taken from docs/storage.md as written, on a pool of their own (%s)', (dialect, driver, url) => {
    const module = TestDatabases.documentedAdapter(dialect);

    expect(module.startsWith(`${driver}\nimport type { SqlConnection, SqlExecutor } from 'shieldon';\n`)).toBe(true);
    expect(module).toContain(url);
    expect(module).not.toContain('DATABASE_URL');
    expect(module).toContain('\nexport default async () => {\n');
    expect(module).toContain('  const connection: SqlConnection = {\n');
    expect(module.endsWith('  return { ...connection, close: () => pool.end() };\n};\n')).toBe(true);
  });

  it('knows no adapter for another dialect', () => {
    expect(() => TestDatabases.documentedAdapter('sqlite')).toThrow('No documented adapter for sqlite.');
  });
});

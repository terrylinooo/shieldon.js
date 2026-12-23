/*
 * The panel's stores, each against the same contract: in memory, and in
 * SQL on SQLite (and MySQL and PostgreSQL when configured, as the SQL
 * stores of the firewall: test/fakes/test-databases.ts).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Permissions } from '../../src/access/permissions.js';
import type { AccountStore, NewAccount } from '../../src/panel/account-store.js';
import type { SessionStore } from '../../src/panel/session-store.js';
import type { TwoFactorPolicyStore } from '../../src/panel/two-factor-policy-store.js';
import { Dialect } from '../../src/enums/dialect.js';
import { Role, roleGrant, rolePreset } from '../../src/enums/role.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { CacheSessionStore } from '../../src/panel/cache-session-store.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { sha256Hex } from '../../src/support/crypto.js';
import { ArrayCache } from '../fakes/array-cache.js';
import { InMemorySessionStore } from '../../src/panel/in-memory-session-store.js';
import { InMemoryTwoFactorPolicyStore } from '../../src/panel/in-memory-two-factor-policy-store.js';
import { PanelSqlSchema } from '../../src/panel/panel-sql-schema.js';
import { SqlAccountStore } from '../../src/panel/sql-account-store.js';
import { SqlSessionStore } from '../../src/panel/sql-session-store.js';
import { SqlTwoFactorPolicyStore } from '../../src/panel/sql-two-factor-policy-store.js';
import { Database } from '../../src/storage/sql/database.js';
import { RecordingConnection } from '../fakes/recording-connection.js';
import { TestDatabases } from '../fakes/test-databases.js';

const NOW = 1_700_000_000;

function newAccount(username: string, role: Role = Role.Viewer): NewAccount {
  return { username, name: `${username} name`, passwordHash: `hash-of-${username}`, role, permissions: roleGrant(role) };
}

interface Stores {
  accounts: AccountStore;
  sessions: SessionStore;
  policy: TwoFactorPolicyStore;
  done: () => Promise<void>;
}

const backends: [string, () => Promise<Stores>][] = [
  [
    'in memory',
    () =>
      Promise.resolve({
        accounts: new InMemoryAccountStore(),
        sessions: new InMemorySessionStore(),
        policy: new InMemoryTwoFactorPolicyStore(),
        done: () => Promise.resolve(),
      }),
  ],
  ...TestDatabases.DIALECTS.filter((dialect) => TestDatabases.available(dialect)).map(
    (dialect) =>
      [
        `SQL on ${dialect}`,
        async (): Promise<Stores> => {
          const connection = await TestDatabases.connection(dialect);

          if (connection === null) {
            throw new Error(TestDatabases.skipReason(dialect));
          }

          const db = new Database(connection, TestDatabases.prefix());
          await new PanelSqlSchema(db).create();
          // Again: every statement is idempotent.
          await new PanelSqlSchema(db).create();

          return {
            accounts: new SqlAccountStore(db),
            sessions: new SqlSessionStore(db, { pruneOdds: 1 }),
            policy: new SqlTwoFactorPolicyStore(db),
            done: async () => {
              await new PanelSqlSchema(db).drop();
              await connection.close?.();
            },
          };
        },
      ] as [string, () => Promise<Stores>],
  ),
];

for (const [backend, open] of backends) {
  describe(backend, () => {
    let stores: Stores;

    beforeEach(async () => {
      stores = await open();
    });

    afterEach(async () => {
      await stores.done();
    });

    describe('accounts', () => {
      it('numbers new accounts from 1 and reads them back, by id and by username without case', async () => {
        const { accounts } = stores;

        expect(await accounts.insert(newAccount('Ada', Role.Owner), NOW)).toBe(1);
        expect(await accounts.insert(newAccount('vera'), NOW + 5)).toBe(2);

        const ada = await accounts.find(1);
        expect(ada).toMatchObject({
          id: 1,
          username: 'ada',
          name: 'Ada name',
          role: Role.Owner,
          twoFactor: false,
          lastLoginAt: null,
          lastLoginIp: null,
          createdAt: NOW,
        });
        expect(ada?.permissions.equals(Permissions.all())).toBe(true);
        expect((await accounts.findByUsername('ADA'))?.id).toBe(1);
        expect((await accounts.findByUsername('vera'))?.createdAt).toBe(NOW + 5);
        expect(await accounts.find(3)).toBeNull();
        expect(await accounts.findByUsername('nobody')).toBeNull();
      });

      it('lists the accounts by username and counts the Owners', async () => {
        const { accounts } = stores;
        await accounts.insert(newAccount('vera'), NOW);
        await accounts.insert(newAccount('ada', Role.Owner), NOW);
        await accounts.insert(newAccount('alan', Role.Admin), NOW);

        expect((await accounts.all()).map((account) => account.username)).toEqual(['ada', 'alan', 'vera']);
        expect(await accounts.owners()).toBe(1);

        await accounts.insert(newAccount('grace', Role.Owner), NOW);
        expect(await accounts.owners()).toBe(2);
      });

      it('keeps the permissions ticked, without the Owners own', async () => {
        const { accounts } = stores;
        const custom = Permissions.of(['rules:view', 'logs:view']);
        await accounts.insert({ ...newAccount('otto', Role.Operator), permissions: custom }, NOW);

        const otto = await accounts.find(1);
        expect(otto?.permissions.toArray()).toEqual(['rules:view', 'logs:view']);
        expect(otto?.isCustom()).toBe(true);
        expect(otto?.permissions.equals(rolePreset(Role.Operator))).toBe(false);
      });

      it('keeps the password hash apart, and changes it', async () => {
        const { accounts } = stores;
        await accounts.insert(newAccount('ada', Role.Owner), NOW);

        expect(await accounts.password(1)).toBe('hash-of-ada');
        await accounts.setPassword(1, 'a new hash', NOW + 60);
        expect(await accounts.password(1)).toBe('a new hash');
        expect(await accounts.password(2)).toBeNull();
        expect(JSON.stringify(await accounts.find(1))).not.toContain('hash');
      });

      it('keeps the second factor apart, and changes only the fields given', async () => {
        const { accounts } = stores;
        await accounts.insert(newAccount('ada', Role.Owner), NOW);
        const none = { secret: null, confirmedAt: null, recovery: [], lastStep: null };

        expect(await accounts.twoFactor(1)).toEqual(none);
        expect(await accounts.twoFactor(9)).toEqual(none);

        await accounts.setTwoFactor(1, { secret: 'sealed-secret' }, NOW);
        expect(await accounts.twoFactor(1)).toEqual({ ...none, secret: 'sealed-secret' });
        expect((await accounts.find(1))?.twoFactor).toBe(false);

        await accounts.setTwoFactor(1, { confirmedAt: NOW + 1, recovery: ['h1', 'h2'], lastStep: 7 }, NOW + 1);
        expect(await accounts.twoFactor(1)).toEqual({
          secret: 'sealed-secret',
          confirmedAt: NOW + 1,
          recovery: ['h1', 'h2'],
          lastStep: 7,
        });
        expect((await accounts.find(1))?.twoFactor).toBe(true);

        await accounts.setTwoFactor(1, { secret: null, confirmedAt: null, recovery: [], lastStep: null }, NOW + 2);
        expect(await accounts.twoFactor(1)).toEqual(none);
        expect((await accounts.find(1))?.twoFactor).toBe(false);
      });

      it('moves the last TOTP step only forward', async () => {
        const { accounts } = stores;
        await accounts.insert(newAccount('ada', Role.Owner), NOW);

        expect(await accounts.useStep(1, 10)).toBe(true);
        expect(await accounts.useStep(1, 10)).toBe(false);
        expect(await accounts.useStep(1, 9)).toBe(false);
        expect(await accounts.useStep(1, 11)).toBe(true);
        expect((await accounts.twoFactor(1)).lastStep).toBe(11);
        expect(await accounts.useStep(2, 11)).toBe(false);
      });

      it('swaps the recovery codes only when they are still the ones read', async () => {
        const { accounts } = stores;
        await accounts.insert(newAccount('ada', Role.Owner), NOW);

        expect(await accounts.swapRecovery(1, [], ['a', 'b'])).toBe(true);
        expect(await accounts.swapRecovery(1, ['a'], ['c'])).toBe(false);
        expect(await accounts.swapRecovery(1, ['b', 'a'], ['c'])).toBe(false);
        expect(await accounts.swapRecovery(1, ['a', 'b'], ['b'])).toBe(true);
        expect((await accounts.twoFactor(1)).recovery).toEqual(['b']);
        expect(await accounts.swapRecovery(2, [], ['x'])).toBe(false);
      });

      it('records the last sign-in', async () => {
        const { accounts } = stores;
        await accounts.insert(newAccount('ada', Role.Owner), NOW);
        await accounts.recordLogin(1, NOW + 30, '127.0.0.1');

        expect(await accounts.find(1)).toMatchObject({ lastLoginAt: NOW + 30, lastLoginIp: '127.0.0.1' });

        await accounts.recordLogin(1, NOW + 40, null);
        expect(await accounts.find(1)).toMatchObject({ lastLoginAt: NOW + 40, lastLoginIp: null });
        // An account that is not there: nothing happens.
        await accounts.recordLogin(5, NOW, '127.0.0.1');
        await accounts.setPassword(5, 'x', NOW);
        await accounts.setTwoFactor(5, { secret: 'x' }, NOW);
        expect(await accounts.all()).toHaveLength(1);
      });
    });

    describe('the two-factor policy', () => {
      it('requires it of no role at first, then of the roles put, once each and in the order of Role', async () => {
        const { policy } = stores;

        expect(await policy.roles()).toEqual([]);
        await policy.put([Role.Viewer, Role.Admin, Role.Viewer], NOW);
        expect(await policy.roles()).toEqual([Role.Admin, Role.Viewer]);
        await policy.put([], NOW + 1);
        expect(await policy.roles()).toEqual([]);
      });
    });

    describe('sessions', () => {
      const session = (key: string, accountId: number | null = null, lastSeenAt = NOW) => ({
        key,
        accountId,
        data: JSON.stringify({ csrf: `token-${key}` }),
        lastSeenAt,
      });

      it('reads a session back until it expires', async () => {
        const { sessions } = stores;
        await sessions.write(session('k1', 1), NOW + 1800);

        expect(await sessions.read('k1', NOW)).toEqual(session('k1', 1));
        expect(await sessions.read('k1', NOW + 1799)).toEqual(session('k1', 1));
        expect(await sessions.read('k1', NOW + 1800)).toBeNull();
        expect(await sessions.read('k2', NOW)).toBeNull();
      });

      it('replaces a session written again', async () => {
        const { sessions } = stores;
        await sessions.write(session('k1'), NOW + 1800);
        await sessions.write({ ...session('k1', 3, NOW + 60), data: '{"csrf":"new"}' }, NOW + 1860);

        expect(await sessions.read('k1', NOW + 1830)).toEqual({ ...session('k1', 3, NOW + 60), data: '{"csrf":"new"}' });
      });

      it('ends one session, or every session of an account but one', async () => {
        const { sessions } = stores;

        for (const [key, account] of [
          ['a', 1],
          ['b', 1],
          ['c', 1],
          ['d', 2],
          ['e', null],
        ] as const) {
          await sessions.write(session(key, account), NOW + 1800);
        }

        await sessions.destroy('e');
        await sessions.destroyForAccount(1, 'b');
        expect(await Promise.all(['a', 'b', 'c', 'd', 'e'].map(async (key) => (await sessions.read(key, NOW)) !== null))).toEqual([
          false,
          true,
          false,
          true,
          false,
        ]);

        await sessions.destroyForAccount(1);
        expect(await sessions.read('b', NOW)).toBeNull();
        expect(await sessions.read('d', NOW)).not.toBeNull();
      });

      it('drops the expired sessions as new ones are written', async () => {
        const { sessions } = stores;
        await sessions.write(session('old', null, NOW), NOW + 1800);
        await sessions.write(session('newer', null, NOW + 100), NOW + 1900);
        await sessions.write(session('latest', null, NOW + 1850), NOW + 3650);

        // Read at a time before they expired: only a write that came later dropped "old".
        expect(await sessions.read('old', NOW)).toBeNull();
        expect(await sessions.read('newer', NOW)).not.toBeNull();
        expect(await sessions.read('latest', NOW)).not.toBeNull();
      });
    });
  });
}

describe('InMemorySessionStore', () => {
  it('drops expired sessions from the oldest written, and only those', async () => {
    const store = new InMemorySessionStore();
    const write = (key: string, at: number) =>
      store.write({ key, accountId: null, data: '{}', lastSeenAt: at }, at + 100);

    await write('a', 0);
    await write('b', 50);
    await write('a', 60);
    expect(store.size).toBe(2);

    // "b" expired at 150, "a" (written again at 60) lives until 160.
    await write('c', 155);
    expect(store.size).toBe(2);
    expect(await store.read('a', 155)).not.toBeNull();
    expect(await store.read('b', 100)).toBeNull();
  });

  it('holds at most maxGuests guest sessions, dropping the oldest guests first and never a signed-in one', async () => {
    const store = new InMemorySessionStore({ maxGuests: 2 });
    const write = (key: string, accountId: number | null = null) =>
      store.write({ key, accountId, data: '{}', lastSeenAt: NOW }, NOW + 100);

    await write('signed-in', 1);
    await write('g1');
    await write('g2');
    await write('g3');
    expect(store.size).toBe(3);
    expect(await store.read('g1', NOW)).toBeNull();
    expect(await store.read('signed-in', NOW)).not.toBeNull();

    // A guest that signs in no longer counts, and one signed out counts again.
    await write('g2', 2);
    await write('g4');
    await write('g5');
    expect(await store.read('g3', NOW)).toBeNull();
    expect(await store.read('g2', NOW)).not.toBeNull();
    await write('g2');
    expect(await store.read('g4', NOW)).toBeNull();
    expect(store.size).toBe(3);

    await store.destroy('g5');
    await store.destroy('nothing');
    await store.destroyForAccount(1);
    await write('g6');
    expect(store.size).toBe(2);
    expect(await store.read('g2', NOW)).not.toBeNull();

    for (const maxGuests of [0, 1.5, -1, Number.NaN]) {
      expect(() => new InMemorySessionStore({ maxGuests })).toThrow(InvalidArgumentError);
    }
  });
});

describe('CacheSessionStore', () => {
  const session = (key: string, accountId: number | null = null, lastSeenAt = NOW) => ({
    key,
    accountId,
    data: JSON.stringify({ csrf: `token-${key}` }),
    lastSeenAt,
  });
  const sessionKey = (key: string): string => `shieldon.ps.${sha256Hex(key).slice(0, 40)}`;
  const indexKey = (id: number): string => `shieldon.pa.${sha256Hex(String(id)).slice(0, 40)}`;

  it('reads a session back until it expires, as long as the cache keeps it', async () => {
    const cache = new ArrayCache();
    const store = new CacheSessionStore(cache);
    await store.write(session('k1', 1), NOW + 1800);

    expect(cache.ttls.get(sessionKey('k1'))).toBe(1800);
    expect(await store.read('k1', NOW)).toEqual(session('k1', 1));
    expect(await store.read('k1', NOW + 1799)).toEqual(session('k1', 1));
    expect(await store.read('k1', NOW + 1800)).toBeNull();
    expect(await store.read('k2', NOW)).toBeNull();

    await store.write({ ...session('k1', 3, NOW + 60), data: '{"csrf":"new"}' }, NOW + 1860);
    expect(await store.read('k1', NOW + 1830)).toEqual({ ...session('k1', 3, NOW + 60), data: '{"csrf":"new"}' });

    // At least a second, whatever the times say.
    await store.write(session('k3', null, NOW), NOW);
    expect(cache.ttls.get(sessionKey('k3'))).toBe(1);
  });

  it('ends one session, or every session of an account but one, through its index', async () => {
    const cache = new ArrayCache();
    const store = new CacheSessionStore(cache, { clock: new FrozenClock(NOW) });

    for (const [key, account] of [
      ['a', 1],
      ['b', 1],
      ['c', 1],
      ['d', 2],
      ['e', null],
    ] as const) {
      await store.write(session(key, account), NOW + 1800);
    }

    expect(cache.values.get(indexKey(1))).toEqual({ a: NOW + 1800, b: NOW + 1800, c: NOW + 1800 });
    await store.destroy('e');
    await store.destroyForAccount(1, 'b');
    expect(await Promise.all(['a', 'b', 'c', 'd', 'e'].map(async (key) => (await store.read(key, NOW)) !== null))).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
    expect(cache.values.get(indexKey(1))).toEqual({ b: NOW + 1800 });
    expect(cache.ttls.get(indexKey(1))).toBe(1800);

    await store.destroyForAccount(1);
    expect(await store.read('b', NOW)).toBeNull();
    expect(cache.values.has(indexKey(1))).toBe(false);
    expect(await store.read('d', NOW)).not.toBeNull();
    // An account without sessions.
    await store.destroyForAccount(9);
  });

  it("drops expired sessions from the index, and spares a session that changed hands", async () => {
    const cache = new ArrayCache();
    const store = new CacheSessionStore(cache, { prefix: 'app.' });
    await store.write(session('old', 1, NOW), NOW + 1800);
    await store.write(session('newer', 1, NOW + 1900), NOW + 3700);

    expect(cache.values.get(`app.pa.${sha256Hex('1').slice(0, 40)}`)).toEqual({ newer: NOW + 3700 });

    // "shared" was account 1's, then account 2's: ending account 1's sessions leaves it.
    await store.write(session('shared', 1, NOW + 1900), NOW + 3700);
    await store.write(session('shared', 2, NOW + 1901), NOW + 3701);
    await store.destroyForAccount(1);
    expect(await store.read('shared', NOW + 1902)).toEqual(session('shared', 2, NOW + 1901));
    expect(await store.read('newer', NOW + 1902)).toBeNull();
  });

  it("reads another program's values, or damaged ones, as no session and no index", async () => {
    const cache = new ArrayCache();
    const store = new CacheSessionStore(cache);

    for (const value of [
      'text',
      [1, 2],
      null,
      { key: 'k', accountId: 'x', data: '{}', lastSeenAt: NOW, expiresAt: NOW + 10 },
      { key: 'k', accountId: null, data: 1, lastSeenAt: NOW, expiresAt: NOW + 10 },
      { key: 'k', accountId: null, data: '{}', lastSeenAt: 'now', expiresAt: NOW + 10 },
      { key: 'k', accountId: null, data: '{}', lastSeenAt: NOW, expiresAt: null },
      { key: 1, accountId: null, data: '{}', lastSeenAt: NOW, expiresAt: NOW + 10 },
      // Another session's entry under this key.
      { key: 'other', accountId: null, data: '{}', lastSeenAt: NOW, expiresAt: NOW + 10 },
    ]) {
      cache.values.set(sessionKey('k'), value);
      expect(await store.read('k', NOW), JSON.stringify(value)).toBeNull();
    }

    cache.values.set(indexKey(1), { a: 'soon', b: NOW + 10 });
    await store.write(session('c', 1), NOW + 1800);
    expect(cache.values.get(indexKey(1))).toEqual({ b: NOW + 10, c: NOW + 1800 });

    cache.values.set(indexKey(2), ['a']);
    await store.destroyForAccount(2);
    expect(cache.values.has(indexKey(2))).toBe(false);
  });

  it('refuses a prefix that is not up to 16 of [A-Za-z0-9_.]', () => {
    expect(() => new CacheSessionStore(new ArrayCache(), { prefix: 'a:b' })).toThrow(InvalidArgumentError);
    expect(() => new CacheSessionStore(new ArrayCache(), { prefix: 'x'.repeat(17) })).toThrow(
      'The cache key prefix must be up to 16 of [A-Za-z0-9_.]',
    );
    expect(new CacheSessionStore(new ArrayCache(), { prefix: '' })).toBeInstanceOf(CacheSessionStore);
  });
});

describe('SqlSessionStore', () => {
  it('prunes on one write in "pruneOdds", and refuses odds below 1', async () => {
    const connection = new RecordingConnection(Dialect.Sqlite);
    const db = new Database(connection, 'app_');
    const write = { key: 'k', accountId: null, data: '{}', lastSeenAt: NOW };

    await new SqlSessionStore(db, { pruneOdds: 1 }).write(write, NOW + 60);
    // Odds that never come up in a test run.
    await new SqlSessionStore(db, { pruneOdds: 2 ** 40 }).write(write, NOW + 60);
    expect(connection.statements.filter(({ sql }) => sql.startsWith('DELETE')).map(({ params }) => params)).toEqual([[NOW]]);

    for (const pruneOdds of [0, 1.5, -1]) {
      expect(() => new SqlSessionStore(db, { pruneOdds })).toThrow(InvalidArgumentError);
    }
  });

  it('reads a row PostgreSQL gives as text', async () => {
    const connection = new RecordingConnection(Dialect.PostgreSql);
    connection.answers.set('FROM "app_panel_sessions"', [{ id: 'k', account_id: '4', data: '{}', last_seen_at: String(NOW) }]);

    expect(await new SqlSessionStore(new Database(connection, 'app_')).read('k', NOW)).toEqual({
      key: 'k',
      accountId: 4,
      data: '{}',
      lastSeenAt: NOW,
    });
  });
});

describe('SqlTwoFactorPolicyStore', () => {
  it('reads a row it cannot parse, or roles it does not know, as no role', async () => {
    const connection = await TestDatabases.connection(Dialect.Sqlite);
    const db = new Database(connection ?? (null as never), '');
    await new PanelSqlSchema(db).create();
    const policy = new SqlTwoFactorPolicyStore(db);

    for (const [content, roles] of [
      ['not json', []],
      ['{"admin": true}', []],
      ['["admin", "root", 3]', [Role.Admin]],
    ] as const) {
      await db.run(`INSERT OR REPLACE INTO "panel_files" (name, type, content, updated_at) VALUES (?, ?, ?, ?)`, [
        'panel.two-factor-policy',
        'application/json',
        content,
        NOW,
      ]);
      expect(await policy.roles(), content).toEqual(roles);
    }

    await connection?.close?.();
  });
});

describe('InMemoryTwoFactorPolicyStore', () => {
  it('starts with the roles given', async () => {
    expect(await new InMemoryTwoFactorPolicyStore([Role.Owner, Role.Admin, Role.Owner]).roles()).toEqual([Role.Owner, Role.Admin]);
  });
});

describe('SqlAccountStore', () => {
  it('reads what another version wrote leniently: an unknown role is a Viewer, bad JSON no permission or code', async () => {
    const connection = new RecordingConnection(Dialect.PostgreSql);
    const db = new Database(connection, 'app_');
    connection.answers.set('two_factor_secret, two_factor_confirmed_at', [
      { two_factor_secret: null, two_factor_confirmed_at: null, two_factor_recovery_codes: 'not json', two_factor_last_step: '3' },
    ]);
    connection.answers.set('FROM "app_panel_users" WHERE id', [
      {
        id: '1',
        username: 'ada',
        name: 'Ada',
        role: 'superuser',
        permissions: '{"rules:view": true}',
        two_factor_confirmed_at: null,
        last_login_at: '1700000000',
        last_login_ip: '192.0.2.1',
        created_at: '1600000000',
      },
    ]);
    const store = new SqlAccountStore(db);
    const ada = await store.find(1);

    expect(ada).toMatchObject({ id: 1, role: Role.Viewer, lastLoginAt: NOW, lastLoginIp: '192.0.2.1', createdAt: 1_600_000_000 });
    expect(ada?.permissions.toArray()).toEqual([]);
    expect(await store.twoFactor(1)).toEqual({ secret: null, confirmedAt: null, recovery: [], lastStep: 3 });
  });

  it('inserts in one transaction and reads the id back by username', async () => {
    const connection = new RecordingConnection(Dialect.MySql);
    connection.answers.set('SELECT id FROM', [{ id: 12 }]);

    expect(await new SqlAccountStore(new Database(connection, 'app_')).insert(newAccount('Ada'), NOW)).toBe(12);
    expect(connection.statements.map(({ tx, params }) => [tx, params.at(0)])).toEqual([
      [true, 'ada'],
      [true, 'ada'],
    ]);
    expect(connection.sql()).toContain('INSERT INTO `app_panel_users`');
  });
});

describe('PanelSqlSchema', () => {
  it('writes MySQL tables with their indexes inline', () => {
    const statements = new PanelSqlSchema(new Database(new RecordingConnection(Dialect.MySql), 'app_')).statements();

    expect(statements).toHaveLength(4);
    expect(statements[0]).toContain('CREATE TABLE IF NOT EXISTS `app_panel_users`');
    expect(statements[0]).toContain('UNIQUE KEY `app_panel_users_username_unique` (username)');
    expect(statements[1]).toContain('id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY');
    expect(statements[1]).toContain('KEY `app_panel_sessions_expires_at_index` (expires_at)');
    expect(statements[2]).toContain('name VARCHAR(191) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY');
    expect(statements[2]).toContain('content MEDIUMTEXT NOT NULL');
    expect(statements[3]).toContain('id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY');
    expect(statements[3]).toContain('event VARCHAR(64) NOT NULL');
    expect(statements[3]).toContain('KEY `app_panel_audit_created_at_index` (created_at)');
    expect(statements.every((sql) => sql.endsWith('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin'))).toBe(true);
  });

  it('writes PostgreSQL tables with BIGINT times, a byte collation and separate indexes', () => {
    const statements = new PanelSqlSchema(new Database(new RecordingConnection(Dialect.PostgreSql), '')).statements();

    expect(statements).toHaveLength(8);
    expect(statements[0]).toContain('id BIGSERIAL PRIMARY KEY');
    expect(statements[0]).toContain('username VARCHAR(64) COLLATE "C" NOT NULL');
    expect(statements[0]).toContain('created_at BIGINT NOT NULL');
    expect(statements[1]).toBe('CREATE UNIQUE INDEX IF NOT EXISTS "panel_users_username_unique" ON "panel_users" (username)');
    expect(statements[4]).toBe('CREATE INDEX IF NOT EXISTS "panel_sessions_expires_at_index" ON "panel_sessions" (expires_at)');
    expect(statements[5]).toContain('name VARCHAR(191) COLLATE "C" NOT NULL PRIMARY KEY');
    expect(statements[5]).toContain('content TEXT NOT NULL');
    expect(statements[6]).toContain('id BIGSERIAL PRIMARY KEY');
    expect(statements[6]).toContain('actor_name VARCHAR(191) NOT NULL');
    expect(statements[7]).toBe('CREATE INDEX IF NOT EXISTS "panel_audit_created_at_index" ON "panel_audit" (created_at)');
  });
});

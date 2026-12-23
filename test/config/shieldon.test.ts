/*
 * Shieldon.create(): every driver combination that runs without a server
 * (memory, a SQLite file, the app's SQLite connection, the MySQL and
 * PostgreSQL SQL on recording connections, caches), and MySQL and
 * PostgreSQL themselves when configured (test/fakes/test-databases.ts).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { InvalidConfigError } from '../../src/config/invalid-config.js';
import { Shieldon, type ShieldonStores } from '../../src/config/shieldon.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import { LogQuery } from '../../src/logs/log-query.js';
import { Role, roleGrant } from '../../src/enums/role.js';
import { VisitorFactory } from '../../src/http/visitor-factory.js';
import { SqlComponentRepository } from '../../src/storage/sql/sql-component-repository.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { shieldonHandler } from '../../src/middleware/node-handler.js';
import { CacheSessionStore } from '../../src/panel/cache-session-store.js';
import { shieldonPanelHandler } from '../../src/panel/handlers.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { InMemorySessionStore } from '../../src/panel/in-memory-session-store.js';
import { InMemoryTwoFactorPolicyStore } from '../../src/panel/in-memory-two-factor-policy-store.js';
import { PanelSqlSchema } from '../../src/panel/panel-sql-schema.js';
import { SqlAccountStore } from '../../src/panel/sql-account-store.js';
import { SqlSessionStore } from '../../src/panel/sql-session-store.js';
import { SqlTwoFactorPolicyStore } from '../../src/panel/sql-two-factor-policy-store.js';
import { Rule } from '../../src/rules/rule.js';
import { CacheCounterStore } from '../../src/storage/cache/cache-counter-store.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryEdgeStateRepository } from '../../src/storage/in-memory-edge-state-repository.js';
import { InMemoryLogRepository } from '../../src/storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { MapCache } from '../../src/storage/map-cache.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';
import { SqlCounterStore } from '../../src/storage/sql/sql-counter-store.js';
import { SqlEdgeStateRepository } from '../../src/storage/sql/sql-edge-state-repository.js';
import { SqlLogRepository } from '../../src/storage/sql/sql-log-repository.js';
import { SqlRuleRepository } from '../../src/storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../../src/storage/sql/sql-schema.js';
import { SqlSettingsRepository } from '../../src/storage/sql/sql-settings-repository.js';
import { LoadedEdgeRanges } from '../../src/panel/edge-ranges-source.js';
import { FakeCaptcha } from '../fakes/fake-captcha.js';
import { RecordingConnection } from '../fakes/recording-connection.js';
import { TestDatabases } from '../fakes/test-databases.js';
import { closeServers, serve } from '../panel/support.js';

const NOW = 1_700_000_000;

const SECRET = 'a-secret-key-that-is-long-enough-0123456';

const TABLES = [
  'rules',
  'logs',
  'settings',
  'counters',
  'pool_members',
  'edge_syncs',
  'edge_entries',
  'components',
  'panel_users',
  'panel_sessions',
  'panel_files',
  'panel_audit',
];

let dir: string;
let clock: FrozenClock;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shieldon-create-'));
  clock = new FrozenClock(NOW);
});

afterEach(async () => {
  await closeServers();
  rmSync(dir, { recursive: true, force: true });
});

/** Writes through every store, then reads it all back through `read`'s stores. */
async function roundTrip(write: ShieldonStores, read: ShieldonStores = write): Promise<void> {
  const now = clock.now();

  await write.rules.save(Rule.deny('192.0.2.1', Reason.ManualBan, now));
  await write.logs.append(new LogEntry('192.0.2.9', Action.Deny, Reason.ManualBan, now));
  await write.settings.put(new Map<string, unknown>([['frequency.per_second', 3]]));
  expect(await write.counters.increment('k', 60)).toBe(1);
  const id = await write.accounts.insert(
    { username: 'ada', name: 'Ada', passwordHash: 'hash', role: Role.Owner, permissions: roleGrant(Role.Owner) },
    NOW,
  );
  await write.twoFactorPolicy.put([Role.Admin], NOW);
  await write.sessions.write({ key: 's1', accountId: id, data: '{}', lastSeenAt: NOW }, NOW + 1800);

  expect((await read.rules.find('192.0.2.1'))?.reason).toBe(Reason.ManualBan);
  expect(await read.settings.get('frequency.per_second')).toBe(3);
  expect(await read.counters.get('k')).toBe(1);
  expect((await read.accounts.findByUsername('ada'))?.id).toBe(id);
  expect(await read.twoFactorPolicy.roles()).toEqual([Role.Admin]);
  expect(await read.sessions.read('s1', NOW)).toEqual({ key: 's1', accountId: id, data: '{}', lastSeenAt: NOW });
  expect(await read.edgeState.syncs()).toEqual([]);
  expect(await read.logs.count(new LogQuery({ ip: '192.0.2.9' }))).toBe(1);
}

describe('Shieldon.create(), driver memory', () => {
  it('keeps every store in this process, and has no tables', async () => {
    const shieldon = await Shieldon.create({ database: { driver: 'memory' }, clock }, {});
    const { stores } = shieldon;

    expect(shieldon.database).toBeNull();
    expect(shieldon.clock).toBe(clock);
    expect(stores.rules).toBeInstanceOf(InMemoryRuleRepository);
    expect(stores.logs).toBeInstanceOf(InMemoryLogRepository);
    expect(stores.settings).toBeInstanceOf(InMemorySettingsRepository);
    expect(stores.edgeState).toBeInstanceOf(InMemoryEdgeStateRepository);
    expect(stores.counters).toBeInstanceOf(InMemoryCounterStore);
    expect(stores.accounts).toBeInstanceOf(InMemoryAccountStore);
    expect(stores.twoFactorPolicy).toBeInstanceOf(InMemoryTwoFactorPolicyStore);
    expect(stores.sessions).toBeInstanceOf(InMemorySessionStore);
    expect(Object.isFrozen(stores)).toBe(true);
    expect(shieldon.tables()).toEqual([]);

    await shieldon.migrate();
    await roundTrip(stores);
    await shieldon.close();
  });

  it('reads the environment by default, and keeps a cache for the counters and sessions', async () => {
    const saved = process.env['SHIELDON_DB_DRIVER'];
    process.env['SHIELDON_DB_DRIVER'] = 'memory';
    const cache = new MapCache({ clock });

    try {
      const shieldon = await Shieldon.create({
        counters: { driver: 'cache', cache },
        panel: { sessions: { driver: 'cache', cache } },
        clock,
      });

      expect(shieldon.drivers.database).toBe('memory');
      expect(shieldon.stores.counters).toBeInstanceOf(CacheCounterStore);
      expect(shieldon.stores.sessions).toBeInstanceOf(CacheSessionStore);
      await roundTrip(shieldon.stores);
    } finally {
      if (saved === undefined) {
        Reflect.deleteProperty(process.env, 'SHIELDON_DB_DRIVER');
      } else {
        process.env['SHIELDON_DB_DRIVER'] = saved;
      }
    }
  });

  it('shows no secret key or connection when logged or serialised, and says its drivers', async () => {
    const secretKey = 'a-secret-key-that-is-long-enough-0123456';
    const shieldon = await Shieldon.create({ database: { driver: 'memory' }, panel: { secretKey } }, {});

    expect(shieldon.drivers).toEqual({ database: 'memory', counters: 'memory', sessions: 'memory' });
    expect(inspect(shieldon, { depth: 10, showHidden: true })).not.toContain(secretKey);
    expect(JSON.stringify(shieldon)).not.toContain(secretKey);
    expect(shieldon.panelOptions().secretKey).toBe(secretKey);
  });

  it('lists the tables PanelSqlSchema owns, every one it creates', async () => {
    const shieldon = await Shieldon.create({ database: { path: join(dir, 'tables.sqlite') } }, {});
    const created = new PanelSqlSchema(shieldon.database as never)
      .statements()
      .flatMap((sql) => /^CREATE TABLE IF NOT EXISTS "?(\w+)"?/.exec(sql)?.[1] ?? []);

    expect(created).toEqual(PanelSqlSchema.TABLES.map((table) => `shieldon_${table}`));
    expect(shieldon.tables().slice(-PanelSqlSchema.TABLES.length)).toEqual(created);
    await shieldon.close();
  });

  it('refuses a configuration by the key at fault', async () => {
    await expect(Shieldon.create({ database: { driver: 'mysql' } }, {})).rejects.toThrow(
      'database.connection is required for driver mysql',
    );
    await expect(Shieldon.create(undefined, {})).rejects.toThrow(InvalidConfigError);
  });
});

describe('Shieldon.create(), driver sqlite', () => {
  it('opens the file, creates every table once or again, and keeps everything across a restart', async () => {
    const path = join(dir, 'shieldon.sqlite');
    const shieldon = await Shieldon.create({ database: { path }, clock }, {});
    const { stores } = shieldon;

    expect(shieldon.database?.prefix).toBe('shieldon_');
    expect(stores.rules).toBeInstanceOf(SqlRuleRepository);
    expect(stores.logs).toBeInstanceOf(SqlLogRepository);
    expect(stores.settings).toBeInstanceOf(SqlSettingsRepository);
    expect(stores.edgeState).toBeInstanceOf(SqlEdgeStateRepository);
    expect(stores.counters).toBeInstanceOf(SqlCounterStore);
    expect(stores.accounts).toBeInstanceOf(SqlAccountStore);
    expect(stores.twoFactorPolicy).toBeInstanceOf(SqlTwoFactorPolicyStore);
    expect(stores.sessions).toBeInstanceOf(SqlSessionStore);
    expect(shieldon.tables()).toEqual(TABLES.map((table) => `shieldon_${table}`));

    await shieldon.migrate();
    await shieldon.migrate();
    await roundTrip(stores);
    await shieldon.close();

    const again = await Shieldon.create({ database: { driver: 'sqlite', path }, clock }, {});
    expect((await again.stores.rules.find('192.0.2.1'))?.reason).toBe(Reason.ManualBan);
    expect(await again.stores.counters.get('k')).toBe(1);
    await again.close();
  });

  it('takes the prefix and the drivers from the environment', async () => {
    const path = join(dir, 'env.sqlite');
    const shieldon = await Shieldon.create(
      { clock },
      {
        SHIELDON_DB_DRIVER: 'sqlite',
        SHIELDON_DB_PATH: path,
        SHIELDON_DB_PREFIX: 'env_',
        SHIELDON_COUNTERS_DRIVER: 'memory',
        SHIELDON_PANEL_SESSIONS_DRIVER: 'memory',
      },
    );

    expect(shieldon.tables()[0]).toBe('env_rules');
    expect(shieldon.stores.counters).toBeInstanceOf(InMemoryCounterStore);
    expect(shieldon.stores.sessions).toBeInstanceOf(InMemorySessionStore);
    expect(shieldon.stores.rules).toBeInstanceOf(SqlRuleRepository);
    await shieldon.migrate();
    expect(
      await shieldon.database?.value("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name LIKE 'env_%'"),
    ).toBe(12);
    await shieldon.close();
  });

  it("runs on the app's own SQLite connection, and leaves it open", async () => {
    const connection = await NodeSqliteConnection.open();
    const shieldon = await Shieldon.create({ database: { connection, prefix: 'app_' }, clock }, {});

    await shieldon.migrate();
    await roundTrip(shieldon.stores);
    await shieldon.close();
    expect(await connection.all('SELECT COUNT(*) AS n FROM app_rules')).toEqual([{ n: 1 }]);
    await connection.close();
  });
});

describe('Shieldon.create(), drivers mysql and pgsql', () => {
  it.each([
    ['mysql', '`shieldon_rules`', '`shieldon_panel_files`'],
    ['pgsql', '"shieldon_rules"', '"shieldon_panel_files"'],
  ])("runs every store on the app's %s connection, and migrate() creates every table", async (driver, first, last) => {
    const connection = new RecordingConnection(driver);
    const shieldon = await Shieldon.create({ database: { driver: driver as 'mysql', connection } }, {});

    expect(shieldon.database?.dialect).toBe(driver);
    expect(shieldon.stores.rules).toBeInstanceOf(SqlRuleRepository);
    expect(shieldon.stores.sessions).toBeInstanceOf(SqlSessionStore);

    await shieldon.migrate();
    const sql = connection.sql();

    for (const table of TABLES) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${first.replace('rules', table)}`);
    }

    expect(sql).toContain(last);
    await shieldon.close();
  });

  for (const dialect of ['mysql', 'pgsql'].filter((name) => TestDatabases.available(name))) {
    it(`round-trips every store on a real ${dialect} server`, async () => {
      const connection = await TestDatabases.connection(dialect);

      if (connection === null) {
        throw new Error(TestDatabases.skipReason(dialect));
      }

      const shieldon = await Shieldon.create({ database: { connection, prefix: TestDatabases.prefix() }, clock }, {});
      const db = shieldon.database;

      try {
        await shieldon.migrate();
        await shieldon.migrate();
        await roundTrip(shieldon.stores);
      } finally {
        if (db !== null) {
          await new SqlSchema(db).drop();
          await new PanelSqlSchema(db).drop();
        }

        await shieldon.close();
        await connection.close?.();
      }
    });
  }
});

describe('what Shieldon builds over the stores', () => {
  it('a Firewall and the middleware pieces whose bans land in the configured rules', async () => {
    const path = join(dir, 'firewall.sqlite');
    const shieldon = await Shieldon.create(
      {
        database: { path },
        clock,
        stages: { rule_list: true, frequency: true },
        settings: { filters: { frequency: { per_second: 2 } } },
      },
      {},
    );
    await shieldon.migrate();
    const { rules, counters } = shieldon.stores;
    const captcha = new FakeCaptcha();
    const parts = shieldon.middleware({ banSeconds: 60, captcha });

    expect(parts.counters).toBe(counters);
    expect(parts.clock).toBe(clock);
    expect(parts.captcha).toBe(captcha);
    expect(parts.resolve).not.toBeNull();
    expect(shieldon.middleware()).toMatchObject({ captcha: null, resolve: null });

    const base = await serve(
      shieldonHandler({ ...parts, visitors: new VisitorFactory() }, (_req, res) => {
        res.end('Hello');
      }),
    );
    const statuses: number[] = [];

    for (let i = 0; i < 4; i++) {
      statuses.push((await fetch(`${base}/`)).status);
    }

    expect(statuses).toEqual([200, 200, 403, 403]);
    const ban = await rules.find('127.0.0.1');
    expect(ban?.expiresAt?.getTime()).toBe((NOW + 60) * 1000);
    await shieldon.close();
  });

  it('a Firewall without temporary bans, when told', async () => {
    const shieldon = await Shieldon.create(
      {
        database: { driver: 'memory' },
        clock,
        stages: { frequency: true },
        settings: { filters: { frequency: { per_second: 1 } } },
      },
      {},
    );
    const firewall = shieldon.firewall({ banSeconds: null });
    const visitor = new VisitorFactory().fromServerParams({ REMOTE_ADDR: '192.0.2.5', REQUEST_URI: '/' });

    await firewall.inspect(visitor);
    expect((await firewall.inspect(visitor)).isAllowed()).toBe(false);
    expect(await shieldon.stores.rules.find('192.0.2.5')).toBeNull();

    // The default: an hour.
    expect(shieldon.temporaryBans()).toEqual(shieldon.temporaryBans(3600));
    expect(shieldon.firewall()).toBeDefined();
  });

  it("the panel's options over the configured stores, which mount as they are", async () => {
    const path = join(dir, 'panel.sqlite');
    const shieldon = await Shieldon.create(
      { database: { path }, panel: { secretKey: SECRET, path: '/admin', appName: 'Site' }, clock },
      {},
    );
    await shieldon.migrate();
    const options = shieldon.panelOptions();

    expect(options).toMatchObject({ secretKey: SECRET, path: '/admin', appName: 'Site', clock });
    expect(options.accounts).toBe(shieldon.stores.accounts);
    expect(options.sessions).toBe(shieldon.stores.sessions);
    expect(options.twoFactorPolicy).toBe(shieldon.stores.twoFactorPolicy);
    expect(options.counters).toBe(shieldon.stores.counters);
    // The firewall's own pipeline, so the panel arranges what it runs.
    expect(options.pipeline).toBe(shieldon.pipeline);
    expect(options.staticSettings).toBeUndefined();
    expect(options.trustedProxy).toBeUndefined();
    // The firewall's own VisitorFactory, so the panel reads the client IP as it does.
    expect(options.visitors).toBe(shieldon.visitors);
    expect(shieldon.middleware().visitors).toBe(shieldon.visitors);
    expect(options.edgeRanges).toBeInstanceOf(LoadedEdgeRanges);

    // A pipeline built by hand is described instead, with the static settings.
    const pipeline = new InspectionPipeline([]);
    const edgeRanges = new LoadedEdgeRanges();
    const given = shieldon.panelOptions({ pipeline, edgeRanges });

    expect(given).toMatchObject({ pipeline, staticSettings: {}, edgeRanges });
    // With the configured components, which the components table keeps.
    expect(given.components).toBe(shieldon.stores.components);
    expect(shieldon.stores.components).toBeInstanceOf(SqlComponentRepository);
    expect(given.traps).toBeUndefined();

    const base = await serve(shieldonPanelHandler(options));
    const page = await fetch(`${base}/admin/login`);

    expect(page.status).toBe(200);
    expect(page.headers.get('set-cookie')).toMatch(/^shieldon_panel_session=/);
    // The guest's session is in the configured database.
    expect(await shieldon.database?.value('SELECT COUNT(*) FROM shieldon_panel_sessions')).toBe(1);
    await shieldon.close();
  });

  it('no panel without a secret key', async () => {
    const shieldon = await Shieldon.create({ database: { driver: 'memory' } }, {});

    expect(() => shieldon.panelOptions()).toThrow(
      'The configuration has no panel: give panel.secretKey (or SHIELDON_PANEL_SECRET_KEY).',
    );
  });
});

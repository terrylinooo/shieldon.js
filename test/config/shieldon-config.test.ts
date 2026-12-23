/*
 * The configuration's checks: every choice it makes, from the config, the
 * SHIELDON_* variables or the defaults, and every key it refuses, by name.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { StageRegistry } from '../../src/pipeline/stage-registry.js';
import { TrapFile } from '../../src/honeypot/trap-file.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';
import { Trap } from '../../src/honeypot/trap.js';
import { InMemoryComponentRepository } from '../../src/storage/in-memory-component-repository.js';
import { InvalidConfigError } from '../../src/config/invalid-config.js';
import {
  readShieldonConfigFile,
  resolveShieldonConfig,
  SHIELDON_ENV,
  type ShieldonConfig,
  type ShieldonEnv,
} from '../../src/config/shieldon-config.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { MapCache } from '../../src/storage/map-cache.js';
import { RecordingConnection } from '../fakes/recording-connection.js';

const SECRET = 'a-secret-key-that-is-long-enough-0123456';

/** The error resolveShieldonConfig() throws for a config, with its key. */
function refusal(config: unknown, env: ShieldonEnv = {}): { message: string; key: string } {
  try {
    resolveShieldonConfig(config as ShieldonConfig, env);
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidConfigError);

    return { message: (error as InvalidConfigError).message, key: (error as InvalidConfigError).key };
  }

  throw new Error('The config was accepted.');
}

describe('resolveShieldonConfig', () => {
  it('keeps everything in memory for driver memory, counters and sessions included', () => {
    expect(resolveShieldonConfig({ database: { driver: 'memory' } }, {})).toEqual({
      database: { driver: 'memory', path: null, connection: null, prefix: 'shieldon_' },
      counters: { driver: 'memory', cache: null },
      sessions: { driver: 'memory', cache: null },
      panel: null,
      clock: null,
      pipeline: {
        stages: StageRegistry.DEFAULT,
        settings: {},
        components: null,
        traps: null,
        routes: null,
        resolver: null,
      },
      trustedProxies: { preset: null, proxies: [], rangesDirectory: null },
    });
  });

  it('puts counters and sessions in the database by default, and in a cache or memory when told', () => {
    const cache = new MapCache();
    const sqlite = resolveShieldonConfig({ database: { path: '/tmp/x.db' } }, {});

    expect(sqlite.database).toEqual({ driver: 'sqlite', path: '/tmp/x.db', connection: null, prefix: 'shieldon_' });
    expect(sqlite.counters).toEqual({ driver: 'database', cache: null });
    expect(sqlite.sessions).toEqual({ driver: 'database', cache: null });

    const mixed = resolveShieldonConfig(
      {
        database: { driver: 'sqlite', path: 'x.db', prefix: '' },
        counters: { driver: 'cache', cache },
        panel: { secretKey: SECRET, sessions: { driver: 'memory' } },
      },
      {},
    );

    expect(mixed.database.prefix).toBe('');
    expect(mixed.counters).toEqual({ driver: 'cache', cache });
    expect(mixed.sessions).toEqual({ driver: 'memory', cache: null });

    // Memory counters beside a database, and a cache for the sessions of a memory database.
    expect(
      resolveShieldonConfig({ database: { path: 'x.db' }, counters: { driver: 'memory' } }, {}).counters.driver,
    ).toBe('memory');
    expect(
      resolveShieldonConfig({ database: { driver: 'memory' }, panel: { sessions: { driver: 'cache', cache } } }, {})
        .sessions,
    ).toEqual({ driver: 'cache', cache });
  });

  it("takes the driver from the app's connection, and requires one for mysql and pgsql", () => {
    const mysql = new RecordingConnection('mysql');
    const pgsql = new RecordingConnection('pgsql');

    expect(resolveShieldonConfig({ database: { connection: mysql } }, {}).database).toEqual({
      driver: 'mysql',
      path: null,
      connection: mysql,
      prefix: 'shieldon_',
    });
    expect(
      resolveShieldonConfig({ database: { driver: 'pgsql', connection: pgsql, prefix: 'app_' } }, {}).database,
    ).toMatchObject({ driver: 'pgsql', prefix: 'app_' });
    expect(
      resolveShieldonConfig({ database: { connection: new RecordingConnection('sqlite') } }, {}).database.driver,
    ).toBe('sqlite');

    expect(refusal({ database: { driver: 'mysql' } })).toEqual({
      message:
        'database.connection is required for driver mysql: the app\'s SqlConnection (the README\'s "Choosing the storage").',
      key: 'database.connection',
    });
    expect(refusal({ database: { driver: 'pgsql' } }).message).toContain(
      'database.connection is required for driver pgsql',
    );
    expect(refusal({ database: { driver: 'mysql', connection: pgsql } })).toEqual({
      message: 'database.connection is a pgsql connection, but database.driver is mysql.',
      key: 'database.connection',
    });
    expect(refusal({ database: { connection: new RecordingConnection('oracle') } })).toEqual({
      message: 'database.connection\'s driver must be sqlite, mysql or pgsql, "oracle" given.',
      key: 'database.connection',
    });
    expect(refusal({ database: { connection: { driver: 'mysql' } } })).toEqual({
      message: 'database.connection must be a SqlConnection: driver, run(), all() and transaction().',
      key: 'database.connection',
    });
    expect(refusal({ database: { driver: 'mysql', connection: mysql, path: 'x.db' } })).toEqual({
      message: 'database.path goes with driver sqlite, not mysql.',
      key: 'database.path',
    });
  });

  it('refuses a database left unsaid, a path or connection for memory, and a sqlite without exactly one of them', () => {
    expect(refusal({})).toEqual({
      message: 'database.driver is required: memory, sqlite, mysql or pgsql (or SHIELDON_DB_DRIVER).',
      key: 'database.driver',
    });
    expect(refusal({ database: { driver: 'memory', path: 'x.db' } })).toEqual({
      message: 'database.path has no use with driver memory: everything is kept in this process.',
      key: 'database.path',
    });
    expect(refusal({ database: { driver: 'memory', connection: new RecordingConnection('mysql') } }).key).toBe(
      'database.connection',
    );
    expect(refusal({ database: { driver: 'sqlite' } })).toEqual({
      message:
        'database.path is required for driver sqlite (or SHIELDON_DB_PATH), or a database.connection of the app.',
      key: 'database.path',
    });
    expect(
      refusal({ database: { driver: 'sqlite', path: 'x.db', connection: new RecordingConnection('sqlite') } }).message,
    ).toBe('Give database.path or database.connection for driver sqlite, not both.');
    expect(refusal({ database: { driver: 'oracle' } })).toEqual({
      message: 'database.driver must be one of memory, sqlite, mysql, pgsql, "oracle" given.',
      key: 'database.driver',
    });
    expect(refusal({ database: { driver: 'memory', prefix: '1x' } })).toEqual({
      message:
        'database.prefix must be empty or up to 32 letters, digits and underscores not starting with a digit, "1x" given.',
      key: 'database.prefix',
    });
    expect(refusal({ database: { path: 7 } })).toEqual({
      message: 'database.path must be a string.',
      key: 'database.path',
    });
  });

  it('refuses unknown keys and sections that are not objects, by name', () => {
    expect(refusal({ databse: {} })).toEqual({ message: 'Unknown config key "databse".', key: 'databse' });
    expect(refusal({ database: { driver: 'memory', host: 'x' } }).key).toBe('database.host');
    expect(refusal({ database: { driver: 'memory' }, counters: { store: 'x' } }).key).toBe('counters.store');
    expect(refusal({ database: { driver: 'memory' }, panel: { secret_key: 'x' } }).key).toBe('panel.secret_key');
    expect(refusal({ database: { driver: 'memory' }, panel: { secretKey: SECRET, sessions: { ttl: 1 } } }).key).toBe(
      'panel.sessions.ttl',
    );
    expect(refusal([])).toEqual({ message: 'The config must be an object.', key: '' });
    expect(refusal({ database: 'sqlite' })).toEqual({ message: 'database must be an object.', key: 'database' });
    expect(refusal({ database: { driver: 'memory' }, panel: null })).toEqual({
      message: 'panel must be an object.',
      key: 'panel',
    });
  });

  it('refuses a database store over a memory database, and leaves out such a variable', () => {
    const memory = { driver: 'memory' } as const;

    expect(refusal({ database: memory, counters: { driver: 'database' } })).toEqual({
      message: 'counters.driver database needs a SQL database, but database.driver is memory: use memory or cache.',
      key: 'counters.driver',
    });
    expect(refusal({ database: memory, panel: { sessions: { driver: 'database' } } }).key).toBe(
      'panel.sessions.driver',
    );

    const resolved = resolveShieldonConfig(
      { database: memory },
      { SHIELDON_COUNTERS_DRIVER: 'database', SHIELDON_PANEL_SESSIONS_DRIVER: 'database' },
    );

    expect(resolved.counters).toEqual({ driver: 'memory', cache: null });
    expect(resolved.sessions).toEqual({ driver: 'memory', cache: null });
  });

  it('requires a cache for driver cache, and refuses one for any other', () => {
    const cache = new MapCache();
    const memory = { driver: 'memory' } as const;

    expect(refusal({ database: memory, counters: { driver: 'cache' } })).toEqual({
      message: "counters.cache is required for driver cache: the app's Cache (a Redis adapter, a FileCache).",
      key: 'counters.cache',
    });
    expect(refusal({ database: memory, counters: { cache } })).toEqual({
      message: 'counters.cache goes with driver cache, not memory.',
      key: 'counters.cache',
    });
    expect(refusal({ database: memory, counters: { driver: 'cache', cache: { get: () => null } } })).toEqual({
      message: 'counters.cache must be a Cache: get(), set() and delete().',
      key: 'counters.cache',
    });
    expect(refusal({ database: memory, panel: { secretKey: SECRET, sessions: { driver: 'cache' } } }).key).toBe(
      'panel.sessions.cache',
    );
    expect(refusal({ database: memory, counters: { driver: 'redis' } })).toEqual({
      message: 'counters.driver must be one of database, cache, memory, "redis" given.',
      key: 'counters.driver',
    });
  });

  it("checks the panel's options and keeps only those given", () => {
    const hasher = new PasswordHasher({ iterations: 3 });
    const nonce = (): string => 'n';

    expect(resolveShieldonConfig({ database: { driver: 'memory' }, panel: { secretKey: SECRET } }, {}).panel).toEqual({
      secretKey: SECRET,
    });
    expect(
      resolveShieldonConfig(
        {
          database: { driver: 'memory' },
          panel: {
            secretKey: SECRET,
            path: '/admin',
            sessionMinutes: 60,
            secureCookie: true,
            cookieName: 'sid',
            appName: 'Site',
            locale: 'zh_TW',
            hasher,
            nonce,
          },
        },
        {},
      ).panel,
    ).toEqual({
      secretKey: SECRET,
      path: '/admin',
      sessionMinutes: 60,
      secureCookie: true,
      cookieName: 'sid',
      appName: 'Site',
      locale: 'zh_TW',
      hasher,
      nonce,
    });

    const memory = { driver: 'memory' } as const;
    expect(resolveShieldonConfig({ database: memory, panel: {} }, {}).panel).toBeNull();
    expect(resolveShieldonConfig({ database: memory, panel: { sessions: { driver: 'memory' } } }, {}).panel).toBeNull();
    expect(refusal({ database: memory, panel: { path: '/admin' } })).toEqual({
      message: 'panel.secretKey is required: at least 32 random characters (or SHIELDON_PANEL_SECRET_KEY).',
      key: 'panel.secretKey',
    });
    // An empty key, as `process.env[...] ?? ''` gives, is a missing one: the message says where it can come from.
    expect(refusal({ database: memory, panel: { secretKey: '' } })).toEqual({
      message: 'panel.secretKey is required: at least 32 random characters (or SHIELDON_PANEL_SECRET_KEY).',
      key: 'panel.secretKey',
    });
    expect(
      resolveShieldonConfig({ database: memory, panel: { secretKey: '' } }, { SHIELDON_PANEL_SECRET_KEY: SECRET })
        .panel,
    ).toEqual({ secretKey: SECRET });
    expect(refusal({ database: memory, panel: { secretKey: 'short' } })).toEqual({
      message: 'panel.secretKey must be at least 32 characters.',
      key: 'panel.secretKey',
    });
    expect(refusal({ database: memory, panel: { secretKey: SECRET, sessionMinutes: 0 } })).toEqual({
      message: 'panel.sessionMinutes must be at least 1.',
      key: 'panel.sessionMinutes',
    });
    expect(refusal({ database: memory, panel: { secretKey: SECRET, sessionMinutes: 1.5 } })).toEqual({
      message: 'panel.sessionMinutes must be a whole number, 1.5 given.',
      key: 'panel.sessionMinutes',
    });
    expect(refusal({ database: memory, panel: { secretKey: SECRET, secureCookie: 'yes' } })).toEqual({
      message: 'panel.secureCookie must be true or false.',
      key: 'panel.secureCookie',
    });
    expect(refusal({ database: memory, panel: { secretKey: SECRET, locale: 1 } }).key).toBe('panel.locale');
  });

  it('takes a clock that has now(), and refuses anything else', () => {
    const clock = new FrozenClock(1);

    expect(resolveShieldonConfig({ database: { driver: 'memory' }, clock }, {}).clock).toBe(clock);
    expect(refusal({ database: { driver: 'memory' }, clock: {} })).toEqual({
      message: 'clock must be a Clock: now().',
      key: 'clock',
    });
  });
});

describe("the firewall's pipeline", () => {
  const memory = { database: { driver: 'memory' } } as const;

  it('takes the stages, the static settings and what the stages are built with', () => {
    const components = new InMemoryComponentRepository();
    const traps = new TrapSet([new Trap('/api/v2/hidden/7f3a9c2e', 'decoy', 'hiddenDecoy')], new Date(0));
    const routes = { answering: () => null };
    const resolver = { hostname: () => Promise.resolve(null), addresses: () => Promise.resolve([]) };
    const settings = { rules: { ip: { allow: ['127.0.0.1'] } } };
    const stages = { ip: true, frequency: true } as const;

    expect(
      resolveShieldonConfig({ ...memory, stages, settings, components, traps, routes, resolver }, {}).pipeline,
    ).toEqual({
      stages,
      settings,
      components,
      traps,
      routes,
      resolver,
    });
    expect(
      resolveShieldonConfig({ ...memory, traps: new TrapFile('/tmp/traps.json') }, {}).pipeline.traps,
    ).toBeInstanceOf(TrapFile);
  });

  it('refuses each that does not fit, by name', () => {
    for (const [given, message, key] of [
      [
        { stages: { mine: true } },
        'stages.mine: true stands for one of Shieldon\'s own stages, and "mine" is none.',
        'stages',
      ],
      [{ stages: ['ip'] }, 'stages must map stage ids to stages.', 'stages'],
      [{ settings: [] }, 'settings must be an object: the static settings, nested by section.', 'settings'],
      [{ components: {} }, 'components must be a ComponentRepository.', 'components'],
      [{ traps: {} }, 'traps must be a TrapFile or a TrapSet.', 'traps'],
      [{ routes: {} }, 'routes must be AppRoutes: answering().', 'routes'],
      [{ resolver: {} }, 'resolver must be a HostnameResolver: hostname() and addresses().', 'resolver'],
    ] as const) {
      expect(refusal({ ...memory, ...given })).toEqual({ message, key });
    }
  });

  it('passes on a failure that is not a refusal', () => {
    const stages = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new TypeError('broken');
        },
      },
    );

    expect(() => resolveShieldonConfig({ ...memory, stages }, {})).toThrow(TypeError);
  });
});

describe('trustedProxies', () => {
  const memory = { database: { driver: 'memory' } } as const;

  it('names the edge in front of the site, its extra proxies and where its refreshed ranges are', () => {
    expect(
      resolveShieldonConfig(
        {
          ...memory,
          trustedProxies: {
            preset: ' Cloudflare ',
            proxies: ['10.0.0.0/8', '192.0.2.1'],
            rangesDirectory: '/var/ranges',
          },
        },
        {},
      ).trustedProxies,
    ).toEqual({ preset: 'cloudflare', proxies: ['10.0.0.0/8', '192.0.2.1'], rangesDirectory: '/var/ranges' });
    // None, empty or null: the connection's address, and the environment's preset when the config gives none.
    for (const trustedProxies of [{ preset: null }, { preset: '' }, {}]) {
      expect(resolveShieldonConfig({ ...memory, trustedProxies }, {}).trustedProxies.preset).toBeNull();
      expect(
        resolveShieldonConfig({ ...memory, trustedProxies }, { SHIELDON_TRUSTED_PROXY_PRESET: 'azure' }).trustedProxies
          .preset,
      ).toBe('azure');
    }
    expect(resolveShieldonConfig(memory, { SHIELDON_TRUSTED_PROXY_PRESET: '' }).trustedProxies.preset).toBeNull();
  });

  it('refuses each that does not fit, by name', () => {
    for (const [trustedProxies, env, message, key] of [
      [
        { preset: 'fastly' },
        {},
        'trustedProxies.preset must be cloudflare, aws, google (or gcp) or azure, "fastly" given.',
        'trustedProxies.preset',
      ],
      [
        {},
        { SHIELDON_TRUSTED_PROXY_PRESET: 'akamai' },
        'SHIELDON_TRUSTED_PROXY_PRESET (trustedProxies.preset) must be cloudflare, aws, google (or gcp) or azure, "akamai" given.',
        'trustedProxies.preset',
      ],
      [{ preset: 1 }, {}, 'trustedProxies.preset must be a string.', 'trustedProxies.preset'],
      [
        { proxies: '10.0.0.0/8' },
        {},
        'trustedProxies.proxies must be a list of addresses and CIDR ranges.',
        'trustedProxies.proxies',
      ],
      [
        { proxies: ['10.0.0.0/8', 'proxy.local'] },
        {},
        'Every entry of trustedProxies.proxies must be an IP address or CIDR range, "proxy.local" given.',
        'trustedProxies.proxies',
      ],
      [
        { proxies: [8] },
        {},
        'Every entry of trustedProxies.proxies must be an IP address or CIDR range, 8 given.',
        'trustedProxies.proxies',
      ],
      [
        { rangesDirectory: '' },
        {},
        'trustedProxies.rangesDirectory must be a directory path.',
        'trustedProxies.rangesDirectory',
      ],
      [
        { rangesDirectory: 1 },
        {},
        'trustedProxies.rangesDirectory must be a directory path.',
        'trustedProxies.rangesDirectory',
      ],
      [{ header: 'X-Real-IP' }, {}, 'Unknown config key "trustedProxies.header".', 'trustedProxies.header'],
    ] as const) {
      expect(refusal({ ...memory, trustedProxies }, env)).toEqual({ message, key });
    }

    // The panel's own VisitorFactory is gone: the firewall's, from trustedProxies, serves both.
    expect(refusal({ ...memory, panel: { secretKey: SECRET, visitors: {} } })).toEqual({
      message: 'Unknown config key "panel.visitors".',
      key: 'panel.visitors',
    });
  });
});

describe('the SHIELDON_* variables', () => {
  const env: ShieldonEnv = {
    SHIELDON_DB_DRIVER: 'sqlite',
    SHIELDON_DB_PATH: '/var/lib/app/shieldon.db',
    SHIELDON_DB_PREFIX: 'env_',
    SHIELDON_COUNTERS_DRIVER: 'memory',
    SHIELDON_PANEL_SESSIONS_DRIVER: 'memory',
    SHIELDON_PANEL_PATH: '/env-panel',
    SHIELDON_PANEL_SECRET_KEY: 'an-environment-secret-key-0123456789abc',
    SHIELDON_PANEL_SESSION_MINUTES: '45',
    SHIELDON_TRUSTED_PROXY_PRESET: 'gcp',
  };

  it('name a key each', () => {
    expect(Object.keys(SHIELDON_ENV).sort()).toEqual(Object.keys(env).sort());
  });

  it('fill in every key the config leaves out', () => {
    const resolved = resolveShieldonConfig({}, env);

    expect(resolved.database).toEqual({
      driver: 'sqlite',
      path: '/var/lib/app/shieldon.db',
      connection: null,
      prefix: 'env_',
    });
    expect(resolved.counters.driver).toBe('memory');
    expect(resolved.sessions.driver).toBe('memory');
    expect(resolved.panel).toEqual({
      secretKey: 'an-environment-secret-key-0123456789abc',
      path: '/env-panel',
      sessionMinutes: 45,
    });
    expect(resolved.trustedProxies.preset).toBe('google');
  });

  it('lose to the config: a key the config sets wins over its variable', () => {
    const resolved = resolveShieldonConfig(
      {
        database: { driver: 'sqlite', path: 'config.db', prefix: 'cfg_' },
        counters: { driver: 'database' },
        panel: { secretKey: SECRET, path: '/config-panel', sessionMinutes: 10, sessions: { driver: 'database' } },
      },
      env,
    );

    expect(resolved.database).toMatchObject({ driver: 'sqlite', path: 'config.db', prefix: 'cfg_' });
    expect(resolved.counters.driver).toBe('database');
    expect(resolved.sessions.driver).toBe('database');
    expect(resolved.panel).toEqual({ secretKey: SECRET, path: '/config-panel', sessionMinutes: 10 });
    expect(
      resolveShieldonConfig({ database: { driver: 'memory' }, trustedProxies: { preset: 'aws' } }, env).trustedProxies
        .preset,
    ).toBe('aws');
  });

  it('count as unset when empty, and are refused by the name of the variable', () => {
    expect(
      resolveShieldonConfig({ database: { driver: 'memory' } }, { SHIELDON_PANEL_SECRET_KEY: '' }).panel,
    ).toBeNull();
    expect(refusal({}, { SHIELDON_DB_DRIVER: 'redis' })).toEqual({
      message: 'SHIELDON_DB_DRIVER (database.driver) must be one of memory, sqlite, mysql, pgsql, "redis" given.',
      key: 'database.driver',
    });
    expect(
      refusal(
        {},
        { SHIELDON_DB_DRIVER: 'memory', SHIELDON_PANEL_SECRET_KEY: SECRET, SHIELDON_PANEL_SESSION_MINUTES: 'ten' },
      ),
    ).toEqual({
      message: 'SHIELDON_PANEL_SESSION_MINUTES (panel.sessionMinutes) must be a whole number, "ten" given.',
      key: 'panel.sessionMinutes',
    });
  });

  it('never override where the config puts the database: a driver, a path or a connection', () => {
    const mysql = new RecordingConnection('mysql');
    const leftover = { SHIELDON_DB_DRIVER: 'sqlite', SHIELDON_DB_PATH: '/x.sqlite' };

    expect(resolveShieldonConfig({ database: { driver: 'memory' } }, leftover).database).toEqual({
      driver: 'memory',
      path: null,
      connection: null,
      prefix: 'shieldon_',
    });
    expect(resolveShieldonConfig({ database: { driver: 'mysql', connection: mysql } }, leftover).database).toEqual({
      driver: 'mysql',
      path: null,
      connection: mysql,
      prefix: 'shieldon_',
    });
    expect(resolveShieldonConfig({ database: { connection: mysql } }, leftover).database.driver).toBe('mysql');
    expect(
      resolveShieldonConfig({ database: { connection: new RecordingConnection('sqlite') } }, leftover).database,
    ).toMatchObject({ driver: 'sqlite', path: null });
    expect(
      resolveShieldonConfig({ database: { path: 'config.db' } }, { SHIELDON_DB_DRIVER: 'memory' }).database,
    ).toMatchObject({ driver: 'sqlite', path: 'config.db' });
    // A driver the config names, and a variable the config does not set: unknown values never matter then.
    expect(
      resolveShieldonConfig({ database: { driver: 'memory' } }, { SHIELDON_DB_DRIVER: 'mysql://root:pw@db/app' })
        .database.driver,
    ).toBe('memory');
    // sqlite named by the code, the file by the deploy.
    expect(
      resolveShieldonConfig({ database: { driver: 'sqlite' } }, { SHIELDON_DB_PATH: '/var/x.db' }).database.path,
    ).toBe('/var/x.db');
  });

  it('name the variable when the environment alone is at fault', () => {
    expect(refusal({}, { SHIELDON_DB_DRIVER: 'memory', SHIELDON_DB_PATH: 'x.db' })).toEqual({
      message:
        'SHIELDON_DB_PATH (database.path) has no use with driver memory (SHIELDON_DB_DRIVER): everything is kept in this process.',
      key: 'database.path',
    });
    expect(refusal({}, { SHIELDON_DB_DRIVER: 'mysql' })).toEqual({
      message:
        'database.connection is required for driver mysql (SHIELDON_DB_DRIVER): the app\'s SqlConnection (the README\'s "Choosing the storage").',
      key: 'database.connection',
    });
    expect(refusal({ database: { driver: 'memory' } }, { SHIELDON_DB_PREFIX: '9x' }).message).toMatch(
      /^SHIELDON_DB_PREFIX \(database\.prefix\) must be empty or up to 32/,
    );
    expect(refusal({ database: { driver: 'memory' } }, { SHIELDON_COUNTERS_DRIVER: 'cache' })).toEqual({
      message:
        "counters.cache is required for driver cache (SHIELDON_COUNTERS_DRIVER): the app's Cache (a Redis adapter, a FileCache).",
      key: 'counters.cache',
    });
    expect(refusal({ database: { driver: 'memory' } }, { SHIELDON_PANEL_SECRET_KEY: 'short' })).toEqual({
      message: 'SHIELDON_PANEL_SECRET_KEY (panel.secretKey) must be at least 32 characters.',
      key: 'panel.secretKey',
    });
  });

  it('never show a value that may hold a password or a URL', () => {
    for (const value of ['mysql://root:hunter2@db/app', 'root@db', 'x'.repeat(40)]) {
      const { message } = refusal({}, { SHIELDON_DB_DRIVER: value });

      expect(message).toBe(
        'SHIELDON_DB_DRIVER (database.driver) must be one of memory, sqlite, mysql, pgsql, the value given is not shown (it may hold a secret).',
      );
      expect(message).not.toContain('hunter2');
    }

    expect(
      refusal(
        {},
        { SHIELDON_DB_DRIVER: 'memory', SHIELDON_PANEL_SECRET_KEY: SECRET, SHIELDON_PANEL_SESSION_MINUTES: 'a:b@c' },
      ).message,
    ).toBe(
      'SHIELDON_PANEL_SESSION_MINUTES (panel.sessionMinutes) must be a whole number, the value given is not shown (it may hold a secret).',
    );
    expect(refusal({ database: { driver: { url: 'x' } } }).message).toContain('the value given is not shown');
    expect(refusal({ database: { driver: 'memory', prefix: 'a://b' } }).message).toContain(
      'the value given is not shown',
    );
  });

  it('are read from process.env by default', () => {
    const saved = process.env['SHIELDON_DB_DRIVER'];
    process.env['SHIELDON_DB_DRIVER'] = 'memory';

    try {
      expect(resolveShieldonConfig({}).database.driver).toBe('memory');
    } finally {
      if (saved === undefined) {
        Reflect.deleteProperty(process.env, 'SHIELDON_DB_DRIVER');
      } else {
        process.env['SHIELDON_DB_DRIVER'] = saved;
      }
    }
  });
});

describe('readShieldonConfigFile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'shieldon-config-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reads a JSON object, which resolveShieldonConfig() then checks', async () => {
    const file = join(dir, 'shieldon.json');
    writeFileSync(
      file,
      JSON.stringify({
        database: { driver: 'sqlite', path: 'x.db' },
        panel: { secretKey: SECRET, sessionMinutes: 20 },
      }),
    );
    const config = await readShieldonConfigFile(file);

    expect(resolveShieldonConfig(config, {}).panel).toEqual({ secretKey: SECRET, sessionMinutes: 20 });
  });

  it('refuses a file that is missing, not JSON, or not an object', async () => {
    const broken = join(dir, 'broken.json');
    const list = join(dir, 'list.json');
    writeFileSync(broken, '{ "database": ');
    writeFileSync(list, '[]');

    await expect(readShieldonConfigFile(join(dir, 'missing.json'))).rejects.toThrow(/is not a readable file: ENOENT/);
    await expect(readShieldonConfigFile(broken)).rejects.toThrow(`${broken} is not valid JSON.`);
    await expect(readShieldonConfigFile(list)).rejects.toThrow(`${list} must hold a JSON object.`);
  });

  it('says where a file does not parse, never what the text there is (it may be a secret key)', async () => {
    const secret = 'Zk3pQ9vT7mW2xR8yL4nB6cD1fH5jK0sA';
    const unquoted = join(dir, 'unquoted.json');
    const colon = join(dir, 'colon.json');
    writeFileSync(unquoted, `{"panel":{"secretKey":${secret}}}`);
    writeFileSync(colon, `{\n  "panel": {\n    "secretKey" "${secret}"\n  }\n}`);

    for (const [file, message] of [
      [unquoted, `${unquoted} is not valid JSON.`],
      [colon, `${colon} is not valid JSON (line 3 column 17).`],
    ] as const) {
      const error = await readShieldonConfigFile(file).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(InvalidConfigError);
      expect((error as Error).message).toBe(message);
      expect((error as Error).message).not.toContain(secret.slice(0, 3));
    }
  });
});

/*
 * The audit log's stores: in memory and in SQL (SQLite always, MySQL and
 * PostgreSQL when SHIELDON_TEST_*_URL names one), held to one behaviour.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { AuditActorType } from '../../src/enums/audit-actor-type.js';
import { AuditEvent, auditEventResource, auditResources } from '../../src/enums/audit-event.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { AuditQuery } from '../../src/panel/audit-query.js';
import { InMemoryAuditStore } from '../../src/panel/in-memory-audit-store.js';
import type { PanelAuditEntry, PanelAuditStore } from '../../src/panel/panel-audit.js';
import { PanelSqlSchema } from '../../src/panel/panel-sql-schema.js';
import { SqlAuditStore } from '../../src/panel/sql-audit-store.js';
import { Database } from '../../src/storage/sql/database.js';
import { TestDatabases } from '../fakes/test-databases.js';

const NOW = 1_700_000_000;

function entry(name: string, event: AuditEvent, createdAt: number, more: Partial<PanelAuditEntry> = {}): PanelAuditEntry {
  return {
    actor: { type: AuditActorType.Account, id: '1', name },
    event,
    target: 'vera',
    before: null,
    after: null,
    ip: '127.0.0.1',
    userAgent: 'UA',
    createdAt,
    ...more,
  };
}

let done: (() => Promise<void>) | null = null;

afterEach(async () => {
  await done?.();
  done = null;
});

const STORES: [string, () => Promise<{ store: PanelAuditStore; db: Database | null }>][] = [
  ['in memory', () => Promise.resolve({ store: new InMemoryAuditStore(), db: null })],
  ...TestDatabases.DIALECTS.filter((dialect) => TestDatabases.available(dialect)).map(
    (dialect) =>
      [
        `SQL on ${dialect}`,
        async () => {
          const connection = await TestDatabases.connection(dialect);

          if (connection === null) {
            throw new Error(TestDatabases.skipReason(dialect));
          }

          const db = new Database(connection, TestDatabases.prefix());
          await new PanelSqlSchema(db).create();
          done = async () => {
            await new PanelSqlSchema(db).drop();
            await connection.close?.();
          };

          return { store: new SqlAuditStore(db), db };
        },
      ] as [string, () => Promise<{ store: PanelAuditStore; db: Database | null }>],
  ),
];

describe.each(STORES)('the audit log, %s', (_name, make) => {
  it('numbers the entries, lists them newest first, and filters them', async () => {
    const { store } = await make();

    await store.record(entry('Ada_Admin', AuditEvent.Login, NOW, { after: { two_factor: true } }));
    await store.record(entry('alan', AuditEvent.UserCreated, NOW + 10, { before: { role: 'viewer' }, target: null }));
    await store.record(entry('ada%', AuditEvent.Logout, NOW + 10, { ip: null, userAgent: null }));
    await store.record({
      ...entry('console', AuditEvent.RuleCreated, NOW + 20),
      actor: { type: AuditActorType.Console, id: null, name: 'console' },
    });

    const all = await store.query(new AuditQuery());

    expect(all.map((record) => record.id)).toEqual([4, 3, 2, 1]);
    expect(all[3]).toEqual({
      id: 1,
      actor: { type: 'account', id: '1', name: 'Ada_Admin' },
      event: 'session.login',
      resource: 'session',
      target: 'vera',
      before: null,
      after: { two_factor: true },
      ip: '127.0.0.1',
      userAgent: 'UA',
      createdAt: NOW,
    });
    expect(all[0]?.actor).toEqual({ type: 'console', id: null, name: 'console' });
    expect(all[1]).toMatchObject({ ip: null, userAgent: null });
    expect(all[2]).toMatchObject({ target: null, before: { role: 'viewer' } });
    expect(await store.count(new AuditQuery())).toBe(4);

    // Part of the name, in any case; "%" and "_" are letters, not wildcards.
    expect((await store.query(new AuditQuery({ actor: ' ADA ' }))).map((record) => record.id)).toEqual([3, 1]);
    expect((await store.query(new AuditQuery({ actor: 'a_a' }))).map((record) => record.id)).toEqual([1]);
    expect((await store.query(new AuditQuery({ actor: 'a%' }))).map((record) => record.id)).toEqual([3]);
    expect(await store.count(new AuditQuery({ actor: '' }))).toBe(4);
    expect((await store.query(new AuditQuery({ resource: 'session' }))).map((record) => record.id)).toEqual([3, 1]);
    expect((await store.query(new AuditQuery({ event: AuditEvent.UserCreated }))).map((record) => record.id)).toEqual([2]);
    // "since" inclusive, "until" exclusive.
    expect(await store.count(new AuditQuery({ since: NOW + 10, until: NOW + 20 }))).toBe(2);
    expect((await store.query(new AuditQuery({ limit: 2, offset: 1 }))).map((record) => record.id)).toEqual([3, 2]);

    // Pruned, and the numbers never come back.
    expect(await store.prune(NOW + 10)).toBe(1);
    await store.record(entry('vera', AuditEvent.Login, NOW + 30));
    expect((await store.query(new AuditQuery())).map((record) => record.id)).toEqual([5, 4, 3, 2]);
  });

  it('cuts long texts to their columns', async () => {
    const { store } = await make();

    await store.record(entry('n'.repeat(300), AuditEvent.Login, NOW, { target: 't'.repeat(300), userAgent: '😀'.repeat(600) }));

    const [record] = await store.query(new AuditQuery());

    expect(record?.actor.name).toHaveLength(191);
    expect(record?.target).toHaveLength(255);
    expect(Array.from(record?.userAgent ?? '')).toHaveLength(512);
  });
});

describe('the in-memory audit log', () => {
  it('keeps the newest entries up to its capacity, and numbers on', async () => {
    const store = new InMemoryAuditStore(2);

    for (const name of ['a', 'b', 'c']) {
      await store.record(entry(name, AuditEvent.LoginFailed, NOW));
    }

    expect((await store.query(new AuditQuery())).map((record) => [record.id, record.actor.name])).toEqual([
      [3, 'c'],
      [2, 'b'],
    ]);
    expect(InMemoryAuditStore.CAPACITY).toBe(10_000);
    expect(() => new InMemoryAuditStore(0)).toThrow(InvalidArgumentError);
    expect(() => new InMemoryAuditStore(1.5)).toThrow(InvalidArgumentError);
  });
});

describe('the SQL audit log', () => {
  it('reads what another version wrote as it can', async () => {
    const connection = await TestDatabases.connection('sqlite');
    const db = new Database(connection as NonNullable<typeof connection>, 'app_');
    await new PanelSqlSchema(db).create();
    const store = new SqlAuditStore(db);

    await db.run(
      'INSERT INTO "app_panel_audit" (actor_type, actor_id, actor_name, event, resource, target, before_json, after_json, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['robot', null, 'x', 'things.happen', 'things', null, 'not json', '[1]', null, null, NOW],
    );

    expect(await store.query(new AuditQuery())).toEqual([
      {
        id: 1,
        actor: { type: 'guest', id: null, name: 'x' },
        event: 'things.happen',
        resource: 'things',
        target: null,
        before: null,
        after: null,
        ip: null,
        userAgent: null,
        createdAt: NOW,
      },
    ]);
    await connection?.close?.();
  });
});

describe('AuditQuery', () => {
  it('takes a page of 1 to 1000 entries', () => {
    expect(new AuditQuery()).toMatchObject({ actor: null, resource: null, event: null, since: null, until: null, limit: 50, offset: 0 });
    expect(() => new AuditQuery({ limit: 0 })).toThrow(InvalidArgumentError);
    expect(() => new AuditQuery({ offset: -1 })).toThrow(InvalidArgumentError);
  });
});

describe('AuditEvent', () => {
  it('names its resource, each once', () => {
    expect(auditEventResource(AuditEvent.EdgeSync)).toBe('edge');
    expect(auditResources()).toEqual(expect.arrayContaining(['session', 'account', 'users', 'edge_credentials', 'edge']));
    expect(new Set(auditResources()).size).toBe(auditResources().length);
  });
});

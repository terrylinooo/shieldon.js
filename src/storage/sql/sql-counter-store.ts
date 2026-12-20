import { SystemClock } from '../../clock/system-clock.js';
import { Timestamp } from '../../clock/timestamp.js';
import type { Clock } from '../../contracts/clock.js';
import type { CounterStore } from '../../contracts/counter-store.js';
import { Dialect, dialectUpsert } from '../../enums/dialect.js';
import { InvalidArgumentError } from '../../errors.js';
import { sha256Hex } from '../../support/crypto.js';
import { assertInt, byteLength } from '../../support/php.js';
import type { Database } from './database.js';
import { int } from './rows.js';

const MAX_NAME = 191;

/**
 * A CounterStore in a SQL database, shared by every process that uses the
 * same database.
 *
 * increment() is one atomic upsert: PostgreSQL returns the new value with
 * RETURNING, MySQL through LAST_INSERT_ID(expr), read in the same
 * transaction so both statements go to one connection of a pool, SQLite
 * reads it back in the upsert's transaction. touch() is three short
 * statements; none of them scans more than the pool it touches.
 *
 * Members are stored as SHA-256 hashes, so session ids never reach the
 * database. Keys and pool names longer than a column are hashed too.
 * Expired rows are skipped when read and deleted by prune(), which belongs
 * in a scheduled job, not on the request path.
 */
export class SqlCounterStore implements CounterStore {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock = new SystemClock(),
  ) {}

  async increment(key: string, ttl: number): Promise<number> {
    SqlCounterStore.assertTtl(ttl);
    const now = this.now();
    const table = this.db.table('counters');
    const params = [SqlCounterStore.name(key), now + ttl, now, now];

    if (this.db.dialect === Dialect.MySql) {
      // LAST_INSERT_ID(expr) hands the value to this connection's next
      // LAST_INSERT_ID() call, so the upsert and its result stay atomic.
      // VALUES(col): see dialectUpsert().
      return int(
        await this.db.atomically(async (db) => {
          await db.run(
            `INSERT INTO ${table} (name, value, expires_at) VALUES (?, LAST_INSERT_ID(1), ?)
                ON DUPLICATE KEY UPDATE
                    value = LAST_INSERT_ID(IF(expires_at <= ?, 1, value + 1)),
                    expires_at = IF(expires_at <= ?, VALUES(expires_at), expires_at)`,
            params,
          );

          return db.value('SELECT LAST_INSERT_ID()');
        }),
      );
    }

    // Unqualified columns in DO UPDATE are ambiguous, so qualify them.
    const upsert = `INSERT INTO ${table} (name, value, expires_at) VALUES (?, 1, ?)
            ON CONFLICT (name) DO UPDATE SET
                value = CASE WHEN ${table}.expires_at <= ? THEN 1 ELSE ${table}.value + 1 END,
                expires_at = CASE WHEN ${table}.expires_at <= ? THEN excluded.expires_at ELSE ${table}.expires_at END`;

    if (this.db.dialect === Dialect.PostgreSql) {
      return int(await this.db.value(`${upsert} RETURNING value`, params));
    }

    // SQLite before 3.35 has no RETURNING. The upsert takes the write
    // lock, so the read in the same transaction sees exactly its result.
    return int(
      await this.db.atomically(async (db) => {
        await db.run(upsert, params);

        return db.value(`SELECT value FROM ${table} WHERE name = ?`, [params[0] ?? null]);
      }),
    );
  }

  async get(key: string): Promise<number> {
    return int(
      await this.db.value(`SELECT value FROM ${this.db.table('counters')} WHERE name = ? AND expires_at > ?`, [
        SqlCounterStore.name(key),
        this.now(),
      ]),
    );
  }

  async forget(key: string): Promise<void> {
    await this.db.run(`DELETE FROM ${this.db.table('counters')} WHERE name = ?`, [SqlCounterStore.name(key)]);
  }

  async touch(pool: string, member: string, ttl: number): Promise<number> {
    SqlCounterStore.assertTtl(ttl);
    const now = this.now();
    const table = this.db.table('pool_members');
    const name = SqlCounterStore.name(pool);
    const hashed = sha256Hex(member);

    // Three statements, deliberately not one transaction: on MySQL two
    // members joining the same pool would take gap locks on the DELETE
    // and deadlock on the INSERT. Each statement is atomic, so the only
    // race is a position off by one while others join (see CounterStore).
    //
    // A member back after expiring joins at the end: drop its old row,
    // so the upsert below inserts a new one with a new id.
    await this.db.run(`DELETE FROM ${table} WHERE pool = ? AND member = ? AND seen_at < ?`, [name, hashed, now - ttl]);

    await this.db.run(
      dialectUpsert(
        this.db.dialect,
        table,
        ['pool', 'member', 'seen_at', 'expires_at'],
        ['pool', 'member'],
        ['seen_at', 'expires_at'],
      ),
      [name, hashed, now, now + ttl],
    );

    // Ids grow with arrival, so the position is the number of members
    // still present that arrived no later than this one.
    return int(
      await this.db.value(
        `SELECT COUNT(*) FROM ${table} WHERE pool = ? AND seen_at >= ?
                AND id <= (SELECT id FROM ${table} WHERE pool = ? AND member = ?)`,
        [name, now - ttl, name, hashed],
      ),
    );
  }

  async forgetPool(pool: string): Promise<void> {
    await this.db.run(`DELETE FROM ${this.db.table('pool_members')} WHERE pool = ?`, [SqlCounterStore.name(pool)]);
  }

  /**
   * Delete expired counters and pool members. Resolves to how many rows
   * were deleted. A pool member expires `ttl` seconds after its last touch.
   */
  async prune(): Promise<number> {
    const now = this.now();
    const counters = await this.db.run(`DELETE FROM ${this.db.table('counters')} WHERE expires_at <= ?`, [now]);
    const members = await this.db.run(`DELETE FROM ${this.db.table('pool_members')} WHERE expires_at < ?`, [now]);

    return counters.changes + members.changes;
  }

  private static name(name: string): string {
    return byteLength(name) > MAX_NAME ? `sha256:${sha256Hex(name)}` : name;
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }

  private static assertTtl(ttl: number): void {
    assertInt(ttl, 'ttl');

    if (ttl < 1) {
      throw new InvalidArgumentError(`The TTL must be at least one second, ${String(ttl)} given.`);
    }
  }
}

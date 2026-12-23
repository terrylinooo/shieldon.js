import { randomInt } from 'node:crypto';
import type { SessionStore, StoredSession } from './session-store.js';
import { dialectUpsert } from '../enums/dialect.js';
import { InvalidArgumentError } from '../errors.js';
import type { Database } from '../storage/sql/database.js';
import { int, nullableInt, text } from '../storage/sql/rows.js';
import { panelTable } from './panel-sql-schema.js';

/** How SqlSessionStore drops expired sessions. */
export interface SqlSessionStoreOptions {
  /**
   * One write in this many also deletes the expired sessions, as
   * Laravel's session lottery does (2 in 100): 50 by default, 1 for every
   * write.
   */
  pruneOdds?: number;
}

/**
 * A SessionStore in a SQL database, in the `panel_sessions` table
 * PanelSqlSchema creates: shared by every process of the app, and kept
 * across restarts. A row is keyed by the SHA-256 of the session's id.
 */
export class SqlSessionStore implements SessionStore {
  private readonly pruneOdds: number;

  /**
   * @throws {InvalidArgumentError} when `pruneOdds` is not a whole number of at least 1.
   */
  constructor(
    private readonly db: Database,
    options: SqlSessionStoreOptions = {},
  ) {
    this.pruneOdds = options.pruneOdds ?? 50;

    if (!Number.isSafeInteger(this.pruneOdds) || this.pruneOdds < 1) {
      throw new InvalidArgumentError('The prune odds must be a whole number of at least 1.');
    }
  }

  async read(key: string, now: number): Promise<StoredSession | null> {
    const [row] = await this.db.all(
      `SELECT id, account_id, data, last_seen_at FROM ${this.table()} WHERE id = ? AND expires_at > ?`,
      [key, now],
    );

    return row === undefined
      ? null
      : {
          // The key asked for: PostgreSQL pads a CHAR(64) id shorter than 64 with spaces.
          key,
          accountId: nullableInt(row['account_id']),
          data: text(row['data']),
          lastSeenAt: int(row['last_seen_at']),
        };
  }

  async write(session: StoredSession, expiresAt: number): Promise<void> {
    await this.db.run(
      dialectUpsert(
        this.db.dialect,
        this.table(),
        ['id', 'account_id', 'data', 'last_seen_at', 'expires_at'],
        ['id'],
        ['account_id', 'data', 'last_seen_at', 'expires_at'],
      ),
      [session.key, session.accountId, session.data, session.lastSeenAt, expiresAt],
    );

    if (randomInt(this.pruneOdds) === 0) {
      await this.db.run(`DELETE FROM ${this.table()} WHERE expires_at <= ?`, [session.lastSeenAt]);
    }
  }

  async destroy(key: string): Promise<void> {
    await this.db.run(`DELETE FROM ${this.table()} WHERE id = ?`, [key]);
  }

  async destroyForAccount(accountId: number, exceptKey: string | null = null): Promise<void> {
    await this.db.run(`DELETE FROM ${this.table()} WHERE account_id = ? AND id <> ?`, [accountId, exceptKey ?? '']);
  }

  private table(): string {
    return panelTable(this.db, 'panel_sessions');
  }
}

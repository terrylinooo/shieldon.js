import { Dialect, dialectQuote } from '../enums/dialect.js';
import type { Database } from '../storage/sql/database.js';

const TABLES = Object.freeze(['panel_users', 'panel_sessions', 'panel_files', 'panel_audit'] as const);

/** The tables of the panel's SQL stores: one of PanelSqlSchema.TABLES. */
export type PanelTable = (typeof TABLES)[number];

/** An index: the suffix of its name, its columns, whether it is unique. */
type Index = readonly [suffix: string, columns: readonly string[], unique: boolean];

/**
 * The quoted, prefixed name of a panel table, or of an index on one.
 *
 * @internal Not exported from the package root.
 */
export function panelTable(db: Database, table: PanelTable, suffix = ''): string {
  return dialectQuote(db.dialect, db.prefix + table + suffix);
}

/**
 * Creates and drops the tables of the panel's SQL stores, beside the
 * firewall's (SqlSchema) and with the same table prefix:
 * `panel_users` (SqlAccountStore), `panel_sessions` (SqlSessionStore),
 * `panel_files` (SqlTwoFactorPolicyStore: small named documents, as the
 * PHP package's `shieldon_files`) and `panel_audit` (SqlAuditStore, the
 * audit log, as `shieldon_audit`). They are this package's own: the
 * PHP package keeps its accounts in `users`, which this one never reads.
 *
 * Every statement is idempotent, so create() can run on each deploy.
 * Times are Unix seconds in BIGINT columns.
 */
export class PanelSqlSchema {
  /** Every table of the panel's stores, unprefixed, in the order create() makes them. */
  static readonly TABLES: readonly PanelTable[] = TABLES;

  constructor(private readonly db: Database) {}

  async create(): Promise<void> {
    for (const sql of this.statements()) {
      await this.db.run(sql);
    }
  }

  async drop(): Promise<void> {
    for (const table of [...TABLES].reverse()) {
      await this.db.run(`DROP TABLE IF EXISTS ${panelTable(this.db, table)}`);
    }
  }

  statements(): string[] {
    const { dialect } = this.db;
    const bigint = dialect === Dialect.Sqlite ? 'INTEGER' : 'BIGINT';
    // Bytes compare and sort alike everywhere: MySQL tables get utf8mb4_bin.
    const binary = dialect === Dialect.PostgreSql ? ' COLLATE "C"' : '';
    const ascii = dialect === Dialect.MySql ? ' CHARACTER SET ascii COLLATE ascii_bin' : '';
    const id = {
      [Dialect.MySql]: 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY',
      [Dialect.PostgreSql]: 'id BIGSERIAL PRIMARY KEY',
      [Dialect.Sqlite]: 'id INTEGER PRIMARY KEY AUTOINCREMENT',
    }[dialect];

    return [
      ...this.table(
        'panel_users',
        [
          id,
          // In lower case, so "Admin" and "admin" are one name.
          `username VARCHAR(64)${binary} NOT NULL`,
          'name VARCHAR(100) NOT NULL',
          'password VARCHAR(255) NOT NULL',
          'role VARCHAR(16) NOT NULL',
          'permissions TEXT NOT NULL',
          'two_factor_secret TEXT NULL',
          `two_factor_confirmed_at ${bigint} NULL`,
          'two_factor_recovery_codes TEXT NULL',
          `two_factor_last_step ${bigint} NULL`,
          `last_login_at ${bigint} NULL`,
          'last_login_ip VARCHAR(45) NULL',
          `created_at ${bigint} NOT NULL`,
          `updated_at ${bigint} NOT NULL`,
        ],
        [['_username_unique', ['username'], true]],
      ),
      ...this.table(
        'panel_sessions',
        [
          // The SHA-256 of the cookie's id, never the id itself.
          `id CHAR(64)${ascii} NOT NULL PRIMARY KEY`,
          `account_id ${bigint} NULL`,
          'data TEXT NOT NULL',
          `last_seen_at ${bigint} NOT NULL`,
          `expires_at ${bigint} NOT NULL`,
        ],
        [
          ['_account_id_index', ['account_id'], false],
          ['_expires_at_index', ['expires_at'], false],
        ],
      ),
      ...this.table(
        'panel_files',
        [
          `name VARCHAR(191)${binary}${ascii} NOT NULL PRIMARY KEY`,
          'type VARCHAR(100) NOT NULL',
          `content ${dialect === Dialect.MySql ? 'MEDIUMTEXT' : 'TEXT'} NOT NULL`,
          `updated_at ${bigint} NOT NULL`,
        ],
        [],
      ),
      ...this.table(
        'panel_audit',
        [
          id,
          'actor_type VARCHAR(16) NOT NULL',
          'actor_id VARCHAR(64) NULL',
          'actor_name VARCHAR(191) NOT NULL',
          `event VARCHAR(64)${binary} NOT NULL`,
          `resource VARCHAR(32)${binary} NOT NULL`,
          'target VARCHAR(255) NULL',
          'before_json TEXT NULL',
          'after_json TEXT NULL',
          'ip VARCHAR(45) NULL',
          'user_agent VARCHAR(512) NULL',
          `created_at ${bigint} NOT NULL`,
        ],
        [['_created_at_index', ['created_at'], false]],
      ),
    ];
  }

  private table(table: PanelTable, columns: readonly string[], indexes: readonly Index[]): string[] {
    const name = panelTable(this.db, table);

    // MySQL has no CREATE INDEX IF NOT EXISTS, so its indexes go inline.
    if (this.db.dialect === Dialect.MySql) {
      const inline = indexes.map(
        ([suffix, on, unique]) =>
          `${unique ? 'UNIQUE KEY' : 'KEY'} ${panelTable(this.db, table, suffix)} (${on.join(', ')})`,
      );

      return [
        `CREATE TABLE IF NOT EXISTS ${name} (\n    ${[...columns, ...inline].join(',\n    ')}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`,
      ];
    }

    return [
      `CREATE TABLE IF NOT EXISTS ${name} (\n    ${columns.join(',\n    ')}\n)`,
      ...indexes.map(
        ([suffix, on, unique]) =>
          `CREATE ${unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${panelTable(this.db, table, suffix)} ON ${name} (${on.join(', ')})`,
      ),
    ];
  }
}

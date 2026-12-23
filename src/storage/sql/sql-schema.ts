import { Dialect, dialectQuote } from '../../enums/dialect.js';
import { Database, type TableName } from './database.js';

/** An index: the suffix of its name, its columns, whether it is unique. */
type Index = readonly [suffix: string, columns: readonly string[], unique: boolean];

/** Columns and indexes of a table. */
type Table = readonly [columns: readonly string[], indexes: readonly Index[]];

/**
 * Creates and drops the tables of the SQL stores.
 *
 * Every statement is idempotent, so create() can run on each deploy. The
 * tables are those of the PHP PDO stores (and the Laravel migrations), so
 * a PHP and a Node application can share one database.
 *
 * Times are Unix timestamps in BIGINT columns, so no database time zone is
 * involved. Text that is compared or sorted (IP addresses, keys) uses a
 * binary collation, so every database orders it the same way.
 */
export class SqlSchema {
  constructor(private readonly db: Database) {}

  /**
   * Create the tables and their indexes that do not exist yet: run it
   * again after an upgrade to add the indexes a new version brings to a
   * table there is.
   */
  async create(): Promise<void> {
    for (const sql of this.statements()) {
      await this.db.run(sql);
    }

    if (this.db.dialect === Dialect.MySql) {
      await this.addMissingMySqlIndexes();
    }
  }

  async drop(): Promise<void> {
    for (const table of [...Database.TABLES].reverse()) {
      await this.db.run(`DROP TABLE IF EXISTS ${this.db.table(table)}`);
    }
  }

  statements(): string[] {
    return [...this.tables()].flatMap(([table, [columns, indexes]]) => this.createTable(table, columns, indexes));
  }

  /** Columns and indexes of each table. */
  private tables(): Map<TableName, Table> {
    const bigint = this.db.dialect === Dialect.Sqlite ? 'INTEGER' : 'BIGINT';
    const q = (column: string): string => dialectQuote(this.db.dialect, column);
    const key = (length: number): string => `VARCHAR(${String(length)})${this.binary()}`;
    const id = {
      [Dialect.MySql]: 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY',
      [Dialect.PostgreSql]: 'id BIGSERIAL PRIMARY KEY',
      [Dialect.Sqlite]: 'id INTEGER PRIMARY KEY AUTOINCREMENT',
    }[this.db.dialect];

    return new Map<TableName, Table>([
      [
        'rules',
        [
          [
            `ip ${key(45)} NOT NULL PRIMARY KEY`,
            'type VARCHAR(16) NOT NULL',
            'reason VARCHAR(32) NOT NULL',
            `created_at ${bigint} NOT NULL`,
            `expires_at ${bigint} NULL`,
            'attempts INTEGER NOT NULL DEFAULT 0',
            `last_attempt_at ${bigint} NULL`,
          ],
          [
            ['_type_created_at_index', ['type', 'created_at'], false],
            // RuleRepository.edgeBans(): the manual bans, and the bans for good.
            ['_type_reason_created_at_index', ['type', 'reason', 'created_at'], false],
            ['_type_expires_at_created_at_index', ['type', 'expires_at', 'created_at'], false],
            ['_created_at_index', ['created_at'], false],
            ['_expires_at_index', ['expires_at'], false],
          ],
        ],
      ],
      [
        'logs',
        [
          [
            id,
            `ip ${key(45)} NOT NULL`,
            'action VARCHAR(16) NOT NULL',
            'reason VARCHAR(32) NULL',
            'detail VARCHAR(255) NULL',
            'method VARCHAR(16) NOT NULL',
            'path VARCHAR(2048) NOT NULL',
            'user_agent VARCHAR(512) NOT NULL',
            `occurred_at ${bigint} NOT NULL`,
          ],
          [
            ['_occurred_at_index', ['occurred_at'], false],
            ['_ip_occurred_at_index', ['ip', 'occurred_at'], false],
          ],
        ],
      ],
      ['settings', [[`name ${key(191)} NOT NULL PRIMARY KEY`, 'value TEXT NOT NULL'], []]],
      [
        'counters',
        [
          [`name ${key(191)} NOT NULL PRIMARY KEY`, `value ${bigint} NOT NULL`, `expires_at ${bigint} NOT NULL`],
          [['_expires_at_index', ['expires_at'], false]],
        ],
      ],
      [
        'pool_members',
        [
          [
            id,
            `pool ${key(191)} NOT NULL`,
            `member CHAR(64)${this.ascii()} NOT NULL`,
            `seen_at ${bigint} NOT NULL`,
            `expires_at ${bigint} NOT NULL`,
          ],
          [
            ['_pool_member_unique', ['pool', 'member'], true],
            ['_pool_seen_at_index', ['pool', 'seen_at'], false],
            ['_expires_at_index', ['expires_at'], false],
          ],
        ],
      ],
      [
        'edge_syncs',
        [
          [
            `name ${key(64)} NOT NULL PRIMARY KEY`,
            'provider VARCHAR(64) NOT NULL',
            `synced_at ${bigint} NOT NULL`,
            'added INTEGER NOT NULL DEFAULT 0',
            'removed INTEGER NOT NULL DEFAULT 0',
            'unchanged INTEGER NOT NULL DEFAULT 0',
            'duplicates INTEGER NOT NULL DEFAULT 0',
            'over_cap INTEGER NOT NULL DEFAULT 0',
            'held INTEGER NULL',
            'excluded TEXT NOT NULL',
            'error TEXT NULL',
          ],
          [],
        ],
      ],
      [
        'edge_entries',
        [
          [id, `name ${key(64)} NOT NULL`, `cidr ${key(49)} NOT NULL`],
          [
            ['_name_cidr_unique', ['name', 'cidr'], true],
            ['_cidr_index', ['cidr'], false],
          ],
        ],
      ],
      [
        // The panel's components (SqlComponentRepository); `match` is a
        // reserved word in MySQL, so the columns are quoted.
        'components',
        [
          [
            id,
            `${q('name')} VARCHAR(100) NOT NULL`,
            `${q('description')} VARCHAR(500) NOT NULL DEFAULT ''`,
            `${q('match')} VARCHAR(8) NOT NULL`,
            `${q('action')} VARCHAR(16) NOT NULL`,
            `${q('conditions')} TEXT NOT NULL`,
            `created_at ${bigint} NOT NULL`,
            `updated_at ${bigint} NOT NULL`,
          ],
          [],
        ],
      ],
    ]);
  }

  /**
   * MySQL has no CREATE INDEX IF NOT EXISTS, and its indexes go inline in
   * CREATE TABLE IF NOT EXISTS, which skips a table there is: add the
   * indexes such a table lacks.
   */
  private async addMissingMySqlIndexes(): Promise<void> {
    for (const [table, [, indexes]] of this.tables()) {
      for (const [suffix, on, unique] of indexes) {
        const index = this.db.name(table, suffix);
        const exists = await this.db.value(
          'SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?',
          [this.db.name(table), index],
        );

        if (Number(exists) === 0) {
          await this.db.run(
            `CREATE ${unique ? 'UNIQUE ' : ''}INDEX ${dialectQuote(this.db.dialect, index)} ON ${this.db.table(table)} (${on.join(', ')})`,
          );
        }
      }
    }
  }

  private createTable(table: TableName, columns: readonly string[], indexes: readonly Index[]): string[] {
    const name = this.db.table(table);
    const quoted = (suffix: string): string => dialectQuote(this.db.dialect, this.db.name(table, suffix));

    // MySQL has no CREATE INDEX IF NOT EXISTS, so its indexes go inline.
    if (this.db.dialect === Dialect.MySql) {
      const inline = indexes.map(
        ([suffix, on, unique]) => `${unique ? 'UNIQUE KEY' : 'KEY'} ${quoted(suffix)} (${on.join(', ')})`,
      );

      return [
        `CREATE TABLE IF NOT EXISTS ${name} (\n    ${[...columns, ...inline].join(',\n    ')}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`,
      ];
    }

    return [
      `CREATE TABLE IF NOT EXISTS ${name} (\n    ${columns.join(',\n    ')}\n)`,
      ...indexes.map(
        ([suffix, on, unique]) =>
          `CREATE ${unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${quoted(suffix)} ON ${name} (${on.join(', ')})`,
      ),
    ];
  }

  /**
   * Pool members are hex SHA-256 hashes. On MySQL, utf8mb4 would reserve
   * four bytes per character, so the column is ASCII: the unique index on
   * (pool, member) stays small and within the index length limit of older
   * row formats.
   */
  private ascii(): string {
    return this.db.dialect === Dialect.MySql ? ' CHARACTER SET ascii COLLATE ascii_bin' : '';
  }

  /**
   * A collation that compares and sorts bytes. MySQL tables get one as
   * their default; SQLite compares bytes already.
   */
  private binary(): string {
    return this.db.dialect === Dialect.PostgreSql ? ' COLLATE "C"' : '';
  }
}

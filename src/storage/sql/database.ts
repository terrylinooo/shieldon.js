import { type Dialect, dialectOf, dialectQuote } from '../../enums/dialect.js';
import { InvalidArgumentError } from '../../errors.js';
import type { SqlConnection, SqlExecutor, SqlResult, SqlRow, SqlValue } from './sql-connection.js';

const PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]{0,31})?$/;

/** The tables of the SQL stores, created by SqlSchema. */
const TABLES = Object.freeze([
  'rules',
  'logs',
  'settings',
  'counters',
  'pool_members',
  'edge_syncs',
  'edge_entries',
  'components',
] as const);

/** One of Database.TABLES. */
export type TableName = (typeof TABLES)[number];

/**
 * A SqlConnection with the table prefix the SQL stores share.
 *
 * Table names are a fixed set joined to a validated prefix, and every value
 * goes through a bound parameter, so nothing from a request ever becomes
 * SQL.
 *
 * Tested on the SQLite built into Node; the MySQL and PostgreSQL SQL is
 * the PHP stores' own, which the PHP suite runs on MySQL 8.0 and
 * PostgreSQL 17. It is meant to run on MySQL 5.7+, MariaDB 10.3+,
 * PostgreSQL 10+ and SQLite 3.24+ (the first versions with the upserts it
 * uses).
 */
export class Database {
  /** The tables of the SQL stores, created by SqlSchema. */
  static readonly TABLES: readonly TableName[] = TABLES;

  readonly dialect: Dialect;

  readonly prefix: string;

  /** Where statements go: the connection, or the transaction atomically() opened. */
  private executor: SqlExecutor;

  private transactional = false;

  /**
   * @throws {InvalidArgumentError} when the prefix is not an identifier,
   *   the connection lacks a method or its driver is not supported.
   */
  constructor(
    readonly connection: SqlConnection,
    prefix = 'shieldon_',
  ) {
    if (!PREFIX.test(prefix)) {
      throw new InvalidArgumentError(
        `The table prefix must be empty or up to 32 letters, digits and underscores not starting with a digit, "${prefix}" given.`,
      );
    }

    const methods = connection as unknown as Partial<Record<'run' | 'all' | 'transaction', unknown>>;

    if (
      typeof methods.run !== 'function' ||
      typeof methods.all !== 'function' ||
      typeof methods.transaction !== 'function'
    ) {
      throw new InvalidArgumentError('The SQL connection must have run(), all() and transaction() methods.');
    }

    this.dialect = dialectOf(connection.driver);
    this.prefix = prefix;
    this.executor = connection;
  }

  /** Whether statements run in a transaction atomically() opened. */
  get inTransaction(): boolean {
    return this.transactional;
  }

  /**
   * The quoted, prefixed name of one of TABLES.
   *
   * @throws {InvalidArgumentError} for any other name.
   */
  table(name: string): string {
    return dialectQuote(this.dialect, this.name(name));
  }

  /**
   * The prefixed name of one of TABLES, or of an index on one, unquoted.
   *
   * @throws {InvalidArgumentError} when `table` is not one of TABLES.
   */
  name(table: string, suffix = ''): string {
    if (!(TABLES as readonly string[]).includes(table)) {
      throw new InvalidArgumentError(`"${table}" is not a Shieldon table.`);
    }

    return this.prefix + table + suffix;
  }

  run(sql: string, params: readonly SqlValue[] = []): Promise<SqlResult> {
    return this.executor.run(sql, params);
  }

  all(sql: string, params: readonly SqlValue[] = []): Promise<readonly SqlRow[]> {
    return this.executor.all(sql, params);
  }

  /** The first column of the first row, or null when there is no row. */
  async value(sql: string, params: readonly SqlValue[] = []): Promise<unknown> {
    const [row] = await this.all(sql, params);

    return row === undefined ? null : (Object.values(row)[0] ?? null);
  }

  /**
   * Run `callback` in a transaction, or in the caller's when this Database
   * is already in one. `callback` gets the Database to run the
   * transaction's statements on.
   *
   * Inside `callback`, send every statement through the Database it gets
   * (or stores built on that one), never through this Database or stores
   * built on it: unlike PHP's PDO, those do not join the transaction. On a
   * pool (mysql2, pg) they run outside it, on another connection; on
   * NodeSqliteConnection they would wait for it forever, so it rejects
   * them.
   */
  atomically<T>(callback: (db: Database) => Promise<T>): Promise<T> {
    if (this.transactional) {
      return callback(this);
    }

    return this.connection.transaction((tx) => {
      const bound = new Database(this.connection, this.prefix);
      bound.executor = tx;
      bound.transactional = true;

      return callback(bound);
    });
  }
}

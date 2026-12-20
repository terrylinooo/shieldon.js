/**
 * The database connection the SQL stores run on: the counterpart of PHP's
 * PDO. Shieldon ships NodeSqliteConnection (`node:sqlite`); MySQL and
 * PostgreSQL work through a few lines over the driver of your choice
 * (README: "SQL stores").
 *
 * Statements use `?` positional placeholders, one per bound value in
 * order; an adapter for a driver that numbers them (`$1` in `pg`) rewrites
 * them. No statement Shieldon sends has a `?` anywhere else. Every value
 * from a request is bound, never spliced into the SQL.
 */

/** A value bound to a `?`: integers as integers, text as text. */
export type SqlValue = string | number | bigint | null;

/** One row of a result: column values by column name. */
export type SqlRow = Readonly<Record<string, unknown>>;

/** What a statement that returns no rows reports. */
export interface SqlResult {
  /** How many rows the statement inserted, changed or deleted (PDO `rowCount()`). */
  readonly changes: number;
}

/** Runs statements: a connection, or one transaction on it. */
export interface SqlExecutor {
  /** Run a statement and report the rows it changed. Rejects when the database reports an error. */
  run(sql: string, params?: readonly SqlValue[]): Promise<SqlResult>;

  /** Run a query and resolve to every row it returns, in order. Rejects when the database reports an error. */
  all(sql: string, params?: readonly SqlValue[]): Promise<readonly SqlRow[]>;
}

/** A connection, or a pool of them, to one database. */
export interface SqlConnection extends SqlExecutor {
  /** The PDO name of the database's driver: `mysql`, `pgsql` or `sqlite` (Dialect). */
  readonly driver: string;

  /**
   * Run `callback` in a transaction on one connection, given as `tx`:
   * commit when it resolves, roll back and reject with its error when it
   * rejects. Every statement of the transaction goes through `tx`.
   */
  transaction<T>(callback: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}

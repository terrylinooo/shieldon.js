import { AsyncLocalStorage } from 'node:async_hooks';
import type { DatabaseSyncOptions } from 'node:sqlite';
import { RuntimeError } from '../../errors.js';
import type { SqlConnection, SqlExecutor, SqlResult, SqlRow, SqlValue } from './sql-connection.js';

/** How NodeSqliteConnection.open() opens its database. */
export interface NodeSqliteOptions {
  /**
   * How long a statement waits for another connection's lock, in
   * milliseconds. Default 60000, as PDO's SQLite driver. node:sqlite is
   * synchronous, so the wait blocks the whole event loop, not only one
   * request: with several processes on one file, lower it (and use WAL),
   * or use MySQL or PostgreSQL.
   */
  timeout?: number;
}

/** A value node:sqlite binds. */
type SqliteInput = null | number | bigint | string | ArrayBufferView;

/**
 * The part of node:sqlite's `DatabaseSync` NodeSqliteConnection uses, so
 * its type declarations do not depend on the `node:sqlite` types of the
 * application's `@types/node`.
 */
export interface SqliteDatabase {
  prepare(sql: string): {
    run(...params: SqliteInput[]): { changes: number | bigint };
    all(...params: SqliteInput[]): unknown[];
  };
  exec(sql: string): void;
  close(): void;
}

/** A transaction NodeSqliteConnection opened, while its callback runs. */
interface OpenTransaction {
  open: boolean;
}

/**
 * A SqlConnection over the SQLite built into Node (`node:sqlite`).
 *
 * `node:sqlite` is loaded by open() on first use, so applications that do
 * not use SQLite never load it. Its calls are synchronous, so statements
 * are queued: while a transaction is open, statements outside it wait for
 * it to end instead of joining it. A statement sent on the connection
 * (not on `tx`) from inside a transaction's own callback would wait for
 * that transaction forever, so it is rejected instead: in
 * `Database.atomically()`, use the Database the callback gets, and stores
 * built on it.
 */
export class NodeSqliteConnection implements SqlConnection {
  readonly driver = 'sqlite';

  /** The end of the queue of statements and transactions. */
  private tail: Promise<unknown> = Promise.resolve();

  /** The transaction whose callback the current code runs in, if any. */
  private readonly current = new AsyncLocalStorage<OpenTransaction>();

  /** Wraps a `DatabaseSync` the caller opened. */
  constructor(private readonly database: SqliteDatabase) {}

  /**
   * Open a database file, or a private in-memory database (`:memory:`, the
   * default).
   */
  static async open(location = ':memory:', options: NodeSqliteOptions = {}): Promise<NodeSqliteConnection> {
    const sqlite = await import('node:sqlite');
    const settings: DatabaseSyncOptions = { timeout: options.timeout ?? 60_000 };

    return new NodeSqliteConnection(new sqlite.DatabaseSync(location, settings));
  }

  run(sql: string, params: readonly SqlValue[] = []): Promise<SqlResult> {
    return this.queued(() => this.runNow(sql, params));
  }

  all(sql: string, params: readonly SqlValue[] = []): Promise<readonly SqlRow[]> {
    return this.queued(() => this.allNow(sql, params));
  }

  transaction<T>(callback: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.queued(async () => {
      const state: OpenTransaction = { open: true };
      const guard = (): void => {
        if (!state.open) {
          throw new RuntimeError('The transaction is over.');
        }
      };
      const tx: SqlExecutor = {
        run: (sql, params = []) =>
          new Promise((resolve) => {
            guard();
            resolve(this.runNow(sql, params));
          }),
        all: (sql, params = []) =>
          new Promise((resolve) => {
            guard();
            resolve(this.allNow(sql, params));
          }),
      };

      this.database.exec('BEGIN');

      try {
        const result = await this.current.run(state, () => callback(tx));
        this.database.exec('COMMIT');

        return result;
      } catch (error) {
        this.database.exec('ROLLBACK');

        throw error;
      } finally {
        state.open = false;
      }
    });
  }

  /** Close the database. Statements after this reject. */
  close(): Promise<void> {
    return this.queued(() => {
      this.database.close();
    });
  }

  /** Run `task` after everything queued before it, whatever became of that. */
  private queued<T>(task: () => T | Promise<T>): Promise<T> {
    if (this.current.getStore()?.open === true) {
      return Promise.reject(
        new RuntimeError(
          'A statement was sent on the connection from inside one of its transactions, where it would wait for that transaction forever; send it on the transaction (in Database.atomically(), the Database the callback gets).',
        ),
      );
    }

    const result = this.tail.then(task);
    this.tail = result.catch(() => undefined);

    return result;
  }

  private runNow(sql: string, params: readonly SqlValue[]): SqlResult {
    const { changes } = this.database.prepare(sql).run(...NodeSqliteConnection.bind(params));

    return { changes: Number(changes) };
  }

  private allNow(sql: string, params: readonly SqlValue[]): readonly SqlRow[] {
    return this.database.prepare(sql).all(...NodeSqliteConnection.bind(params)) as SqlRow[];
  }

  /**
   * Integers bound as INTEGER (as bigint), not REAL, the way PDO binds
   * PARAM_INT; node:sqlite binds every number as a double.
   */
  private static bind(params: readonly SqlValue[]): SqliteInput[] {
    return params.map((value) => (typeof value === 'number' && Number.isSafeInteger(value) ? BigInt(value) : value));
  }
}

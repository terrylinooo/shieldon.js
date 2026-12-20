import type { SqlConnection, SqlExecutor, SqlResult, SqlRow, SqlValue } from '../../src/storage/sql/sql-connection.js';

/** One statement a RecordingConnection received. */
export interface RecordedStatement {
  sql: string;
  params: readonly SqlValue[];
  /** Whether it ran in a transaction. */
  tx: boolean;
}

/**
 * A SqlConnection that claims any driver, records every statement, and
 * answers queries from a script: the PHP tests' PDO subclass that claims
 * another driver, so the MySQL and PostgreSQL SQL can be checked without
 * those servers.
 */
export class RecordingConnection implements SqlConnection {
  readonly statements: RecordedStatement[] = [];

  /** Rows for the queries whose SQL contains a key, the first match wins; others get no rows. */
  readonly answers = new Map<string, readonly SqlRow[]>();

  changes = 1;

  constructor(readonly driver: string) {}

  run(sql: string, params: readonly SqlValue[] = []): Promise<SqlResult> {
    return this.record(sql, params, false).then(() => ({ changes: this.changes }));
  }

  all(sql: string, params: readonly SqlValue[] = []): Promise<readonly SqlRow[]> {
    return this.record(sql, params, false);
  }

  transaction<T>(callback: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return callback({
      run: (sql, params = []) => this.record(sql, params, true).then(() => ({ changes: this.changes })),
      all: (sql, params = []) => this.record(sql, params, true),
    });
  }

  /** The SQL of every statement, one string, whitespace runs collapsed. */
  sql(): string {
    return this.statements.map((statement) => statement.sql.replace(/\s+/g, ' ')).join('\n');
  }

  private record(sql: string, params: readonly SqlValue[], tx: boolean): Promise<readonly SqlRow[]> {
    this.statements.push({ sql, params, tx });

    for (const [key, rows] of this.answers) {
      if (sql.includes(key)) {
        return Promise.resolve(rows);
      }
    }

    return Promise.resolve([]);
  }
}

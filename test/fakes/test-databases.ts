import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Database } from '../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';
import type { SqlConnection } from '../../src/storage/sql/sql-connection.js';
import { SqlSchema } from '../../src/storage/sql/sql-schema.js';

/** A connection a test may close when it is done. */
export type TestConnection = SqlConnection & { close?: () => Promise<void> };

/**
 * Connections for the SQL contract tests (PHP TestDatabases): SQLite in
 * memory always, MySQL and PostgreSQL when SHIELDON_TEST_{MYSQL,PGSQL}_ADAPTER
 * names a module whose default export opens a SqlConnection (an adapter
 * over mysql2 or pg, as the README shows), since the package has no
 * database driver of its own.
 *
 * Each connection gets fresh tables under a random prefix, so parallel
 * runs can share one database server.
 */
export class TestDatabases {
  static readonly DIALECTS = ['sqlite', 'mysql', 'pgsql'] as const;

  static available(dialect: string): boolean {
    return dialect === 'sqlite' || TestDatabases.adapter(dialect) !== '';
  }

  /** A connection, or null when the dialect is not configured. */
  static async connection(dialect: string): Promise<TestConnection | null> {
    if (dialect === 'sqlite') {
      return NodeSqliteConnection.open();
    }

    const adapter = TestDatabases.adapter(dialect);

    if (adapter === '') {
      return null;
    }

    const module = (await import(pathToFileURL(adapter).href)) as { default: () => Promise<TestConnection> };

    return module.default();
  }

  /** A Database with freshly created tables, or null when the dialect is not configured. */
  static async create(dialect: string): Promise<Database | null> {
    const connection = await TestDatabases.connection(dialect);

    if (connection === null) {
      return null;
    }

    const db = new Database(connection, TestDatabases.prefix());
    await new SqlSchema(db).create();

    return db;
  }

  static prefix(): string {
    return `t${randomBytes(4).toString('hex')}_`;
  }

  static skipReason(dialect: string): string {
    return `Set SHIELDON_TEST_${dialect.toUpperCase()}_ADAPTER to run the ${dialect} tests.`;
  }

  private static adapter(dialect: string): string {
    return process.env[`SHIELDON_TEST_${dialect.toUpperCase()}_ADAPTER`] ?? '';
  }
}

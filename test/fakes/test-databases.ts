import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Database } from '../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';
import type { SqlConnection } from '../../src/storage/sql/sql-connection.js';
import { SqlSchema } from '../../src/storage/sql/sql-schema.js';

/** A connection a test may close when it is done. */
export type TestConnection = SqlConnection & { close?: () => Promise<void> };

const root = fileURLToPath(new URL('../../', import.meta.url));

/** The first line of the docs/guide/storage.md code block of each dialect's adapter. */
const DOCUMENTED: Readonly<Record<string, { first: string; driver: string }>> = {
  mysql: { first: '// mysql2', driver: 'mysql2' },
  pgsql: { first: '// pg:', driver: 'pg' },
};

/**
 * Connections for the SQL contract tests (PHP TestDatabases): SQLite in
 * memory always, MySQL and PostgreSQL when configured, since the package
 * has no database driver of its own:
 *
 * - SHIELDON_TEST_{MYSQL,PGSQL}_URL, a connection URL, runs the adapter
 *   docs/guide/storage.md shows (over mysql2 or pg, which must be installed),
 *   taken from the docs as written, so CI checks the documented code;
 * - SHIELDON_TEST_{MYSQL,PGSQL}_ADAPTER names a module of one's own whose
 *   default export opens a SqlConnection.
 *
 * Each connection gets fresh tables under a random prefix, so parallel
 * runs can share one database server.
 */
export class TestDatabases {
  static readonly DIALECTS = ['sqlite', 'mysql', 'pgsql'] as const;

  static available(dialect: string): boolean {
    return dialect === 'sqlite' || TestDatabases.adapter(dialect) !== '' || TestDatabases.url(dialect) !== '';
  }

  /** A connection, or null when the dialect is not configured. */
  static async connection(dialect: string): Promise<TestConnection | null> {
    if (dialect === 'sqlite') {
      return NodeSqliteConnection.open();
    }

    let adapter = TestDatabases.adapter(dialect);

    if (adapter === '' && TestDatabases.url(dialect) !== '') {
      adapter = TestDatabases.writeDocumentedAdapter(dialect);
    }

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
    const name = dialect.toUpperCase();

    return `Set SHIELDON_TEST_${name}_URL or SHIELDON_TEST_${name}_ADAPTER to run the ${dialect} tests.`;
  }

  /**
   * The adapter docs/guide/storage.md shows for `dialect`, as a module whose
   * default export opens a new pool on the URL in SHIELDON_TEST_<DIALECT>_URL
   * (in place of DATABASE_URL), and closes it with the connection.
   */
  static documentedAdapter(dialect: string): string {
    const documented = DOCUMENTED[dialect];

    if (documented === undefined) {
      throw new Error(`No documented adapter for ${dialect}.`);
    }

    const markdown = readFileSync(join(root, 'docs/guide/storage.md'), 'utf8');
    const block = [...markdown.matchAll(/^```ts\n([\s\S]*?)^```$/gm)]
      .map((match) => match[1] ?? '')
      .find((code) => code.startsWith(documented.first));

    if (!block?.includes('process.env.DATABASE_URL')) {
      throw new Error(`docs/guide/storage.md shows no ${documented.driver} adapter on DATABASE_URL.`);
    }

    const lines = block
      .replace('process.env.DATABASE_URL', `process.env.SHIELDON_TEST_${dialect.toUpperCase()}_URL`)
      .split('\n');
    const imports = lines.filter((line) => line.startsWith('import '));
    const body = lines.filter((line) => !line.startsWith('import '));

    return [
      ...imports,
      '',
      'export default async () => {',
      ...body.map((line) => (line === '' ? '' : `  ${line}`)),
      '  return { ...connection, close: () => pool.end() };',
      '};',
      '',
    ].join('\n');
  }

  /** Writes the documented adapter where it resolves the drivers from node_modules, and gives its path. */
  private static writeDocumentedAdapter(dialect: string): string {
    const dir = join(root, '.cache/sql-adapters');
    const path = join(dir, `${dialect}.ts`);

    if (!TestDatabases.written.has(path)) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, TestDatabases.documentedAdapter(dialect));
      TestDatabases.written.add(path);
    }

    return path;
  }

  private static readonly written = new Set<string>();

  private static adapter(dialect: string): string {
    return process.env[`SHIELDON_TEST_${dialect.toUpperCase()}_ADAPTER`] ?? '';
  }

  private static url(dialect: string): string {
    return process.env[`SHIELDON_TEST_${dialect.toUpperCase()}_URL`] ?? '';
  }
}

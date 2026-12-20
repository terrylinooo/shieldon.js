import { InvalidArgumentError } from '../errors.js';

/**
 * The SQL databases the SQL stores support, and the syntax that differs
 * between them. The values are the PDO driver names, which a SqlConnection
 * gives as its `driver`.
 */
export const Dialect = {
  MySql: 'mysql',
  PostgreSql: 'pgsql',
  Sqlite: 'sqlite',
} as const;

export type Dialect = (typeof Dialect)[keyof typeof Dialect];

/**
 * The dialect of a connection's driver name (PHP `Dialect::of(PDO)`).
 *
 * @throws {InvalidArgumentError} when the driver is not supported.
 */
export function dialectOf(driver: unknown): Dialect {
  switch (driver) {
    case Dialect.MySql:
    case Dialect.PostgreSql:
    case Dialect.Sqlite:
      return driver;
    default:
      throw new InvalidArgumentError(
        `The "${typeof driver === 'string' ? driver : '?'}" SQL driver is not supported; use mysql, pgsql or sqlite.`,
      );
  }
}

/**
 * Quote an identifier. Callers pass only identifiers they validated, so
 * this is about reserved words, not about escaping input.
 */
export function dialectQuote(dialect: Dialect, identifier: string): string {
  return dialect === Dialect.MySql ? `\`${identifier}\`` : `"${identifier}"`;
}

/**
 * An upsert: insert `columns`, or on a conflict on `keys` set `update` to
 * the values that were to be inserted.
 */
export function dialectUpsert(
  dialect: Dialect,
  table: string,
  columns: readonly string[],
  keys: readonly string[],
  update: readonly string[],
): string {
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;

  if (dialect === Dialect.MySql) {
    // VALUES(col) is deprecated since MySQL 8.0.20 but still works,
    // and MariaDB and MySQL 5.7 have no row alias (INSERT ... AS new).
    // Switch to the alias once those are no longer supported.
    return `${sql} ON DUPLICATE KEY UPDATE ${update.map((column) => `${column} = VALUES(${column})`).join(', ')}`;
  }

  return `${sql} ON CONFLICT (${keys.join(', ')}) DO UPDATE SET ${update.map((column) => `${column} = excluded.${column}`).join(', ')}`;
}

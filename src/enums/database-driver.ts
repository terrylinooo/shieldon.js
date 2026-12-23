/**
 * Where the configuration layer (`Shieldon.create()`) keeps every table:
 * the rules, logs, settings, edge state and the panel's accounts,
 * two-factor policy and sessions. The counterpart of the PHP package's
 * `database.connection`.
 *
 * `memory` keeps them in this process only, lost on restart and not shared
 * between processes: for tests and demos. `sqlite` opens a file with
 * `node:sqlite`; `mysql` and `pgsql` run on the app's own connection.
 */
export const DatabaseDriver = {
  Memory: 'memory',
  Sqlite: 'sqlite',
  MySql: 'mysql',
  PostgreSql: 'pgsql',
} as const;

export type DatabaseDriver = (typeof DatabaseDriver)[keyof typeof DatabaseDriver];

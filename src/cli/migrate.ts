import type { CommandContext, Report } from './admin.js';
import { openSource, type SourceArgs } from './config-source.js';

export const MIGRATE_USAGE = `Usage: shieldon migrate [options]

Create every table the configured stores need: the rules, logs, settings,
counters, edge state and the admin panel's accounts, sessions and files.
Idempotent: run it on each deploy, it also adds the indexes a newer version
brings.

Where the database is (one of):
  --sqlite <file>        A SQLite database (node:sqlite)
  --config <file.json>   A configuration, as Shieldon.create() takes
  --config <module>      A module whose default export is (or resolves to) one
  (neither)              The SHIELDON_DB_DRIVER, SHIELDON_DB_PATH, ... variables
  --prefix <prefix>      The table prefix ("shieldon_" by default; not with
                         shieldonCli())

Only the configuration's database is read (with the SHIELDON_DB_* variables):
the panel's secret key and the counters are the server's. For MySQL or
PostgreSQL, run it from a script of the app's, which gives it the connection:
shieldonCli() (README).

Options:
  -h, --help             Show this help
`;

/**
 * `shieldon migrate`: Shieldon.migrate() on the configured database (PHP
 * `php artisan migrate`).
 *
 * @internal Not exported from the package root.
 */
export class MigrateCommand {
  constructor(
    private readonly args: SourceArgs,
    private readonly report: Report,
    private readonly context: CommandContext,
  ) {}

  /** Run it; resolves to the exit code. */
  async run(): Promise<number> {
    try {
      const source = await openSource(this.args, this.context.config, this.context.env);

      if (source.kind === 'stores') {
        this.report.error(
          "A module of the panel's options gives stores, not a database: give a configuration ({ database, ... }) to migrate.",
        );

        return 1;
      }

      const { shieldon } = source;

      try {
        await shieldon.migrate();
        this.report.info(`The tables are ready (${shieldon.drivers.database}): ${shieldon.tables().join(', ')}.`);
      } finally {
        await shieldon.close();
      }
    } catch (error) {
      this.report.error(error instanceof Error ? error.message : 'The tables could not be created.');

      return 1;
    }

    return 0;
  }
}

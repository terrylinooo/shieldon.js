import { main, type MainOptions } from './main.js';
import type { CliIo } from './prompt.js';

/** How shieldonCli() runs: the app's configuration, the environment, the streams. */
export interface ShieldonCliOptions extends MainOptions {
  /** Standard input and output: the process's by default. */
  io?: CliIo;
}

/**
 * The `shieldon` command line as a function, for a script of the app's
 * that gives it what the stock command cannot open: the app's MySQL or
 * PostgreSQL connection, or its cache. `shieldon admin` and `shieldon
 * migrate` then run on that configuration; the SHIELDON_* variables still
 * fill in what it leaves out. Resolves to the exit code; the app closes
 * its own connection afterwards.
 *
 * ```ts
 * process.exitCode = await shieldonCli(process.argv.slice(2), {
 *   config: { database: { driver: 'mysql', connection } },
 * });
 * ```
 */
export function shieldonCli(argv: readonly string[], options: ShieldonCliOptions = {}): Promise<number> {
  const { io = process, ...rest } = options;

  return main(argv, io, rest);
}

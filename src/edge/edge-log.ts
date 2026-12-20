import { EdgeSyncFailedError } from './edge-sync-failed.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

/**
 * Receives each failure of the edge module and where it happened: the
 * provider's name ("cloudflare"). It may be async; EdgeProviders waits
 * for it. What it throws or rejects with is logged, never thrown.
 */
export type EdgeReport = (error: Error, source: string) => void | Promise<void>;

/**
 * Safe text for the edge module's failures, as AlertLog is for alerts.
 *
 * Only the messages Core vouches for (EdgeSyncFailedError,
 * InvalidEdgeSettingError) are quoted. Anything else, such as an HTTP
 * client's error from an EdgeHttp of your own or a database error from
 * the rule repository, may quote a URL, a header or a DSN, so only its
 * class is named.
 */
export class EdgeLog {
  /**
   * Hand `error` to `report`, or write it to the process's standard
   * error without one (PHP's error_log()). Never rejects.
   *
   * @param source The provider's name ("cloudflare").
   * @param what What failed, for the log: 'set up the edge provider "cloudflare"'.
   * @internal
   */
  static async report(report: EdgeReport | null, error: Error, source: string, what: string): Promise<void> {
    if (report === null) {
      EdgeLog.write(`Shieldon could not ${what}: ${EdgeLog.describe(error)}`);

      return;
    }

    try {
      await report(error, source);
    } catch {
      EdgeLog.write(`Shieldon could not ${what}, and the report closure failed too.`);
    }
  }

  /**
   * What `error` says, safe to log: the message of Core's own edge
   * errors, the class of any other ("an exception" for an anonymous class
   * or a value that is not an object).
   */
  static describe(error: unknown): string {
    if (error instanceof EdgeSyncFailedError || error instanceof InvalidEdgeSettingError) {
      return error.message;
    }

    const name =
      typeof error === 'object' && error !== null
        ? (error as { constructor?: { name?: unknown } }).constructor?.name
        : undefined;

    return typeof name === 'string' && name !== '' ? name : 'an exception';
  }

  private static write(line: string): void {
    process.stderr.write(`${line}\n`);
  }
}

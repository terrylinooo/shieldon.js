import { RuntimeError } from '../errors.js';
import { AlertFailedError } from './alert-failed.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';

/**
 * Receives each failure of the alert module and where it happened: the
 * channel's name, or "@throttle" or "@writer". It may be async: the
 * listener's handle() and flush(), and DeferredAlerts' send(), wait for
 * it before they resolve. AlertChannels.build() is sync and does not
 * wait for it. What it throws or rejects with is logged, never thrown
 * into the request.
 */
export type AlertReport = (error: Error, source: string) => void | Promise<void>;

/**
 * Hands the alert module's failures to a report callback, or writes them
 * to the process's standard error without one (PHP's error_log()), and
 * never throws.
 *
 * Only the messages Core vouches for (AlertFailedError,
 * InvalidAlertSettingError) are logged in full. Anything else, such as an
 * HTTP client's error thrown by your own sender, may quote a webhook URL
 * or a bot token, so only its class is named. describe() is public for a
 * report callback of your own, so it logs the same safe text.
 */
export class AlertLog {
  /**
   * Hand `error` to `report`, and settle once the callback has: the
   * listener's handle(), flush() and DeferredAlerts' send() await it, so
   * an async report (a database write) is done when they resolve. Never
   * rejects.
   *
   * @param source The channel's name, or "@throttle" or "@writer".
   * @param what What failed, for the log: "send an alert through slack".
   * @internal
   */
  static async report(report: AlertReport | null, error: Error, source: string, what: string): Promise<void> {
    if (report === null) {
      AlertLog.write(`Shieldon could not ${what}: ${AlertLog.describe(error)}`);

      return;
    }

    try {
      await report(error, source);
    } catch {
      // What either error says may be anything; the source's name is safe.
      AlertLog.write(`Shieldon could not ${what}, and the report closure failed too.`);
    }
  }

  /**
   * What `error` says, safe to log: the message of Core's own errors, the
   * class of any other, which may quote a webhook URL or a bot token.
   */
  static describe(error: unknown): string {
    if (error instanceof AlertFailedError || error instanceof InvalidAlertSettingError) {
      return error.message;
    }

    const name =
      typeof error === 'object' && error !== null
        ? (error as { constructor?: { name?: unknown } }).constructor?.name
        : undefined;

    return typeof name === 'string' && name !== '' ? name : 'an exception';
  }

  /**
   * `error` itself, or an error in its place when something that is not
   * an Error was thrown, whose text is never kept (it may be a secret).
   *
   * @internal
   */
  static asError(error: unknown): Error {
    return error instanceof Error ? error : new RuntimeError('A value that is not an Error was thrown.');
  }

  private static write(line: string): void {
    process.stderr.write(`${line}\n`);
  }
}

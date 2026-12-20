import type { AlertKind } from '../enums/alert-kind.js';
import { InvalidArgumentError } from '../errors.js';
import { assertInt } from '../support/php.js';

/**
 * Alerts of one kind that AlertThrottle held back, from the start of the
 * first window that held one back to the end of the last.
 */
export class Suppressed {
  readonly #from: number;

  readonly #until: number;

  /**
   * @param count How many were held back, at least one.
   * @param from When the first of the windows opened.
   * @param until When the last of them closed.
   * @throws {InvalidArgumentError} for a count below one.
   */
  constructor(
    readonly kind: AlertKind,
    readonly count: number,
    from: Date,
    until: Date,
  ) {
    assertInt(count, 'count');

    if (count < 1) {
      throw new InvalidArgumentError(`A summary counts at least one alert held back, ${String(count)} given.`);
    }

    this.#from = from.getTime();
    this.#until = until.getTime();
    Object.freeze(this);
  }

  /** When the first of the windows opened; a new Date on each read. */
  get from(): Date {
    return new Date(this.#from);
  }

  /** When the last of the windows closed; a new Date on each read. */
  get until(): Date {
    return new Date(this.#until);
  }
}

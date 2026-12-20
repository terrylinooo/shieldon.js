import { InvalidArgumentError } from '../errors.js';
import { assertInt } from '../support/php.js';

/** When a temporary ban becomes a permanent one (PHP named arguments). */
export interface EscalationOptions {
  /** Quick requests while banned, the one that escalates included. Default 10. */
  attempts?: number;
  /** The most seconds between two requests that count as quick. Default 5. */
  within?: number;
  /** A pause longer than this many seconds starts the count over. Default 1800. */
  resetAfter?: number;
}

/**
 * When a temporary ban becomes a permanent one (2.x "failed attempts in a
 * row", data circle).
 *
 * A temporarily banned visitor who keeps sending requests, each at most
 * `within` seconds after the previous one, is a script rather than a
 * person reading a challenge page. After `attempts` such requests the ban
 * becomes permanent. A pause longer than `resetAfter` seconds starts the
 * count over. 2.x defaults: 10 attempts, 5 seconds, 1800 seconds; 2.x left
 * escalation off unless configured, and so does 3.x.
 *
 * `attempts` includes the request that triggers the escalation: with 10,
 * the 10th quick request after the ban is denied. 2.x compared its buffer
 * with the count before the current request, so its buffer of 10 denied
 * the 11th; set 11 here for the exact 2.x threshold.
 *
 * A permanent ban has no expiry. Shared IP addresses (NAT, offices,
 * mobile carriers) and pages that fire many requests at once can reach
 * the threshold without any script involved.
 */
export class Escalation {
  readonly attempts: number;
  readonly within: number;
  readonly resetAfter: number;

  /**
   * @throws {InvalidArgumentError} when a value is below one or `resetAfter` is below `within`.
   */
  constructor(options: EscalationOptions = {}) {
    const { attempts = 10, within = 5, resetAfter = 1800 } = options;

    for (const [name, value] of [
      ['attempts', attempts],
      ['within', within],
      ['resetAfter', resetAfter],
    ] as const) {
      assertInt(value, name);

      if (value < 1) {
        throw new InvalidArgumentError(`Escalation ${name} must be at least 1, ${String(value)} given.`);
      }
    }

    if (resetAfter < within) {
      throw new InvalidArgumentError('Escalation resetAfter must not be shorter than within.');
    }

    this.attempts = attempts;
    this.within = within;
    this.resetAfter = resetAfter;
    Object.freeze(this);
  }
}

import { InvalidArgumentError } from '../errors.js';
import { assertInt } from '../support/php.js';

/**
 * A hundred years: the longest ban (PHP `BanIp::MAX_SECONDS`); longer is
 * a ban for good. `BanIp.MAX_SECONDS` (stage 6) is this value.
 *
 * @internal Not exported from the package root.
 */
export const MAX_BAN_SECONDS = 3_153_600_000;

/**
 * The ban a deny verdict asks for (Verdict.deny(reason, { ban })): the
 * Firewall stores it through RequestedBans, so the stage that asks stays
 * free of side effects and the panel's dry run may run it. A stage that
 * asks for bans says so in its description (StageDescription.bans), so
 * the order check can warn about the stages that can allow below it.
 *
 * A ban may wait for more than one such request (waitingFor()): with
 * `after` above 1, RequestedBans counts the requests that asked for it,
 * by client and reason, and stores the ban once `after` of them came
 * within `within` seconds or so (see RequestedBans). Each of them is
 * denied all the same.
 */
export class BanRequest {
  /** The most requests a ban may wait for. */
  static readonly MAX_AFTER = 100;

  /** The longest window those requests may be counted in: a day. */
  static readonly MAX_WITHIN = 86400;

  /** The window the requests are counted in; null when `after` is 1. */
  readonly within: number | null;

  /**
   * @param seconds How long the ban lasts; null for good.
   * @param after How many requests asking for it, within `within` seconds, the ban waits for; 1 bans at the first.
   * @param within The window those requests are counted in, in seconds; needed when `after` is above 1.
   *
   * @throws {InvalidArgumentError} when `seconds` is not between 1 and MAX_BAN_SECONDS, or `after` or `within` is out of range.
   */
  constructor(
    readonly seconds: number | null,
    readonly after = 1,
    within: number | null = null,
  ) {
    if (seconds !== null) {
      assertInt(seconds, 'seconds');
    }

    assertInt(after, 'after');

    if (within !== null) {
      assertInt(within, 'within');
    }

    if (seconds !== null && (seconds < 1 || seconds > MAX_BAN_SECONDS)) {
      throw new InvalidArgumentError(
        `A ban must last between 1 and ${String(MAX_BAN_SECONDS)} seconds (null for good), ${String(seconds)} given.`,
      );
    }

    if (after < 1 || after > BanRequest.MAX_AFTER) {
      throw new InvalidArgumentError(
        `A ban may wait for between 1 and ${String(BanRequest.MAX_AFTER)} requests, ${String(after)} given.`,
      );
    }

    if (after > 1 && (within === null || within < 1 || within > BanRequest.MAX_WITHIN)) {
      throw new InvalidArgumentError(
        `A ban that waits for ${String(after)} requests needs a window of between 1 and ${String(BanRequest.MAX_WITHIN)} seconds, ${within === null ? 'none' : String(within)} given.`,
      );
    }

    this.within = after > 1 ? within : null;
    Object.freeze(this);
  }

  static forGood(): BanRequest {
    return new BanRequest(null);
  }

  /**
   * @throws {InvalidArgumentError} when `seconds` is out of range.
   */
  static for(seconds: number): BanRequest {
    return new BanRequest(seconds);
  }

  /**
   * This ban, stored only at the `after`-th request asking for it within
   * `within` seconds.
   *
   * @throws {InvalidArgumentError} when `after` or `within` is out of range.
   */
  waitingFor(after: number, within: number): BanRequest {
    return new BanRequest(this.seconds, after, within);
  }
}

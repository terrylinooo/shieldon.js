import { assertInt } from '../support/php.js';

/**
 * Whole-second UTC times, the precision every store keeps.
 *
 * Stores save times as Unix timestamps, so records are built with these
 * helpers: a record read back from any store equals the one saved.
 */
export class Timestamp {
  /** The largest number of seconds either side of 1970 a Date holds (ECMA-262: 8.64e15 ms). */
  static readonly MAX_SECONDS = 8_640_000_000_000;

  /**
   * @throws {RangeError} beyond +/- {@link Timestamp.MAX_SECONDS} (about 273,790 years), which a Date cannot hold; PHP's 64-bit DateTimeImmutable goes further.
   */
  static at(timestamp: number): Date {
    assertInt(timestamp, 'timestamp');

    if (Math.abs(timestamp) > Timestamp.MAX_SECONDS) {
      throw new RangeError(`timestamp must be within +/-${String(Timestamp.MAX_SECONDS)}, ${String(timestamp)} given.`);
    }

    return new Date(timestamp * 1000);
  }

  static truncate(time: Date): Date {
    return Timestamp.at(Timestamp.of(time));
  }

  static nullable(timestamp: number | null): Date | null {
    return timestamp === null ? null : Timestamp.at(timestamp);
  }

  /** The Unix timestamp of a time, in whole seconds (PHP `getTimestamp()`). */
  static of(time: Date): number {
    return Math.floor(time.getTime() / 1000);
  }
}

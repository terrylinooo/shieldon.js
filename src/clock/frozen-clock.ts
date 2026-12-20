import type { Clock } from '../contracts/clock.js';
import { assertInt } from '../support/php.js';
import { Timestamp } from './timestamp.js';

/**
 * A clock that only moves when told to. Meant for tests.
 */
export class FrozenClock implements Clock {
  private current: Date;

  /** @param now A time, or a Unix timestamp in seconds. */
  constructor(now: Date | number = 0) {
    this.current = FrozenClock.toDate(now);
  }

  /** The frozen time; a copy, so a caller cannot move the clock by mutating it. */
  now(): Date {
    return new Date(this.current.getTime());
  }

  set(now: Date | number): void {
    this.current = FrozenClock.toDate(now);
  }

  advance(seconds: number): void {
    assertInt(seconds, 'seconds');
    this.current = new Date(this.current.getTime() + seconds * 1000);
  }

  private static toDate(now: Date | number): Date {
    return typeof now === 'number' ? Timestamp.at(now) : new Date(now.getTime());
  }
}

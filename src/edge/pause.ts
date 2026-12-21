import { setTimeout as sleep } from 'node:timers/promises';
import { assertInt } from '../support/php.js';

/**
 * Waits the given milliseconds, between two polls of a change a provider
 * is still applying or before a throttled request is tried again. May be
 * async; the drivers await it.
 */
export type EdgePause = (millis: number) => void | Promise<void>;

/** The longest delay one Node timer takes; a longer one fires after 1 ms, with a TimeoutOverflowWarning. */
export const MAX_TIMER_MILLIS = 2_147_483_647;

/**
 * A pause over `wait`, a timer of at most MAX_TIMER_MILLIS: a longer pause
 * is waited in steps, so it lasts as long as asked, as PHP's usleep()
 * does, and does not fire at once (a poll loop would spin).
 *
 * @internal Not exported from the package root.
 */
export function timerPause(wait: (millis: number) => Promise<unknown>): EdgePause {
  return async (millis) => {
    let left = millis;

    do {
      const step = Math.min(left, MAX_TIMER_MILLIS);

      await wait(step);
      left -= step;
    } while (left > 0);
  };
}

/**
 * The drivers' default pause: a timer (PHP usleep()).
 *
 * @internal Not exported from the package root.
 */
export const sleepPause: EdgePause = timerPause(sleep);

/**
 * Checks the integer settings a driver takes: PHP's `int` parameters
 * refuse a float with a TypeError.
 *
 * @internal Not exported from the package root.
 */
export function assertInts(values: Readonly<Record<string, number>>): void {
  for (const [name, value] of Object.entries(values)) {
    assertInt(value, name);
  }
}

import { setTimeout as sleep } from 'node:timers/promises';
import { assertInt } from '../support/php.js';

/**
 * Waits the given milliseconds, between two polls of a change a provider
 * is still applying or before a throttled request is tried again. May be
 * async; the drivers await it.
 */
export type EdgePause = (millis: number) => void | Promise<void>;

/**
 * The drivers' default pause: a timer (PHP usleep()).
 *
 * @internal Not exported from the package root.
 */
export const sleepPause: EdgePause = (millis) => sleep(millis);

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

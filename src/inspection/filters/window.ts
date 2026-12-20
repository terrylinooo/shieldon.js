import { Timestamp } from '../../clock/timestamp.js';
import type { Clock } from '../../contracts/clock.js';
import type { CounterStore } from '../../contracts/counter-store.js';
import { InvalidArgumentError } from '../../errors.js';
import { assertInt } from '../../support/php.js';

/**
 * A fixed time window aligned to the Unix epoch, counted in a CounterStore.
 *
 * The window number is part of the key, so each window starts from zero
 * whether or not the store has expired the previous counter yet.
 *
 * @internal Not exported from the package root.
 */
export class Window {
  constructor(
    private readonly counters: CounterStore,
    private readonly clock: Clock,
    readonly seconds: number,
  ) {
    assertInt(seconds, 'window');

    if (seconds < 1) {
      throw new InvalidArgumentError(`A window must last at least one second, ${String(seconds)} given.`);
    }

    Object.freeze(this);
  }

  /**
   * Count one hit for `subject` and resolve to the hits so far in this
   * window and the seconds until the window closes.
   */
  async hit(name: string, subject: string): Promise<[number, number]> {
    const now = Timestamp.of(this.clock.now());
    const index = Math.floor(now / this.seconds);
    const hits = await this.counters.increment(this.key(name, subject, index), this.seconds);

    return [hits, (index + 1) * this.seconds - now];
  }

  /** Start the count of `subject` in the current window over. */
  forget(name: string, subject: string): Promise<void> {
    return this.counters.forget(this.key(name, subject, Math.floor(Timestamp.of(this.clock.now()) / this.seconds)));
  }

  private key(name: string, subject: string, index: number): string {
    return `shieldon:${name}:${String(this.seconds)}:${String(index)}:${subject}`;
  }
}

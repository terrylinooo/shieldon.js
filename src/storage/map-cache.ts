import { SystemClock } from '../clock/system-clock.js';
import type { Cache } from '../contracts/cache.js';
import type { Clock } from '../contracts/clock.js';
import { settle } from '../support/promise.js';

/** What MapCache is built with. */
export interface MapCacheOptions {
  /** Reads the time entries expire by. Default SystemClock. */
  clock?: Clock;
}

interface Entry {
  value: unknown;
  /** Unix milliseconds, or null for an entry that never expires. */
  expires: number | null;
}

/**
 * A Cache that lives in the current Node process: for tests, and for a
 * server run as a single process. The processes of a cluster each keep
 * their own.
 *
 * Values are copied (structuredClone) on the way in and out, so a value
 * read back equals the one stored and changing either changes nothing in
 * the cache. A TTL of zero or less deletes the key, as in PSR-16. Expired
 * entries are dropped when read and swept every SWEEP_EVERY writes.
 */
export class MapCache implements Cache {
  private static readonly SWEEP_EVERY = 1000;

  private readonly entries = new Map<string, Entry>();

  private writes = 0;

  private readonly clock: Clock;

  constructor(options: MapCacheOptions = {}) {
    this.clock = options.clock ?? new SystemClock();
  }

  get(key: string): Promise<unknown> {
    return settle(() => {
      const entry = this.entries.get(key);

      if (entry === undefined) {
        return undefined;
      }

      if (entry.expires !== null && entry.expires <= this.clock.now().getTime()) {
        this.entries.delete(key);

        return undefined;
      }

      return structuredClone(entry.value);
    });
  }

  set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    return settle(() => {
      if (ttlSeconds !== undefined && ttlSeconds <= 0) {
        this.entries.delete(key);

        return;
      }

      const now = this.clock.now().getTime();

      if (++this.writes % MapCache.SWEEP_EVERY === 0) {
        this.sweep(now);
      }

      this.entries.set(key, {
        value: structuredClone(value),
        expires: ttlSeconds === undefined ? null : now + ttlSeconds * 1000,
      });
    });
  }

  delete(key: string): Promise<void> {
    return settle(() => {
      this.entries.delete(key);
    });
  }

  private sweep(now: number): void {
    for (const [key, entry] of this.entries) {
      if (entry.expires !== null && entry.expires <= now) {
        this.entries.delete(key);
      }
    }
  }
}

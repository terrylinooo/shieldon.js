import { SystemClock } from '../../clock/system-clock.js';
import { Timestamp } from '../../clock/timestamp.js';
import type { Cache } from '../../contracts/cache.js';
import type { Clock } from '../../contracts/clock.js';
import type { CounterStore } from '../../contracts/counter-store.js';
import { InvalidArgumentError } from '../../errors.js';
import { sha256Hex } from '../../support/crypto.js';
import { assertInt, isPhpArray } from '../../support/php.js';
import { Pool } from '../pool.js';

const PREFIX = /^[A-Za-z0-9_.]{0,16}$/;

/** What CacheCounterStore is built with besides its cache (PHP named arguments). */
export interface CacheCounterStoreOptions {
  clock?: Clock;
  /** Up to 16 of `[A-Za-z0-9_.]`. Default `shieldon.`. */
  prefix?: string;
}

/**
 * A CounterStore in any Cache (MapCache, FileCache, or an adapter over
 * Redis, Memcached, ...).
 *
 * A Cache has no atomic increment: each update is a read followed by a
 * write, so requests racing on the same counter can lose a count. Use it
 * where requests for one client rarely overlap, or when no better store is
 * at hand; SqlCounterStore is atomic.
 *
 * Only counters and pools live here. Rules, logs and settings must not be
 * evicted, which a cache is free to do, so they have no cache store.
 *
 * Cache keys are the prefix and the first 40 hex digits of a SHA-256 of
 * the Shieldon key, so they stay within the characters and the 64 bytes
 * every cache accepts. Pool members are stored as SHA-256 hashes (Pool), so
 * session ids never reach the cache. A counter is stored as
 * `[value, expires]` (Unix seconds), a pool as a plain object of member
 * hashes to when they were last seen, in the order they joined.
 */
export class CacheCounterStore implements CounterStore {
  private readonly clock: Clock;

  private readonly prefix: string;

  /**
   * @throws {InvalidArgumentError} when the prefix is longer than 16 or has characters other than [A-Za-z0-9_.].
   */
  constructor(
    private readonly cache: Cache,
    options: CacheCounterStoreOptions = {},
  ) {
    const prefix = options.prefix ?? 'shieldon.';

    if (!PREFIX.test(prefix)) {
      throw new InvalidArgumentError(`The cache key prefix must be up to 16 of [A-Za-z0-9_.], "${prefix}" given.`);
    }

    this.clock = options.clock ?? new SystemClock();
    this.prefix = prefix;
  }

  async increment(key: string, ttl: number): Promise<number> {
    CacheCounterStore.assertTtl(ttl);
    const now = this.now();
    const cacheKey = this.key('c', key);
    const [value, expires] = (await this.counter(cacheKey, now)) ?? [0, now + ttl];

    await this.cache.set(cacheKey, [value + 1, expires], expires - now);

    return value + 1;
  }

  async get(key: string): Promise<number> {
    return (await this.counter(this.key('c', key), this.now()))?.[0] ?? 0;
  }

  async forget(key: string): Promise<void> {
    await this.cache.delete(this.key('c', key));
  }

  async touch(pool: string, member: string, ttl: number): Promise<number> {
    CacheCounterStore.assertTtl(ttl);
    const now = this.now();
    const cacheKey = this.key('p', pool);
    const stored = await this.cache.get(cacheKey);

    const [members, position] = Pool.touch(
      isPhpArray(stored) && !Array.isArray(stored) ? (stored as Readonly<Record<string, unknown>>) : {},
      member,
      now,
      ttl,
    );

    // One second longer than a member's idle limit, so a member idle
    // exactly `ttl` is still found, as the contract says.
    await this.cache.set(cacheKey, Object.fromEntries(members), ttl + 1);

    return position;
  }

  async forgetPool(pool: string): Promise<void> {
    await this.cache.delete(this.key('p', pool));
  }

  /**
   * The live value and expiry of a counter, or null when it is missing,
   * expired or corrupt. The expiry is checked here as well as by the
   * cache, because a cache may round TTLs or keep entries a little longer.
   */
  private async counter(cacheKey: string, now: number): Promise<[number, number] | null> {
    const stored = await this.cache.get(cacheKey);

    if (!Array.isArray(stored)) {
      return null;
    }

    const [value, expires] = stored as unknown[];

    return Number.isSafeInteger(value) && Number.isSafeInteger(expires) && (expires as number) > now
      ? [value as number, expires as number]
      : null;
  }

  private key(kind: string, name: string): string {
    return `${this.prefix}${kind}.${sha256Hex(name).slice(0, 40)}`;
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }

  private static assertTtl(ttl: number): void {
    assertInt(ttl, 'ttl');

    if (ttl < 1) {
      throw new InvalidArgumentError(`The TTL must be at least one second, ${String(ttl)} given.`);
    }
  }
}

import { SystemClock } from '../clock/system-clock.js';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import { InvalidArgumentError } from '../errors.js';
import { assertInt } from '../support/php.js';
import { settle } from '../support/promise.js';
import { Pool } from './pool.js';

interface Counter {
  value: number;
  expires: number;
}

/**
 * A CounterStore that lives in the current Node process.
 *
 * Good for tests and for a server run as a single process. The processes
 * of a cluster (node:cluster, PM2, several containers) each keep their own
 * counts, so a client spread over them trips the filters later; use a
 * shared store there.
 *
 * Expired counters are dropped when read and swept every SWEEP_EVERY writes,
 * so memory stays bounded by the number of active visitors. touch() walks the
 * whole pool, which is fine in memory but not a model for a shared store.
 */
export class InMemoryCounterStore implements CounterStore {
  private static readonly SWEEP_EVERY = 1000;

  private readonly counters = new Map<string, Counter>();

  /** Members in the order they joined, mapped to when they were last seen. */
  private readonly pools = new Map<string, Map<string, number>>();

  /** The TTL each pool was last touched with, for sweeping. */
  private readonly poolTtls = new Map<string, number>();

  private writes = 0;

  constructor(private readonly clock: Clock = new SystemClock()) {}

  increment(key: string, ttl: number): Promise<number> {
    return settle(() => {
      this.assertTtl(ttl);
      const now = this.now();
      this.countWrite(now);
      let counter = this.counters.get(key);

      if (counter === undefined || counter.expires <= now) {
        counter = { value: 0, expires: now + ttl };
        this.counters.set(key, counter);
      }

      return ++counter.value;
    });
  }

  get(key: string): Promise<number> {
    return settle(() => {
      const counter = this.counters.get(key);

      if (counter === undefined) {
        return 0;
      }

      if (counter.expires <= this.now()) {
        this.counters.delete(key);

        return 0;
      }

      return counter.value;
    });
  }

  forget(key: string): Promise<void> {
    return settle(() => {
      this.counters.delete(key);
    });
  }

  touch(pool: string, member: string, ttl: number): Promise<number> {
    return settle(() => {
      this.assertTtl(ttl);
      const now = this.now();
      this.countWrite(now);
      const [members, position] = Pool.touch(this.pools.get(pool) ?? new Map<string, number>(), member, now, ttl);
      this.pools.set(pool, members);
      this.poolTtls.set(pool, ttl);

      return position;
    });
  }

  forgetPool(pool: string): Promise<void> {
    return settle(() => {
      this.pools.delete(pool);
      this.poolTtls.delete(pool);
    });
  }

  private countWrite(now: number): void {
    if (++this.writes % InMemoryCounterStore.SWEEP_EVERY === 0) {
      this.sweep(now);
    }
  }

  private sweep(now: number): void {
    for (const [key, counter] of this.counters) {
      if (counter.expires <= now) {
        this.counters.delete(key);
      }
    }

    for (const [pool, members] of this.pools) {
      const ttl = this.poolTtls.get(pool) ?? 0;

      for (const [member, seen] of members) {
        if (now - seen > ttl) {
          members.delete(member);
        }
      }

      if (members.size === 0) {
        this.pools.delete(pool);
        this.poolTtls.delete(pool);
      }
    }
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }

  private assertTtl(ttl: number): void {
    assertInt(ttl, 'ttl');

    if (ttl < 1) {
      throw new InvalidArgumentError(`The TTL must be at least one second, ${String(ttl)} given.`);
    }
  }
}

import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import { sha256Hex } from '../support/crypto.js';
import type { Account } from './account.js';

/**
 * Counts in fixed windows of a CounterStore: a count of `key` lives in
 * the window of `decay` seconds the clock is in (the window is part of
 * the key, as the store asks), and starts from zero in the next.
 *
 * Laravel's RateLimiter starts a window at the first hit instead; a
 * fixed window keeps to the CounterStore's operations, which every store
 * of the package (memory, SQL, a cache) makes atomic. The cost: a burst
 * across a window's edge can reach twice a limit (5 wrong passwords in
 * the last second of a minute and 5 in the first of the next; 15 wrong
 * codes before a 900-second edge and 15 after), PANEL.md says so.
 *
 * @internal Not exported from the package root.
 */
export class WindowCounter {
  constructor(
    private readonly store: CounterStore,
    private readonly clock: Clock,
  ) {}

  /** Count one more; resolves to the count, this one included. */
  hit(key: string, decay: number): Promise<number> {
    return this.store.increment(this.windowKey(key, decay), decay);
  }

  attempts(key: string, decay: number): Promise<number> {
    return this.store.get(this.windowKey(key, decay));
  }

  clear(key: string, decay: number): Promise<void> {
    return this.store.forget(this.windowKey(key, decay));
  }

  /** Seconds until the window ends: at least 1. */
  availableIn(decay: number): number {
    return decay - (this.now() % decay);
  }

  private windowKey(key: string, decay: number): string {
    return `${key}:${String(Math.floor(this.now() / decay))}`;
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }
}

/**
 * Slows down password and code guessing on the panel (PHP
 * `LoginThrottle`), as the contract's README ("Rate limits") counts:
 * wrong passwords per username and address (5 a minute) and per address
 * (20 a minute), an unknown username counted as a known one; wrong codes,
 * and passwords given again, per account and address (5 a minute) and per
 * account (15 in 15 minutes). A right password clears the username's
 * count, not the address's; a right code clears the account's counts.
 *
 * @internal Not exported from the package root.
 */
export class LoginThrottle {
  static readonly PER_USERNAME = 5;
  static readonly PER_ADDRESS = 20;
  static readonly CODES = 5;
  static readonly CODES_PER_ACCOUNT = 15;
  static readonly ACCOUNT_DECAY_SECONDS = 900;
  static readonly DECAY_SECONDS = 60;

  constructor(private readonly counter: WindowCounter) {}

  /** Seconds to wait before the next password, or 0. */
  async passwordWait(ip: string, username: string): Promise<number> {
    return this.wait([
      [this.userKey(ip, username), LoginThrottle.PER_USERNAME, LoginThrottle.DECAY_SECONDS],
      [this.addressKey(ip), LoginThrottle.PER_ADDRESS, LoginThrottle.DECAY_SECONDS],
    ]);
  }

  async failedPassword(ip: string, username: string): Promise<void> {
    await this.counter.hit(this.userKey(ip, username), LoginThrottle.DECAY_SECONDS);
    await this.counter.hit(this.addressKey(ip), LoginThrottle.DECAY_SECONDS);
  }

  passed(ip: string, username: string): Promise<void> {
    return this.counter.clear(this.userKey(ip, username), LoginThrottle.DECAY_SECONDS);
  }

  /** Seconds to wait before the next code (or password given again), or 0. */
  async codeWait(ip: string, account: Account): Promise<number> {
    return this.wait([
      [this.accountKey(account), LoginThrottle.CODES_PER_ACCOUNT, LoginThrottle.ACCOUNT_DECAY_SECONDS],
      [this.codeKey(ip, account), LoginThrottle.CODES, LoginThrottle.DECAY_SECONDS],
    ]);
  }

  async failedCode(ip: string, account: Account): Promise<void> {
    await this.counter.hit(this.codeKey(ip, account), LoginThrottle.DECAY_SECONDS);
    await this.counter.hit(this.accountKey(account), LoginThrottle.ACCOUNT_DECAY_SECONDS);
  }

  async passedCode(ip: string, account: Account): Promise<void> {
    await this.counter.clear(this.codeKey(ip, account), LoginThrottle.DECAY_SECONDS);
    await this.counter.clear(this.accountKey(account), LoginThrottle.ACCOUNT_DECAY_SECONDS);
  }

  private async wait(limits: readonly (readonly [key: string, max: number, decay: number])[]): Promise<number> {
    for (const [key, max, decay] of limits) {
      if ((await this.counter.attempts(key, decay)) >= max) {
        return this.counter.availableIn(decay);
      }
    }

    return 0;
  }

  private userKey(ip: string, username: string): string {
    return `panel-login:${sha256Hex(`${username.trim().toLowerCase()}|${ip}`)}`;
  }

  private addressKey(ip: string): string {
    return `panel-login-ip:${sha256Hex(ip)}`;
  }

  private accountKey(account: Account): string {
    return `panel-login-account:${String(account.id)}`;
  }

  private codeKey(ip: string, account: Account): string {
    return `panel-login-code:${sha256Hex(`${String(account.id)}|${ip}`)}`;
  }
}

/** A route's rate limit, the contract's `x-shieldon-throttle`. */
export interface RouteLimit {
  readonly limit: number;
  readonly minutes: number;
  /** Operations of one bucket share one counter. */
  readonly bucket: string;
}

/** What a route's limit says of a request. */
export interface RouteCount {
  /** Whether the request is past the limit (it is then not counted). */
  refused: boolean;
  /** X-RateLimit-Limit and X-RateLimit-Remaining (and Retry-After on a refusal). */
  headers: Record<string, string>;
}

/**
 * The routes' rate limits (Laravel's ThrottleRequests on the PHP
 * panel's routes): a counter per bucket and client address. Every
 * request is counted, in one atomic increment, and the count decides:
 * past the limit it is refused, so requests that come at once cannot
 * all slip under it; otherwise its answer says how many are left. (A
 * refused request counted changes nothing: the window refuses every
 * later one anyway, and the next starts from zero.)
 *
 * @internal Not exported from the package root.
 */
export class RouteThrottle {
  constructor(private readonly counter: WindowCounter) {}

  async count(limit: RouteLimit, ip: string): Promise<RouteCount> {
    const key = `panel-route:${limit.bucket}:${sha256Hex(ip)}`;
    const decay = limit.minutes * 60;
    const headers = { 'X-RateLimit-Limit': String(limit.limit) };
    const attempts = await this.counter.hit(key, decay);

    if (attempts > limit.limit) {
      return {
        refused: true,
        headers: { ...headers, 'X-RateLimit-Remaining': '0', 'Retry-After': String(this.counter.availableIn(decay)) },
      };
    }

    return { refused: false, headers: { ...headers, 'X-RateLimit-Remaining': String(limit.limit - attempts) } };
  }
}

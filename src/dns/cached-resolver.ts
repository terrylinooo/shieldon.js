import type { Cache } from '../contracts/cache.js';
import type { HostnameResolver } from '../contracts/hostname-resolver.js';
import { InvalidArgumentError } from '../errors.js';
import { Hostname } from '../net/hostname.js';
import { sha256Hex } from '../support/crypto.js';
import { assertInt } from '../support/php.js';

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export interface CachedResolverOptions {
  /** Seconds a found hostname or address list is kept. Default 3600. */
  readonly ttl?: number;
  /** Prefix of every cache key. Default `shieldon.dns.`. */
  readonly prefix?: string;
  /** Seconds a negative answer is kept. Default 300. */
  readonly negativeTtl?: number;
}

/**
 * Caches another resolver's answers in a {@link Cache}.
 *
 * Negative answers are cached too, so a flood of requests from addresses
 * without PTR records does not turn into a flood of DNS queries. They are
 * kept for `negativeTtl` seconds only: the HostnameResolver contract reports
 * a failed lookup (a timeout) the same way as a missing record, and a real
 * crawler should not be locked out for the full `ttl` by one timeout.
 *
 * Concurrent lookups of one key share a single query: in Node many requests
 * from one address can be waiting at once, and only the first goes to the
 * resolver (PHP, one request per worker, has no such case).
 *
 * Cache keys are hashes, which keeps them inside `[A-Za-z0-9_.]`. They are
 * per address, so the cache alone does not stop a client that rotates
 * addresses; TrustedBotRule rations its lookups itself.
 */
export class CachedResolver implements HostnameResolver {
  private readonly ttl: number;
  private readonly prefix: string;
  private readonly negativeTtl: number;
  private readonly inFlight = new Map<string, Promise<unknown>>();

  /**
   * @throws {InvalidArgumentError} when a TTL is below one second.
   */
  constructor(
    private readonly resolver: HostnameResolver,
    private readonly cache: Cache,
    options: CachedResolverOptions = {},
  ) {
    this.ttl = options.ttl ?? 3600;
    this.prefix = options.prefix ?? 'shieldon.dns.';
    this.negativeTtl = options.negativeTtl ?? 300;
    assertInt(this.ttl, 'ttl');
    assertInt(this.negativeTtl, 'negativeTtl');

    if (this.ttl < 1 || this.negativeTtl < 1) {
      throw new InvalidArgumentError('DNS cache TTLs must be at least one second.');
    }
  }

  hostname(ip: string): Promise<string | null> {
    const key = `${this.prefix}ptr.${sha256Hex(ip).slice(0, 40)}`;

    return this.once(key, () => this.lookupHostname(key, ip));
  }

  addresses(hostname: string): Promise<readonly string[]> {
    const key = `${this.prefix}addr.${sha256Hex(Hostname.normalize(hostname)).slice(0, 40)}`;

    return this.once(key, () => this.lookupAddresses(key, hostname)).then((addresses) => [...addresses]);
  }

  /** The pending lookup of `key`, or a new one, forgotten once it settles. */
  private once<T>(key: string, lookup: () => Promise<T>): Promise<T> {
    const pending = this.inFlight.get(key) as Promise<T> | undefined;

    if (pending !== undefined) {
      return pending;
    }

    const promise = lookup().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);

    return promise;
  }

  private async lookupHostname(key: string, ip: string): Promise<string | null> {
    const cached = await this.cache.get(key);

    if (typeof cached === 'string') {
      return cached === '' ? null : cached;
    }

    const hostname = await this.resolver.hostname(ip);
    await this.cache.set(key, hostname ?? '', hostname === null ? this.negativeTtl : this.ttl);

    return hostname;
  }

  private async lookupAddresses(key: string, hostname: string): Promise<readonly string[]> {
    const cached = await this.cache.get(key);

    if (isStringList(cached)) {
      return [...cached];
    }

    const addresses = [...(await this.resolver.addresses(hostname))];
    await this.cache.set(key, addresses, addresses.length === 0 ? this.negativeTtl : this.ttl);

    return addresses;
  }
}

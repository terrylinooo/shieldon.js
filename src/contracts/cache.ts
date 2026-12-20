/**
 * A key-value cache with expiry, the counterpart of PHP's PSR-16
 * `CacheInterface` (the three methods Shieldon uses). Wrap Redis, Memcached
 * or an LRU in a few lines.
 *
 * Keys are built by Shieldon from `[A-Za-z0-9_.]`. Values are JSON-like
 * (strings, numbers, arrays, plain objects); a cache that serialises them
 * must give back an equal value.
 */
export interface Cache {
  /** The value stored under `key`, or `undefined` when it is missing or expired. */
  get(key: string): Promise<unknown>;

  /** Store `value` under `key` for `ttlSeconds` seconds (for good when omitted). */
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;

  /** Remove `key`. Deleting a missing key is not an error. */
  delete(key: string): Promise<void>;
}

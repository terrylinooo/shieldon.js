import type { Cache } from '../../src/contracts/cache.js';

/**
 * A minimal cache that records the TTLs it was given.
 */
export class ArrayCache implements Cache {
  readonly values = new Map<string, unknown>();
  readonly ttls = new Map<string, number | undefined>();

  get(key: string): Promise<unknown> {
    return Promise.resolve(this.values.get(key));
  }

  set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    this.values.set(key, value);
    this.ttls.set(key, ttlSeconds);

    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.values.delete(key);
    this.ttls.delete(key);

    return Promise.resolve();
  }
}

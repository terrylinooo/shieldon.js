import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { CacheCounterStore } from '../../../src/storage/cache/cache-counter-store.js';
import { FileCache } from '../../../src/storage/file-cache.js';
import { MapCache } from '../../../src/storage/map-cache.js';
import { counterStoreContract } from '../../contracts/counter-store-contract.js';
import { ArrayCache } from '../../fakes/array-cache.js';

let clock: FrozenClock;
let cache: ArrayCache;
let store: CacheCounterStore;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  cache = new ArrayCache();
  store = new CacheCounterStore(cache, { clock });
});

describe('CacheCounterStore', () => {
  // ArrayCache never expires entries, so these also prove the store checks
  // expiry itself instead of trusting the cache to drop entries on time.
  counterStoreContract(() => ({ store, clock }));

  it('uses keys every PSR-16 cache accepts', async () => {
    await store.increment('shieldon:frequency:60:2001:db8::/64:{weird}@(key)', 10);
    await store.touch('p'.repeat(500), 'member', 60);

    expect(cache.values.size).toBe(2);

    for (const key of cache.values.keys()) {
      expect(key.length).toBeLessThanOrEqual(64);
      expect(key).toMatch(/^[A-Za-z0-9_.]+$/);
    }

    expect([...cache.values.keys()][0]).toMatch(/^shieldon\.c\.[0-9a-f]{40}$/);
  });

  it('keeps pool members as hashes, so session ids never reach the cache', async () => {
    await store.touch('online', 'session-id-1234', 60);

    expect(JSON.stringify([...cache.values])).not.toContain('session-id-1234');
    expect(await store.touch('online', 'session-id-1234', 60)).toBe(1);
  });

  it('gives each counter the rest of its window as the cache ttl', async () => {
    await store.increment('a', 60);
    clock.advance(45);
    await store.increment('a', 60);

    expect([...cache.ttls.values()]).toEqual([15]);
  });

  it('treats a corrupt entry as missing', async () => {
    await store.increment('a', 60);
    await store.touch('p', 'm', 60);
    const [counter = '', pool = ''] = cache.values.keys();

    for (const garbage of ['garbage', [1], ['1', 2], [1, 2.5], {}]) {
      cache.values.set(counter, garbage);

      expect(await store.get('a')).toBe(0);
    }

    expect(await store.increment('a', 60)).toBe(1);

    for (const garbage of ['garbage', ['list'], { x: 'not a time' }]) {
      cache.values.set(pool, garbage);

      expect(await store.touch('p', 'm', 60)).toBe(1);
    }
  });

  it.each(['a:b', 'a/b', 'app\n', 'p'.repeat(17)])('rejects a prefix that could break cache keys (%j)', (prefix) => {
    expect(() => new CacheCounterStore(new ArrayCache(), { prefix })).toThrow(InvalidArgumentError);
  });

  it('takes a prefix, and runs on the system clock by default', async () => {
    const live = new CacheCounterStore(cache, { prefix: '' });

    expect(await live.increment('a', 60)).toBe(1);
    expect([...cache.values.keys()]).toEqual([expect.stringMatching(/^c\.[0-9a-f]{40}$/)]);
  });
});

describe('CacheCounterStore on a MapCache', () => {
  let mapStore: CacheCounterStore;

  beforeEach(() => {
    mapStore = new CacheCounterStore(new MapCache({ clock }), { clock });
  });

  counterStoreContract(() => ({ store: mapStore, clock }));
});

describe('CacheCounterStore on a FileCache', () => {
  let directory: string;
  let fileStore: CacheCounterStore;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'shieldon-cache-'));
    fileStore = new CacheCounterStore(new FileCache(directory, { clock }), { clock });
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  counterStoreContract(() => ({ store: fileStore, clock }));
});

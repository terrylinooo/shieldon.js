import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { MapCache } from '../../src/storage/map-cache.js';

let clock: FrozenClock;
let cache: MapCache;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  cache = new MapCache({ clock });
});

describe('MapCache', () => {
  it('stores values until their ttl ends, or for good without one', async () => {
    await cache.set('short', 'a', 10);
    await cache.set('forever', 'b');

    expect(await cache.get('short')).toBe('a');
    expect(await cache.get('missing')).toBeUndefined();

    clock.advance(10);

    expect(await cache.get('short')).toBeUndefined();
    expect(await cache.get('forever')).toBe('b');
  });

  it('copies values in and out', async () => {
    const value = { list: [1, 2] };
    await cache.set('k', value, 60);
    value.list.push(3);
    const read = (await cache.get('k')) as { list: number[] };
    read.list.push(4);

    expect(await cache.get('k')).toEqual({ list: [1, 2] });
  });

  it('deletes a key, also for a ttl of zero or less', async () => {
    await cache.set('a', 1);
    await cache.set('b', 2);
    await cache.delete('a');
    await cache.set('b', 3, 0);

    expect(await cache.get('a')).toBeUndefined();
    expect(await cache.get('b')).toBeUndefined();
  });

  it('sweeps expired entries to bound memory', async () => {
    await cache.set('old', 1, 5);
    await cache.set('kept', 1);

    for (let i = 0; i < 997; i++) {
      await cache.set(`k${String(i)}`, i, 60);
    }

    clock.advance(10);
    await cache.set('trigger', 1, 60); // the 1000th write sweeps

    const entries = (cache as unknown as { entries: Map<string, unknown> }).entries;

    expect(entries.has('old')).toBe(false);
    expect(entries.has('kept')).toBe(true);
    expect(entries.size).toBe(999);
  });

  it('runs on the system clock by default', async () => {
    const live = new MapCache();
    await live.set('a', 1, 60);

    expect(await live.get('a')).toBe(1);
  });
});

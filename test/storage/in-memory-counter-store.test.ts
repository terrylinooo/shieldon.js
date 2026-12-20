import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { sha256Hex } from '../../src/support/crypto.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { counterStoreContract } from '../contracts/counter-store-contract.js';

let clock: FrozenClock;
let store: InMemoryCounterStore;

/** The private maps of the store, read as the PHP test does through a bound closure. */
function internals(): { counters: Map<string, unknown>; pools: Map<string, Map<string, number>> } {
  return store as unknown as { counters: Map<string, unknown>; pools: Map<string, Map<string, number>> };
}

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  store = new InMemoryCounterStore(clock);
});

describe('InMemoryCounterStore', () => {
  counterStoreContract(() => ({ store, clock }));

  it('sweeps expired counters and idle pool members to bound memory', async () => {
    await store.touch('idle-pool', 'someone', 5);

    for (let i = 0; i < 998; i++) {
      await store.increment(`key${String(i)}`, 5);
    }

    clock.advance(10);
    await store.increment('trigger', 5); // the 1000th write (touch + 998 + this) sweeps

    const { counters, pools } = internals();

    expect([...counters.keys()]).toEqual(['trigger']);
    expect(pools.size).toBe(0);
  });

  it('keeps the pool members that are still active when it sweeps', async () => {
    await store.touch('pool', 'old', 60);
    clock.advance(30);
    await store.touch('pool', 'recent', 60);

    for (let i = 0; i < 997; i++) {
      await store.increment(`key${String(i)}`, 5);
    }

    clock.advance(40);
    await store.increment('trigger', 5); // the 1000th write sweeps

    const { pools } = internals();

    expect([...pools.keys()]).toEqual(['pool']);
    expect([...(pools.get('pool')?.keys() ?? [])]).toEqual([sha256Hex('recent')]);
    expect(await store.touch('pool', 'recent', 60)).toBe(1);
  });

  it('runs on the system clock by default', async () => {
    const live = new InMemoryCounterStore();

    expect(await live.increment('a', 60)).toBe(1);
    expect(await live.get('a')).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { AlertThrottle } from '../../src/alerts/alert-throttle.js';
import type { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { CounterStore } from '../../src/contracts/counter-store.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { InvalidArgumentError } from '../../src/errors.js';

export interface CounterStoreFixture {
  store: CounterStore;
  clock: FrozenClock;
}

/**
 * The tests every CounterStore passes (PHP counterStoreContract()).
 *
 * `fixture` gives the store under test and the clock it reads, set up
 * afresh before each test by the caller.
 */
export function counterStoreContract(fixture: () => CounterStoreFixture): void {
  describe('CounterStore contract', () => {
    it('counts up from zero', async () => {
      const { store } = fixture();

      expect(await store.get('a')).toBe(0);
      expect(await store.increment('a', 10)).toBe(1);
      expect(await store.increment('a', 10)).toBe(2);
      expect(await store.get('a')).toBe(2);
      expect(await store.get('b')).toBe(0);
    });

    it('keeps counters apart', async () => {
      const { store } = fixture();
      await store.increment('shieldon:frequency:60:192.0.2.1:1', 10);
      await store.increment('shieldon:frequency:60:2001:db8::/64:1', 10);
      await store.increment('shieldon:frequency:60:2001:db8::/64:1', 10);

      expect(await store.get('shieldon:frequency:60:192.0.2.1:1')).toBe(1);
      expect(await store.get('shieldon:frequency:60:2001:db8::/64:1')).toBe(2);
    });

    it('keeps long keys apart', async () => {
      const { store } = fixture();
      const long = 'k'.repeat(300);
      await store.increment(`${long}a`, 10);
      await store.increment(`${long}b`, 10);
      await store.increment(`${long}b`, 10);

      expect(await store.get(`${long}a`)).toBe(1);
      expect(await store.get(`${long}b`)).toBe(2);
    });

    it('expires a counter ttl seconds after it was created, not after its last hit', async () => {
      const { store, clock } = fixture();
      await store.increment('a', 10);
      clock.advance(9);
      await store.increment('a', 10);

      expect(await store.get('a')).toBe(2);

      clock.advance(1);

      expect(await store.get('a')).toBe(0);
      expect(await store.increment('a', 10)).toBe(1);
      expect(await store.get('a')).toBe(1);
    });

    it('forgets a counter', async () => {
      const { store } = fixture();
      await store.increment('a', 10);
      await store.forget('a');
      await store.forget('missing');

      expect(await store.get('a')).toBe(0);
      expect(await store.increment('a', 10)).toBe(1);
    });

    it.each(['increment', 'touch'])('rejects a ttl below one second (%s)', async (method) => {
      const { store } = fixture();

      await expect(method === 'increment' ? store.increment('a', 0) : store.touch('p', 'a', 0)).rejects.toThrow(
        InvalidArgumentError,
      );
    });

    it('orders pool members by arrival and keeps their place while active', async () => {
      const { store } = fixture();

      expect(await store.touch('p', 'alice', 60)).toBe(1);
      expect(await store.touch('p', 'bob', 60)).toBe(2);
      expect(await store.touch('p', 'carol', 60)).toBe(3);
      expect(await store.touch('p', 'alice', 60)).toBe(1);
      expect(await store.touch('p', 'bob', 60)).toBe(2);
      expect(await store.touch('other', 'carol', 60)).toBe(1);
    });

    it('drops members that were idle longer than the ttl and moves the rest up', async () => {
      const { store, clock } = fixture();
      await store.touch('p', 'alice', 60);
      clock.advance(30);
      await store.touch('p', 'bob', 60);
      clock.advance(31);

      expect(await store.touch('p', 'bob', 60)).toBe(1);
      expect(await store.touch('p', 'alice', 60)).toBe(2);
      expect(await store.touch('p', 'bob', 60)).toBe(1);
    });

    it('keeps a member that was idle exactly the ttl', async () => {
      const { store, clock } = fixture();
      await store.touch('p', 'alice', 60);
      await store.touch('p', 'bob', 60);
      clock.advance(60);

      expect(await store.touch('p', 'bob', 60)).toBe(2);
    });

    it('handles numeric and arbitrary member names', async () => {
      const { store } = fixture();

      expect(await store.touch('p', '123', 60)).toBe(1);
      expect(await store.touch('p', 'a:b/c d\0é{}', 60)).toBe(2);
      expect(await store.touch('p', '456', 60)).toBe(3);
      expect(await store.touch('p', '123', 60)).toBe(1);
      expect(await store.touch('p', 'a:b/c d\0é{}', 60)).toBe(2);
    });

    it('forgets a whole pool and leaves the others', async () => {
      const { store } = fixture();
      await store.touch('p', 'alice', 60);
      await store.touch('p', 'bob', 60);
      await store.touch('other', 'carol', 60);
      await store.forgetPool('p');
      await store.forgetPool('missing');

      expect(await store.touch('p', 'bob', 60)).toBe(1);
      expect(await store.touch('p', 'alice', 60)).toBe(2);
      expect(await store.touch('other', 'dave', 60)).toBe(2);
    });

    // AlertThrottle's guarantees rest on increment() counting from 1 on
    // this store: one first alert per window, each summary claimed once.
    it('backs AlertThrottle: one first alert per window, one summary', async () => {
      const { store, clock } = fixture();
      const worker = new AlertThrottle(store, clock, { window: 600 });
      const other = new AlertThrottle(store, clock, { window: 600 });

      expect((await worker.hit(AlertKind.BanEscalated)).send).toBe(true);
      expect((await other.hit(AlertKind.BanEscalated)).send).toBe(false);
      expect((await worker.hit(AlertKind.BanEscalated)).send).toBe(false);
      expect(await other.due([AlertKind.BanEscalated])).toEqual([]);

      clock.advance(600);
      const due = await other.due([AlertKind.BanEscalated, AlertKind.TemporaryBan]);

      expect(due.map((summary) => [summary.kind, summary.count])).toEqual([[AlertKind.BanEscalated, 2]]);
      expect(await worker.due([AlertKind.BanEscalated])).toEqual([]);

      const next = await worker.hit(AlertKind.BanEscalated);

      expect(next.send).toBe(true);
      expect(next.summary).toBeNull();
      expect((await other.hit(AlertKind.BanEscalated)).send).toBe(false);
    });

    it('forgets a pool with a long name', async () => {
      const { store } = fixture();
      const long = 'p'.repeat(300);
      await store.touch(long, 'alice', 60);
      await store.forgetPool(long);

      expect(await store.touch(long, 'bob', 60)).toBe(1);
    });
  });
}

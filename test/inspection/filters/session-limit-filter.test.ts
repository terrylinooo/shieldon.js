import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { SessionLimitFilter } from '../../../src/inspection/filters/session-limit-filter.js';
import type { Verdict } from '../../../src/inspection/verdict.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../../src/storage/in-memory-counter-store.js';

let clock: FrozenClock;
let filter: SessionLimitFilter;

beforeEach(() => {
  clock = new FrozenClock(1_728_000_000);
  filter = new SessionLimitFilter(new InMemoryCounterStore(clock), { limit: 2, period: 300 });
});

function online(stage: SessionLimitFilter, session: string): Promise<Verdict | null> {
  return stage.inspect(new Visitor('192.0.2.1', { sessionId: session }));
}

describe('SessionLimitFilter', () => {
  it('admits exactly the limit and queues the rest in order', async () => {
    expect(await online(filter, 'a')).toBeNull();
    expect(await online(filter, 'b')).toBeNull();

    const c = await online(filter, 'c');
    const d = await online(filter, 'd');

    expect(c?.action).toBe(Action.Queue);
    expect(c?.reason).toBe(Reason.OnlineLimitReached);
    expect(c?.context).toStrictEqual({ position: 1, limit: 2 });
    expect(d?.context['position']).toBe(2);
    // Admitted visitors stay admitted.
    expect(await online(filter, 'a')).toBeNull();
  });

  it('moves queued visitors up as online visitors leave', async () => {
    await online(filter, 'a');
    clock.advance(100);
    await online(filter, 'b');
    await online(filter, 'c');

    // "a" has been idle for longer than the period; "b" and "c" are active.
    clock.advance(201);
    await online(filter, 'b');

    expect(await online(filter, 'c')).toBeNull();
  });

  it('identifies visitors without a session by IP', async () => {
    const byIp = new SessionLimitFilter(new InMemoryCounterStore(clock), { limit: 1 });

    expect(await byIp.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(await byIp.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect((await byIp.inspect(new Visitor('192.0.2.2')))?.action).toBe(Action.Queue);
  });

  it('counts an IPv6 /64 without a session as one visitor', async () => {
    const byNetwork = new SessionLimitFilter(new InMemoryCounterStore(clock), { limit: 1 });
    const perAddress = new SessionLimitFilter(new InMemoryCounterStore(clock), { limit: 1, ipv6Prefix: 128 });

    expect(await byNetwork.inspect(new Visitor('2001:db8:1:2::a'))).toBeNull();
    expect(await byNetwork.inspect(new Visitor('2001:db8:1:2::b'))).toBeNull();
    expect((await byNetwork.inspect(new Visitor('2001:db8:1:3::a')))?.action).toBe(Action.Queue);
    expect(await perAddress.inspect(new Visitor('2001:db8:1:2::a'))).toBeNull();
    expect((await perAddress.inspect(new Visitor('2001:db8:1:2::b')))?.action).toBe(Action.Queue);
  });

  it.each([
    [0, 300],
    [10, 0],
  ])('rejects a limit or period below one (%i, %i)', (limit, period) => {
    expect(() => new SessionLimitFilter(new InMemoryCounterStore(), { limit, period })).toThrow(
      new InvalidArgumentError('The online limit and period must be at least 1.'),
    );
  });

  it('rejects an IPv6 prefix outside 1 to 128', () => {
    expect(() => new SessionLimitFilter(new InMemoryCounterStore(), { ipv6Prefix: 0 })).toThrow(InvalidArgumentError);
  });
});

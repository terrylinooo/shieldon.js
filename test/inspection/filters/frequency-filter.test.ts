import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { FrequencyFilter, type FrequencyFilterOptions } from '../../../src/inspection/filters/frequency-filter.js';
import type { Verdict } from '../../../src/inspection/verdict.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../../src/storage/in-memory-counter-store.js';

let clock: FrozenClock;
let store: InMemoryCounterStore;

beforeEach(() => {
  // 86400 * 20000: the start of a day, a minute, an hour and a second.
  clock = new FrozenClock(1_728_000_000);
  store = new InMemoryCounterStore(clock);
});

async function hits(filter: FrequencyFilter, times: number, ip = '192.0.2.1'): Promise<(Verdict | null)[]> {
  const verdicts: (Verdict | null)[] = [];

  for (let i = 0; i < times; i++) {
    verdicts.push(await filter.inspect(new Visitor(ip)));
  }

  return verdicts;
}

describe('FrequencyFilter', () => {
  it('challenges the request that goes over the per-second limit', async () => {
    const verdicts = await hits(new FrequencyFilter(store, clock, { perSecond: 2 }), 3);

    expect(verdicts[0]).toBeNull();
    expect(verdicts[1]).toBeNull();
    expect(verdicts[2]?.action).toBe(Action.Challenge);
    expect(verdicts[2]?.reason).toBe(Reason.SecondlyLimit);
    expect(verdicts[2]?.context).toStrictEqual({ limit: 2, period: 1, retry_after: 1 });
  });

  it('starts a new window when the period rolls over', async () => {
    const filter = new FrequencyFilter(store, clock, { perMinute: 2 });
    await hits(filter, 2);

    clock.advance(59);
    expect((await filter.inspect(new Visitor('192.0.2.1')))?.context['retry_after']).toBe(1);

    clock.advance(1);
    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
  });

  it.each<[string, keyof FrequencyFilterOptions, number, Reason]>([
    ['second', 'perSecond', 0, Reason.SecondlyLimit],
    ['minute', 'perMinute', 1, Reason.MinutelyLimit],
    ['hour', 'perHour', 60, Reason.HourlyLimit],
    ['day', 'perDay', 3600, Reason.DailyLimit],
  ])('uses the reason of the window that tripped (%s)', async (_name, unit, advance, reason) => {
    const filter = new FrequencyFilter(store, clock, {
      perSecond: 100,
      perMinute: 100,
      perHour: 100,
      perDay: 100,
      [unit]: 2,
    });

    for (let i = 0; i < 2; i++) {
      expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
      clock.advance(advance);
    }

    expect((await filter.inspect(new Visitor('192.0.2.1')))?.reason).toBe(reason);
  });

  it('keeps counting every window while a client is over a limit', async () => {
    const filter = new FrequencyFilter(store, clock, { perSecond: 1, perDay: 5 });

    for (let i = 0; i < 4; i++) {
      await hits(filter, 2);
      clock.advance(1);
    }

    // 8 requests today: the day limit trips even though this second is fresh.
    expect((await filter.inspect(new Visitor('192.0.2.1')))?.reason).toBe(Reason.DailyLimit);
  });

  it('reports the tripped window that blocks the client longest', async () => {
    const filter = new FrequencyFilter(store, clock, { perSecond: 1, perMinute: 100, perDay: 2 });
    await hits(filter, 2);

    // Ten seconds later, the second request of that second is over both the second and the day limit.
    clock.advance(10);
    await hits(filter, 1);
    const verdict = await filter.inspect(new Visitor('192.0.2.1'));

    expect(verdict?.reason).toBe(Reason.DailyLimit);
    expect(verdict?.context).toStrictEqual({ limit: 2, period: 86400, retry_after: 86390 });
  });

  it('counts each client separately', async () => {
    const filter = new FrequencyFilter(store, clock, { perSecond: 1 });

    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(await filter.inspect(new Visitor('192.0.2.2'))).toBeNull();
    expect(await filter.inspect(new Visitor('192.0.2.1'))).not.toBeNull();
  });

  it('counts an IPv6 /64 as one client by default', async () => {
    const filter = new FrequencyFilter(store, clock, { perSecond: 1 });
    const perAddress = new FrequencyFilter(new InMemoryCounterStore(clock), clock, { perSecond: 1, ipv6Prefix: 128 });

    expect(await filter.inspect(new Visitor('2001:db8:1:2::a'))).toBeNull();
    expect((await filter.inspect(new Visitor('2001:db8:1:2::b')))?.reason).toBe(Reason.SecondlyLimit);
    expect(await perAddress.inspect(new Visitor('2001:db8:1:2::a'))).toBeNull();
    expect(await perAddress.inspect(new Visitor('2001:db8:1:2::b'))).toBeNull();
  });

  it('does nothing when every limit is off', async () => {
    expect((await hits(new FrequencyFilter(store, clock), 100)).every((verdict) => verdict === null)).toBe(true);
    expect(
      (await hits(new FrequencyFilter(store, clock, { perSecond: null }), 3)).every((verdict) => verdict === null),
    ).toBe(true);
  });

  it('rejects limits below one', () => {
    expect(() => new FrequencyFilter(store, clock, { perHour: 0 })).toThrow(
      new InvalidArgumentError('Frequency limits must be at least 1 or null, 0 given.'),
    );
  });

  it.each([0, 129])('rejects an IPv6 prefix outside 1 to 128 (%i)', (prefix) => {
    expect(() => new FrequencyFilter(store, clock, { perSecond: 1, ipv6Prefix: prefix })).toThrow(InvalidArgumentError);
  });

  it('starts every window of the client over when reset', async () => {
    const filter = new FrequencyFilter(store, clock, { perSecond: 2, perMinute: 3 });
    await hits(filter, 3);
    await hits(filter, 1, '192.0.2.2');

    await filter.reset(new Visitor('192.0.2.1'));

    expect(await hits(filter, 2)).toEqual([null, null]);
    expect((await hits(filter, 1))[0]?.action).toBe(Action.Challenge);
    expect(await store.get('shieldon:frequency:1:1728000000:192.0.2.2')).toBe(1);
    expect(await store.get('shieldon:frequency:60:28800000:192.0.2.2')).toBe(1);
  });
});

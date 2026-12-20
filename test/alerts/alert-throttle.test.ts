import { beforeEach, describe, expect, it } from 'vitest';
import { AlertThrottle, type AlertThrottleOptions } from '../../src/alerts/alert-throttle.js';
import { InvalidAlertSettingError } from '../../src/alerts/invalid-alert-setting.js';
import type { Suppressed } from '../../src/alerts/suppressed.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';

let clock: FrozenClock;
let counters: InMemoryCounterStore;
let throttle: AlertThrottle;

beforeEach(() => {
  // The start of a 10-minute window.
  clock = new FrozenClock(1_700_000_400);
  counters = new InMemoryCounterStore(clock);
  throttle = new AlertThrottle(counters, clock);
});

function seconds(time: Date): number {
  return time.getTime() / 1000;
}

function countsOf(due: Suppressed[]): [AlertKind, number][] {
  return due.map((summary) => [summary.kind, summary.count]);
}

describe('AlertThrottle', () => {
  it('lets the first alert of a kind through per window and holds back the rest', async () => {
    expect((await throttle.hit(AlertKind.BanEscalated)).send).toBe(true);
    expect((await throttle.hit(AlertKind.BanEscalated)).send).toBe(false);
    expect((await throttle.hit(AlertKind.TemporaryBan)).send).toBe(true);

    clock.advance(599);

    expect((await throttle.hit(AlertKind.BanEscalated)).send).toBe(false);
  });

  it('reports the held back count once, with the first alert of the next window', async () => {
    for (let i = 0; i < 4; i++) {
      await throttle.hit(AlertKind.BanEscalated);
    }

    clock.advance(600);
    const decision = await throttle.hit(AlertKind.BanEscalated);

    expect(decision.send).toBe(true);
    expect(decision.summary?.kind).toBe(AlertKind.BanEscalated);
    expect(decision.summary?.count).toBe(3);
    expect(decision.summary && seconds(decision.summary.from)).toBe(1_700_000_400);
    expect(decision.summary && seconds(decision.summary.until)).toBe(1_700_001_000);
    expect(await throttle.due([AlertKind.BanEscalated])).toEqual([]);
  });

  it('has no summary when nothing was held back', async () => {
    await throttle.hit(AlertKind.BanEscalated);
    clock.advance(600);

    expect((await throttle.hit(AlertKind.BanEscalated)).summary).toBeNull();
    expect(await throttle.due([AlertKind.BanEscalated])).toEqual([]);
  });

  it('hands out a due summary once, across workers sharing the store', async () => {
    await throttle.hit(AlertKind.BanEscalated);
    await throttle.hit(AlertKind.BanEscalated);
    await throttle.hit(AlertKind.TemporaryBan);
    await throttle.hit(AlertKind.TemporaryBan);
    await throttle.hit(AlertKind.TemporaryBan);

    clock.advance(700);
    const otherWorker = new AlertThrottle(counters, clock);
    const due = await otherWorker.due([AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan]);

    expect(countsOf(due)).toEqual([
      [AlertKind.BanEscalated, 1],
      [AlertKind.TemporaryBan, 2],
    ]);
    expect(await throttle.due([AlertKind.BanEscalated, AlertKind.TemporaryBan])).toEqual([]);
    expect((await throttle.hit(AlertKind.BanEscalated)).summary).toBeNull();
  });

  it('lets only one worker send the first alert of a window', async () => {
    const otherWorker = new AlertThrottle(counters, clock);

    expect((await throttle.hit(AlertKind.ManualBan)).send).toBe(true);
    expect((await otherWorker.hit(AlertKind.ManualBan)).send).toBe(false);
  });

  it('still reports a window whose summary is late', async () => {
    await throttle.hit(AlertKind.BanEscalated);
    await throttle.hit(AlertKind.BanEscalated);
    await throttle.hit(AlertKind.BanEscalated);
    clock.advance(3 * 600);

    // The scheduled flush skipped two windows; the next one still finds it.
    const due = await throttle.due([AlertKind.BanEscalated]);

    expect(due.map((summary) => [summary.count, seconds(summary.from)])).toEqual([[2, 1_700_000_400]]);
    expect(await throttle.due([AlertKind.BanEscalated])).toEqual([]);
  });

  it('sums several late windows into one summary', async () => {
    await throttle.hit(AlertKind.BanEscalated);
    await throttle.hit(AlertKind.BanEscalated);
    clock.advance(600);
    // Two bans in the next window, counted directly so that no hit claims the first window's summary.
    const key = `shieldon:alert:default:ban_escalated:600:${String(Math.trunc(1_700_000_400 / 600) + 1)}`;
    await counters.increment(key, 4200);
    await counters.increment(key, 4200);
    clock.advance(600);

    const due = await throttle.due([AlertKind.BanEscalated]);

    expect(due.map((summary) => [summary.count, seconds(summary.from), seconds(summary.until)])).toEqual([
      [2, 1_700_000_400, 1_700_001_600],
    ]);
  });

  it('reports late summaries with the first alert of a later window, summed into one', async () => {
    await throttle.hit(AlertKind.TemporaryBan);
    await throttle.hit(AlertKind.TemporaryBan);
    clock.advance(600);
    // The next window's bans, counted directly so that no hit claims the first window's summary.
    const key = `shieldon:alert:default:temporary_ban:600:${String(Math.trunc(1_700_000_400 / 600) + 1)}`;
    await counters.increment(key, 4200);
    await counters.increment(key, 4200);
    await counters.increment(key, 4200);
    clock.advance(2 * 600);

    const decision = await throttle.hit(AlertKind.TemporaryBan);

    expect(decision.send).toBe(true);
    expect(decision.summary?.count).toBe(3);
    expect(decision.summary && seconds(decision.summary.from)).toBe(1_700_000_400);
    expect(decision.summary && seconds(decision.summary.until)).toBe(1_700_001_600);
  });

  it('drops a summary older than the lookback', async () => {
    const short = new AlertThrottle(counters, clock, { lookback: 2 });

    await short.hit(AlertKind.BanEscalated);
    await short.hit(AlertKind.BanEscalated);
    clock.advance(3 * 600);

    expect(short.lookback).toBe(2);
    expect(await short.due([AlertKind.BanEscalated])).toEqual([]);
  });

  it('keeps the counts of each scope apart', async () => {
    const ops = new AlertThrottle(counters, clock, { scope: 'ops' });
    const security = new AlertThrottle(counters, clock, { scope: 'security' });

    expect((await ops.hit(AlertKind.BanEscalated)).send).toBe(true);
    expect((await ops.hit(AlertKind.BanEscalated)).send).toBe(false);
    expect((await security.hit(AlertKind.BanEscalated)).send).toBe(true);
    expect((await throttle.hit(AlertKind.BanEscalated)).send).toBe(true);
    expect(security.scope).toBe('security');

    clock.advance(600);

    expect((await ops.due([AlertKind.BanEscalated]))[0]?.count).toBe(1);
    expect(await security.due([AlertKind.BanEscalated])).toEqual([]);
    expect(await throttle.due([AlertKind.BanEscalated])).toEqual([]);
  });

  it.each([
    ['empty', ''],
    ['a colon', 'a:b'],
  ])('refuses a malformed scope (%s)', (_name, scope) => {
    expect(() => new AlertThrottle(counters, clock, { scope })).toThrow(
      new InvalidAlertSettingError('The alert scope must be made of letters, digits, "_", "-" and ".".', 'scope'),
    );
  });

  it('takes the window length from its argument', async () => {
    const minute = new AlertThrottle(counters, clock, { window: 60 });

    await minute.hit(AlertKind.BanEscalated);
    await minute.hit(AlertKind.BanEscalated);
    clock.advance(60);

    expect(minute.window).toBe(60);
    expect((await minute.due([AlertKind.BanEscalated]))[0]?.count).toBe(1);
  });

  it.each<[string, AlertThrottleOptions, string, string]>([
    [
      'a window shorter than a second',
      { window: 0 },
      'window',
      'The alert window must last at least one second, 0 given.',
    ],
    ['no lookback', { lookback: 0 }, 'lookback', 'The alert lookback must be from one to 1000 windows, 0 given.'],
    [
      'too long a lookback',
      { lookback: 1001 },
      'lookback',
      'The alert lookback must be from one to 1000 windows, 1001 given.',
    ],
    [
      'counts kept too long',
      { window: 31_622_401, lookback: 1 },
      'window',
      'The alert window (31622401 seconds) times the lookback plus one (2) must not exceed 366 days.',
    ],
    [
      'a window that would overflow',
      { window: Number.MAX_SAFE_INTEGER, lookback: 1000 },
      'window',
      `The alert window (${String(Number.MAX_SAFE_INTEGER)} seconds) times the lookback plus one (1001) must not exceed 366 days.`,
    ],
    [
      'a malformed scope',
      { scope: 'a:b' },
      'scope',
      'The alert scope must be made of letters, digits, "_", "-" and ".".',
    ],
  ])('refuses a window or lookback out of bounds, naming the setting (%s)', (_name, options, key, message) => {
    let thrown: unknown = null;

    try {
      new AlertThrottle(counters, clock, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InvalidAlertSettingError);
    expect((thrown as InvalidAlertSettingError).key).toBe(key);
    expect((thrown as InvalidAlertSettingError).message).toBe(message);
  });

  it('refuses a window or lookback that is not an integer, as a PHP int parameter does', () => {
    expect(() => new AlertThrottle(counters, clock, { window: 1.5 })).toThrow(TypeError);
    expect(() => new AlertThrottle(counters, clock, { lookback: Number.NaN })).toThrow(TypeError);
  });

  it('accepts the longest lookback and span', async () => {
    const longest = new AlertThrottle(counters, clock, { window: 60, lookback: AlertThrottle.MAX_LOOKBACK });
    const widest = new AlertThrottle(counters, clock, {
      window: Math.trunc(AlertThrottle.MAX_SPAN / 2),
      lookback: 1,
    });

    expect((await longest.hit(AlertKind.BanEscalated)).send).toBe(true);
    expect((await widest.hit(AlertKind.BanEscalated)).send).toBe(true);
  });
});

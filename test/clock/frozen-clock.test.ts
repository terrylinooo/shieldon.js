import { describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { SystemClock } from '../../src/clock/system-clock.js';
import { Timestamp } from '../../src/clock/timestamp.js';

describe('FrozenClock', () => {
  it('stands still until moved', () => {
    const clock = new FrozenClock(1_000);

    expect(Timestamp.of(clock.now())).toBe(1_000);
    clock.advance(61);
    expect(Timestamp.of(clock.now())).toBe(1_061);
    clock.advance(-1);
    expect(Timestamp.of(clock.now())).toBe(1_060);
    clock.set(new Date(5_000_000));
    expect(Timestamp.of(clock.now())).toBe(5_000);
    clock.set(42);
    expect(Timestamp.of(clock.now())).toBe(42);
  });

  it('reads the system time', () => {
    const time = Math.floor(Date.now() / 1000);

    expect(Timestamp.of(new SystemClock().now())).toBeGreaterThanOrEqual(time - 1);
    expect(Timestamp.of(new SystemClock().now())).toBeLessThanOrEqual(time + 1);
  });

  it('starts at the epoch and cannot be moved through the dates it hands out or takes', () => {
    const start = new Date(10_000);
    const clock = new FrozenClock(start);

    start.setTime(0);
    clock.now().setTime(99_000);

    expect(Timestamp.of(clock.now())).toBe(10);
    expect(Timestamp.of(new FrozenClock().now())).toBe(0);
    expect(() => {
      clock.advance(0.5);
    }).toThrow(TypeError);
  });
});

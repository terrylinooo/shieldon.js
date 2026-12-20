import { describe, expect, it } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';

describe('Timestamp', () => {
  it('builds whole-second UTC times', () => {
    expect(Timestamp.at(1_700_000_000).toISOString()).toBe('2023-11-14T22:13:20.000Z');
    expect(Timestamp.truncate(new Date(1_700_000_000_999)).getTime()).toBe(1_700_000_000_000);
    expect(Timestamp.truncate(new Date(-1))).toEqual(Timestamp.at(-1));
    expect(Timestamp.nullable(null)).toBeNull();
    expect(Timestamp.nullable(5)).toEqual(Timestamp.at(5));
    expect(Timestamp.of(new Date(5_999))).toBe(5);
    expect(() => Timestamp.at(1.5)).toThrow(TypeError);
  });

  it('refuses a timestamp a Date cannot hold, instead of an Invalid Date', () => {
    expect(Timestamp.at(Timestamp.MAX_SECONDS).getTime()).toBe(8.64e15);
    expect(Timestamp.at(-Timestamp.MAX_SECONDS).getTime()).toBe(-8.64e15);
    expect(() => Timestamp.at(Timestamp.MAX_SECONDS + 1)).toThrow(RangeError);
    expect(() => Timestamp.at(-Timestamp.MAX_SECONDS - 1)).toThrow(RangeError);
  });
});

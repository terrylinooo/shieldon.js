import { describe, expect, it } from 'vitest';
import { RuleType } from '../../../src/enums/rule-type.js';
import { enumFrom, int, nullableInt, text } from '../../../src/storage/sql/rows.js';

describe('rows', () => {
  it('reads a column as text as PHP casts a scalar', () => {
    expect([text('a'), text(5), text(5n), text(true), text(false), text(null), text({}), text(undefined)]).toEqual([
      'a',
      '5',
      '5',
      '1',
      '',
      '',
      '',
      '',
    ]);
  });

  it('reads a column as an integer as PHP casts a numeric value', () => {
    expect([
      int(5),
      int(5.9),
      int(-5.9),
      int(7n),
      int('12'),
      int(' 3.7 '),
      int('1e3'),
      int('12abc'),
      int(''),
      int(null),
    ]).toEqual([5, 5, -5, 7, 12, 3, 1000, 0, 0, 0]);
    expect([int(Infinity), int(NaN), int(true)]).toEqual([0, 0, 0]);
    expect([nullableInt(null), nullableInt(undefined), nullableInt('4')]).toEqual([null, null, 4]);
  });

  it('reads an enum case, and refuses a value no case has', () => {
    expect(enumFrom(RuleType, 'RuleType', 'deny')).toBe(RuleType.Deny);
    expect(() => enumFrom(RuleType, 'RuleType', 'nope')).toThrow(
      new RangeError('"nope" is not a valid backing value for enum RuleType'),
    );
  });
});

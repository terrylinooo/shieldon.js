import { describe, expect, it } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';
import { EdgeSyncRecord } from '../../src/edge/edge-sync-record.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { EdgeStateValues } from '../../src/storage/edge-state-values.js';

describe('EdgeStateValues', () => {
  it('encodes the exclusions sorted, and reads back only counts by name', () => {
    expect(EdgeStateValues.encodeExcluded({ reserved: 1, allowed: 2 })).toBe('{"allowed":2,"reserved":1}');
    expect(EdgeStateValues.encodeExcluded({})).toBe('{}');
    expect(EdgeStateValues.decodeExcluded('{"allowed":2,"0":3,"odd":"x"}')).toStrictEqual({ allowed: 2 });
    expect(EdgeStateValues.decodeExcluded('{"cut off')).toStrictEqual({});
    expect(EdgeStateValues.decodeExcluded('7')).toStrictEqual({});
    expect(EdgeStateValues.decodeExcluded('[3]')).toStrictEqual({});
    // Nested deeper than PHP's json_decode() depth of 4: nothing is read.
    expect(EdgeStateValues.decodeExcluded('{"a":1,"b":[[[[1]]]]}')).toStrictEqual({});
    expect(EdgeStateValues.decodeExcluded('{"a":1,"b":[[[1]]]}')).toStrictEqual({ a: 1 });
  });

  it('trims and lowers a search, writes a whole address the canonical way, and refuses other characters', () => {
    expect(EdgeStateValues.search(' 198.51 ')).toBe('198.51');
    expect(EdgeStateValues.search('2001:0DB8::1')).toBe('2001:db8::1');
    expect(EdgeStateValues.search('::ffff:198.51.100.7')).toBe('198.51.100.7');
    expect(EdgeStateValues.search('2001:DB8')).toBe('2001:db8');
    expect(EdgeStateValues.search('1%')).toBeNull();
  });

  it('works out what to delete and insert', () => {
    expect(EdgeStateValues.diff(['a', 'b'], ['b', 'c'])).toEqual([['a'], ['c']]);
  });

  it('builds a record from a result, to the second', () => {
    const record = EdgeSyncRecord.fromResult(
      new EdgeSyncResult('main', 'Fake', false, { added: 1, held: ['1.1.1.1/32'] }),
      new Date(1_700_000_000_750),
    );

    expect(record.syncedAt).toEqual(Timestamp.at(1_700_000_000));
    expect(record.held).toBe(1);
    expect(record.succeeded()).toBe(true);
  });

  it('sorts the holders and their names byte by byte', () => {
    expect([
      ...EdgeStateValues.sorted(
        new Map([
          ['b', ['z', 'é', 'a']],
          ['a', ['m']],
        ]),
      ),
    ]).toEqual([
      ['a', ['m']],
      ['b', ['a', 'z', 'é']],
    ]);
  });
});

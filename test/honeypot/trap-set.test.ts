import { describe, expect, it } from 'vitest';
import { InvalidTrapFileError } from '../../src/honeypot/invalid-trap-file.js';
import { Trap } from '../../src/honeypot/trap.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';
import { Visitor } from '../../src/inspection/visitor.js';

function trapSet(...paths: string[]): TrapSet {
  return new TrapSet(
    paths.map((path) => new Trap(path, 'paypal', 'paypalCapture')),
    new Date('2026-12-13T08:00:00+00:00'),
  );
}

function trapRequest(path: string, method = 'GET'): Visitor {
  return new Visitor('203.0.113.7', { method, path });
}

describe('TrapSet', () => {
  it.each(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'])(
    'matches a request for a trap whatever the method (%s)',
    (method) => {
      const traps = trapSet('/checkout/paypal/capture/7f3a9c2e');

      expect(traps.match(trapRequest('/checkout/paypal/capture/7f3a9c2e', method))?.path).toBe(
        '/checkout/paypal/capture/7f3a9c2e',
      );
    },
  );

  it.each([
    ['a trailing slash', '/checkout/paypal/capture/7f3a9c2e/'],
    ['letter case', '/Checkout/PayPal/CAPTURE/7F3A9C2E'],
    ['a query string', '/checkout/paypal/capture/7f3a9c2e?token=1'],
    ['a fragment', '/checkout/paypal/capture/7f3a9c2e#x'],
    ['percent-encoded letters', '/checkout/%70aypal/capture/7f3a9c2e'],
    ['an encoded slash', '/checkout/paypal%2Fcapture/7f3a9c2e'],
    ['a doubled slash', '//checkout//paypal/capture/7f3a9c2e'],
    ['dot segments', '/checkout/x/../paypal/./capture/7f3a9c2e'],
  ])('matches the spellings a router or a server reads as the trap (%s)', (_name, path) => {
    expect(trapSet('/checkout/paypal/capture/7f3a9c2e').match(trapRequest(path))).not.toBeNull();
  });

  it.each([
    ['the root', '/'],
    ['a prefix', '/checkout/paypal/capture'],
    ['a longer path', '/checkout/paypal/capture/7f3a9c2e/x'],
    ['another token', '/checkout/paypal/capture/7f3a9c2f'],
    ['encoded twice', '/checkout/%2570aypal/capture/7f3a9c2e'],
  ])('does not match other paths (%s)', (_name, path) => {
    expect(trapSet('/checkout/paypal/capture/7f3a9c2e').match(trapRequest(path))).toBeNull();
  });

  it('reads and writes the trap file format', () => {
    const json = trapSet('/checkout/paypal/capture/7f3a9c2e', '/api/v2/orders/482107/refund').toJson();
    const read = TrapSet.fromJson(json);

    expect(JSON.parse(json)).toEqual({
      version: 1,
      generated_at: '2026-12-13T08:00:00+00:00',
      traps: [
        { path: '/checkout/paypal/capture/7f3a9c2e', family: 'paypal', name: 'paypalCapture' },
        { path: '/api/v2/orders/482107/refund', family: 'paypal', name: 'paypalCapture' },
      ],
    });
    expect(json).toContain('"/checkout/paypal/capture/7f3a9c2e"');
    expect(json.endsWith('}\n')).toBe(true);
    expect(read.traps).toEqual(trapSet('/checkout/paypal/capture/7f3a9c2e', '/api/v2/orders/482107/refund').traps);
    expect(JSON.parse(read.toJson())).toMatchObject({ generated_at: '2026-12-13T08:00:00+00:00' });
    expect(read.has('/API/V2/ORDERS/482107/REFUND')).toBe(true);
    expect(read.has('/api/v2/orders')).toBe(false);
  });

  it.each([
    ['not JSON', '{', 'not valid JSON'],
    ['a list', '[]', '"version": 1'],
    ['another version', '{"version": 2}', '"version": 1'],
    ['no time', '{"version": 1, "traps": []}', 'generated_at'],
    ['a bad time', '{"version": 1, "generated_at": "yesterday-ish", "traps": []}', 'generated_at'],
    ['no traps', '{"version": 1, "generated_at": "2026-12-13T08:00:00Z"}', '"traps", a list'],
    [
      'traps as an object',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": {"a": 1}}',
      '"traps", a list',
    ],
    [
      'an empty list',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": []}',
      'from 1 to 500 traps, 0 given',
    ],
    [
      'a trap without a name',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": [{"path": "/a/b", "family": "x"}]}',
      'Trap 1 needs',
    ],
    [
      'a trap that is a string',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": ["/a/b"]}',
      'Trap 1 needs',
    ],
    [
      'a path listed twice',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": [{"path": "/a/b", "family": "x", "name": "a"}, {"path": "/A/B", "family": "x", "name": "b"}]}',
      'listed twice',
    ],
    [
      'too deep',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": [{"path": [[[[[[[1]]]]]]]}]}',
      'not valid JSON',
    ],
    // Words strtotime() reads, which the Vite plugin does not.
    ['a relative time', '{"version": 1, "generated_at": "now", "traps": []}', 'generated_at'],
    ['a date alone', '{"version": 1, "generated_at": "2026-12-13", "traps": []}', 'generated_at'],
    ['a time without its offset', '{"version": 1, "generated_at": "2026-12-13T08:00:00", "traps": []}', 'generated_at'],
  ])('refuses a file that is not a trap file (%s)', (_name, json, message) => {
    expect(() => TrapSet.fromJson(json)).toThrow(InvalidTrapFileError);
    expect(() => TrapSet.fromJson(json)).toThrow(message);
  });

  it.each([
    [
      'version 1.0',
      '{"version": 1.0, "generated_at": "2026-12-13T08:00:00Z", "traps": [{"path": "/a/b", "family": "x", "name": "ab"}]}',
    ],
    [
      'fractions of a second',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00.5+08:00", "traps": [{"path": "/a/b", "family": "x", "name": "ab"}]}',
    ],
    // An unknown key nested to MAX_DEPTH, as test/honeypot-plugin.test.ts reads it too.
    [
      'nested to the limit',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": [{"path": "/a/b", "family": "x", "name": "ab", "note": [[[[1]]]]}]}',
    ],
  ])(
    'reads what the Vite plugin reads: version 1.0, a time in UTC or with an offset, nesting up to the limit (%s)',
    (_name, json) => {
      expect(TrapSet.fromJson(json).traps).toHaveLength(1);
    },
  );

  it('refuses more traps than a file may hold', () => {
    const paths = Array.from({ length: TrapSet.MAX_TRAPS + 1 }, (_, i) => `/api/orders/${String(i + 1)}`);

    expect(() => trapSet(...paths)).toThrow(
      new InvalidTrapFileError('A trap file holds from 1 to 500 traps, 501 given.'),
    );
  });

  it.each([
    ['the root', '/'],
    ['one segment', '/login'],
    ['no leading slash', 'checkout/paypal'],
    ['a trailing slash', '/checkout/paypal/'],
    ['a doubled slash', '/checkout//paypal'],
    ['a dot segment', '/checkout/./paypal'],
    ['a dot-dot segment', '/checkout/../paypal'],
    ['a query', '/checkout/paypal?x=1'],
    ['a percent sign', '/checkout/%70aypal'],
    ['a space', '/checkout/pay pal'],
    ['a wildcard', '/checkout/*'],
    ['non-ASCII', '/checkout/päypal'],
    ['thirteen segments', '/a'.repeat(13)],
    ['too long', `/checkout/${'a'.repeat(200)}`],
  ])('refuses a path that could match more than itself or read two ways (%s)', (_name, path) => {
    expect(() => new Trap(path, 'paypal', 'paypalCapture')).toThrow(InvalidTrapFileError);
    expect(() => new Trap(path, 'paypal', 'paypalCapture')).toThrow('is not a trap path');
  });

  it.each([
    ['an upper case family', 'PayPal', 'paypal', 'has the family'],
    ['a blank family', '', 'paypal', 'has the family'],
    ['a name with a dash', 'paypal', 'pay-pal', 'not a JavaScript identifier'],
    ['a name starting with a digit', 'paypal', '1paypal', 'not a JavaScript identifier'],
  ])('refuses a family or a name that does not fit (%s)', (_name, family, name, message) => {
    expect(() => new Trap('/checkout/paypal', family, name)).toThrow(InvalidTrapFileError);
    expect(() => new Trap('/checkout/paypal', family, name)).toThrow(message);
  });

  it('takes the longest path and the most segments it allows', () => {
    const longest = `/${'a'.repeat(Trap.MAX_PATH - 3)}/b`;

    expect(new Trap(longest, 'x', '$x_1').path).toBe(longest);
    expect(new Trap('/a'.repeat(12), 'x', 'x').key()).toBe('/a'.repeat(12));
  });

  it.each([
    ['UTC', '2026-12-13T08:00:00Z', '2026-12-13T08:00:00.000Z', '2026-12-13T08:00:00+00:00'],
    ['an offset', '2026-12-13T08:00:00+08:00', '2026-12-13T00:00:00.000Z', '2026-12-13T08:00:00+08:00'],
    ['a negative offset', '2026-12-13T08:00:00-05:30', '2026-12-13T13:30:00.000Z', '2026-12-13T08:00:00-05:30'],
    ['a fraction', '2026-12-13T08:00:00.123456+00:00', '2026-12-13T08:00:00.123Z', '2026-12-13T08:00:00+00:00'],
    // PHP's date parser rolls a day, an hour or a second past its unit over.
    ['a day past the month', '2026-02-30T00:00:00Z', '2026-03-02T00:00:00.000Z', '2026-03-02T00:00:00+00:00'],
    ['day zero', '2026-03-00T00:00:00Z', '2026-02-28T00:00:00.000Z', '2026-02-28T00:00:00+00:00'],
    ['hour 24', '2026-12-13T24:00:00Z', '2026-12-14T00:00:00.000Z', '2026-12-14T00:00:00+00:00'],
    ['a leap second', '2026-12-31T23:59:60Z', '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00+00:00'],
    ['an early year', '0099-01-01T00:00:00Z', '0099-01-01T00:00:00.000Z', '0099-01-01T00:00:00+00:00'],
  ])('reads the time of a trap file as PHP reads it (%s)', (_name, generatedAt, instant, written) => {
    const traps = TrapSet.fromJson(
      JSON.stringify({ version: 1, generated_at: generatedAt, traps: [{ path: '/a/b', family: 'x', name: 'ab' }] }),
    );

    expect(traps.generatedAt.toISOString().replace(/^\+0*/, '')).toBe(instant);
    expect((JSON.parse(traps.toJson()) as { generated_at: string }).generated_at).toBe(written);
  });

  it.each([
    ['month 13', '2026-13-01T00:00:00Z'],
    ['month 0', '2026-00-01T00:00:00Z'],
    ['day 32', '2026-12-32T00:00:00Z'],
    ['hour 25', '2026-12-13T25:00:00Z'],
    ['minute 60', '2026-12-13T08:60:00Z'],
    ['second 61', '2026-12-13T08:00:61Z'],
  ])('refuses a time PHP refuses (%s)', (_name, generatedAt) => {
    expect(() =>
      TrapSet.fromJson(
        JSON.stringify({ version: 1, generated_at: generatedAt, traps: [{ path: '/a/b', family: 'x', name: 'ab' }] }),
      ),
    ).toThrow('generated_at');
  });
});

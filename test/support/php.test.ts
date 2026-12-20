import { describe, expect, it } from 'vitest';
import { safeEqual, sha256Hex, utf8 } from '../../src/support/crypto.js';
import {
  asciiLower,
  asciiUpper,
  assertInt,
  debugType,
  ltrim,
  rawUrlEncode,
  rtrim,
  trim,
} from '../../src/support/php.js';

describe('PHP string semantics', () => {
  it('trims only ASCII whitespace and NUL by default', () => {
    expect(trim(' \t\n\r\0\x0Bx  ')).toBe('x ');
    expect(ltrim('..a.', '.')).toBe('a.');
    expect(rtrim('..a.', '.')).toBe('..a');
  });

  it('changes the case of ASCII letters only', () => {
    expect(asciiLower('ÀBC')).toBe('Àbc');
    expect(asciiUpper('àbc')).toBe('àBC');
  });

  it('encodes as rawurlencode() does', () => {
    expect(rawUrlEncode("a b!'()*~-_.")).toBe('a%20b%21%27%28%29%2A~-_.');
    expect(rawUrlEncode('Az09\n\u00E9\u{1F600}/')).toBe('Az09%0A%C3%A9%F0%9F%98%80%2F');
    // encodeURIComponent() throws on a lone surrogate; PHP has no such case.
    expect(rawUrlEncode('a\uD800b')).toBe('a%EF%BF%BDb');
  });

  it('names types as get_debug_type() does', () => {
    class Thing {
      readonly kind = 'thing';
    }

    expect(
      [null, undefined, 1, 1.5, 1n, true, 'x', () => 1, Symbol('s'), [], {}, Object.create(null), new Thing()].map(
        debugType,
      ),
    ).toEqual([
      'null',
      'null',
      'int',
      'float',
      'int',
      'bool',
      'string',
      'Closure',
      'symbol',
      'array',
      'array',
      'array',
      'Thing',
    ]);
  });

  it('refuses a number a PHP int parameter would refuse', () => {
    expect(() => {
      assertInt(3, 'n');
    }).not.toThrow();
    expect(() => {
      assertInt(1.5, 'n');
    }).toThrow(new TypeError('n must be an integer, 1.5 given.'));
    expect(() => {
      assertInt(Number.NaN, 'n');
    }).toThrow(TypeError);
  });
});

describe('crypto helpers', () => {
  it('hashes and compares as PHP does', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(utf8('é'))).toBe(sha256Hex('é'));
    expect(safeEqual('secret', 'secret')).toBe(true);
    expect(safeEqual('secret', 'secreT')).toBe(false);
    expect(safeEqual('secret', 'secrets')).toBe(false);
  });
});

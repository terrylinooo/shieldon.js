import { describe, expect, it } from 'vitest';
import { Base32 } from '../../src/auth/base32.js';
import { RecoveryCodes } from '../../src/auth/recovery-codes.js';
import { Totp } from '../../src/auth/totp.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { sha256Hex } from '../../src/support/crypto.js';

const bytes = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'utf8'));

describe('Totp', () => {
  // RFC 6238 appendix B, SHA-1, with its seed "12345678901234567890".
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('matches the RFC 6238 test vectors (%i)', (time, expected) => {
    const key = '12345678901234567890';

    expect(Totp.at(key, Totp.step(time), 8)).toBe(expected);
    expect(Totp.at(bytes(key), Totp.step(time), 8)).toBe(expected);
    expect(Totp.code(Base32.encode(key), time)).toBe(expected.slice(-6));
  });

  it.each([
    ['f', 'MY'],
    ['fo', 'MZXQ'],
    ['foo', 'MZXW6'],
    ['foob', 'MZXW6YQ'],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI'],
  ])('encodes and decodes base32 as RFC 4648 does (%s)', (text, encoded) => {
    expect(Base32.encode(text)).toBe(encoded);
    expect(Base32.encode(bytes(text))).toBe(encoded);
    expect(Base32.decode(encoded)).toEqual(bytes(text));
    expect(Base32.decode(`${encoded.toLowerCase()}====`)).toEqual(bytes(text));
  });

  it('decodes a secret typed with spaces, and round-trips any bytes', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);

    expect(Base32.decode('MZXW 6YTB OI')).toEqual(bytes('foobar'));
    expect(Base32.decode(Base32.encode(all))).toEqual(all);
    expect(Base32.encode(new Uint8Array())).toBe('');
  });

  it.each(['', '====', 'MZ1W', 'MZ!W'])('refuses what is not base32 (%j)', (text) => {
    expect(() => Base32.decode(text)).toThrow(new InvalidArgumentError('Not a base32 string.'));
  });

  it('makes 160-bit secrets', () => {
    const secret = Totp.secret();

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(Base32.decode(secret)).toHaveLength(20);
    expect(Totp.secret()).not.toBe(secret);
  });

  it('accepts a code one step either side, and never one step again', () => {
    const secret = Base32.encode('12345678901234567890');
    const time = 1111111111;
    const step = Totp.step(time);

    expect(Totp.verify(secret, '050471', time)).toBe(step);
    expect(Totp.verify(secret, '050 471', time)).toBe(step);
    expect(Totp.verify(secret, Totp.code(secret, time - 30), time)).toBe(step - 1);
    expect(Totp.verify(secret, Totp.code(secret, time + 30), time)).toBe(step + 1);
    expect(Totp.verify(secret, Totp.code(secret, time - 60), time)).toBeNull();
    expect(Totp.verify(secret, Totp.code(secret, time + 60), time)).toBeNull();
    // Replays: the step used last, or an earlier one, is refused.
    expect(Totp.verify(secret, '050471', time, step)).toBeNull();
    expect(Totp.verify(secret, Totp.code(secret, time - 30), time, step - 1)).toBeNull();
    expect(Totp.verify(secret, Totp.code(secret, time + 30), time, step)).toBe(step + 1);
    expect(Totp.verify(secret, '12345', time)).toBeNull();
    expect(Totp.verify(secret, 'abcdef', time)).toBeNull();
    expect(Totp.verify(secret, '0504711', time)).toBeNull();
    expect(Totp.verify(secret, '０５０４７１', time)).toBeNull();
  });

  it('steps like PHP intdiv(), and codes negative steps as unsigned 64-bit counters', () => {
    expect(Totp.step(-59)).toBe(-1);
    expect(Totp.at('12345678901234567890', -1)).toMatch(/^[0-9]{6}$/);
    expect(() => Totp.step(1.5)).toThrow(TypeError);
  });

  it('fails on negative digits, as PHP modulo by 10 ** -n does', () => {
    expect(() => Totp.at('12345678901234567890', 1, -1)).toThrow(RangeError);
    expect(Totp.at('12345678901234567890', 1, 0)).toBe('0');
    expect(Totp.at('12345678901234567890', 1, 8)).toBe('94287082');
  });

  it('writes the otpauth URI authenticator apps read', () => {
    expect(Totp.uri('JBSWY3DPEHPK3PXP', 'Shieldon (Example)', 'admin@example')).toBe(
      'otpauth://totp/Shieldon%20%28Example%29:admin%40example?secret=JBSWY3DPEHPK3PXP&issuer=Shieldon%20%28Example%29&algorithm=SHA1&digits=6&period=30',
    );
  });

  it('makes single-use recovery codes kept as hashes', () => {
    const codes = RecoveryCodes.generate();
    const hashes = RecoveryCodes.hashAll(codes);
    const third = codes[3] ?? '';

    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes[0]).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(hashes[0]).toBe(sha256Hex((codes[0] ?? '').replace('-', '')));
    expect(RecoveryCodes.generate(3)).toHaveLength(3);

    const left = RecoveryCodes.redeem(hashes, third.replace('-', ' ').toUpperCase());

    expect(left).toHaveLength(9);
    expect(left?.includes(hashes[3] ?? '')).toBe(false);
    expect(RecoveryCodes.redeem(left ?? [], third)).toBeNull();
    expect(RecoveryCodes.redeem(hashes, 'aaaaa-aaaaa')).toBeNull();
  });
});

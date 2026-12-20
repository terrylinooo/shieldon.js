import { createHmac, randomBytes } from 'node:crypto';
import { safeEqual, utf8 } from '../support/crypto.js';
import { assertInt, rawUrlEncode } from '../support/php.js';
import { Base32 } from './base32.js';

/**
 * Time-based one-time passwords (RFC 6238 over RFC 4226 HOTP): 30-second
 * steps, 6 digits, HMAC-SHA-1, which every authenticator app reads.
 *
 * verify() accepts the step before and after the current one, for a
 * clock a little off, and only a step later than the last one used, so
 * a code cannot be replayed: store the step it returns.
 */
export class Totp {
  static readonly PERIOD = 30;
  static readonly DIGITS = 6;
  /** Steps accepted on either side of the current one. */
  static readonly WINDOW = 1;
  /** 160 bits, the length RFC 4226 recommends for SHA-1. */
  static readonly SECRET_BYTES = 20;

  /** A new secret, base32 as authenticator apps take it. */
  static secret(): string {
    return Base32.encode(randomBytes(Totp.SECRET_BYTES));
  }

  /** The step of a Unix time (PHP `intdiv($time, 30)`). */
  static step(time: number): number {
    assertInt(time, 'time');

    return Math.trunc(time / Totp.PERIOD);
  }

  /**
   * The code for `step` from the raw key (RFC 4226 section 5.3). A string
   * key is taken as its UTF-8 bytes.
   *
   * @throws {RangeError} when `digits` is negative (PHP: DivisionByZeroError, modulo by `10 ** -n`).
   */
  static at(key: Uint8Array | string, step: number, digits: number = Totp.DIGITS): string {
    assertInt(step, 'step');
    assertInt(digits, 'digits');

    if (digits < 0) {
      throw new RangeError('Modulo by zero: digits must not be negative.');
    }

    const counter = Buffer.alloc(8);
    // PHP pack('J'): unsigned 64-bit big-endian, a negative step as two's complement.
    counter.writeBigUInt64BE(BigInt.asUintN(64, BigInt(step)));
    const hash = createHmac('sha1', typeof key === 'string' ? utf8(key) : key)
      .update(counter)
      .digest();
    const offset = (hash[19] ?? 0) & 0x0f;
    const value = hash.readUInt32BE(offset) & 0x7fffffff;

    return String(value % 10 ** digits).padStart(digits, '0');
  }

  /**
   * The code for a base32 secret at a Unix time.
   *
   * @throws {InvalidArgumentError} when `secret` is not base32.
   */
  static code(secret: string, time: number): string {
    return Totp.at(Base32.decode(secret), Totp.step(time));
  }

  /**
   * The step `code` belongs to, within the window around `time` and later
   * than `lastStep`; null when it matches none. Spaces in the code are
   * ignored.
   *
   * @throws {InvalidArgumentError} when `secret` is not base32.
   */
  static verify(secret: string, code: string, time: number, lastStep: number | null = null): number | null {
    const given = code.replaceAll(' ', '');

    if (!new RegExp(`^[0-9]{${String(Totp.DIGITS)}}$`).test(given)) {
      return null;
    }

    const key = Base32.decode(secret);
    const current = Totp.step(time);
    let found: number | null = null;

    // Every step in the window is compared, so the time taken does not
    // say which one matched.
    for (let step = current - Totp.WINDOW; step <= current + Totp.WINDOW; step++) {
      if (safeEqual(Totp.at(key, step), given) && (lastStep === null || step > lastStep)) {
        found ??= step;
      }
    }

    return found;
  }

  /**
   * The otpauth:// URI an authenticator app reads from a QR code. It
   * holds the secret: show it on the setup screen only, never log it.
   */
  static uri(secret: string, issuer: string, account: string): string {
    const query = Object.entries({
      secret,
      issuer,
      algorithm: 'SHA1',
      digits: String(Totp.DIGITS),
      period: String(Totp.PERIOD),
    })
      .map(([name, value]) => `${rawUrlEncode(name)}=${rawUrlEncode(value)}`)
      .join('&');

    return `otpauth://totp/${rawUrlEncode(issuer)}:${rawUrlEncode(account)}?${query}`;
  }
}

import { InvalidArgumentError } from '../errors.js';
import { asciiUpper, rtrim } from '../support/php.js';
import { utf8 } from '../support/crypto.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * RFC 4648 base32, the alphabet authenticator apps read TOTP secrets in.
 * Encodes without padding; decodes either way, in any case, ignoring
 * spaces (as a secret typed by hand comes).
 */
export class Base32 {
  /** Encode bytes (a string is taken as its UTF-8 bytes). */
  static encode(bytes: Uint8Array | string): string {
    const data = typeof bytes === 'string' ? utf8(bytes) : bytes;
    let out = '';
    let buffer = 0;
    let bits = 0;

    for (const byte of data) {
      buffer = ((buffer << 8) | byte) & 0xffff;
      bits += 8;

      while (bits >= 5) {
        out += ALPHABET.charAt((buffer >> (bits - 5)) & 0x1f);
        bits -= 5;
      }
    }

    // The last chunk is padded with zero bits on the right.
    return bits > 0 ? out + ALPHABET.charAt((buffer << (5 - bits)) & 0x1f) : out;
  }

  /**
   * @throws {InvalidArgumentError} when `text` is not base32.
   */
  static decode(text: string): Uint8Array {
    const clean = rtrim(asciiUpper(text.replaceAll(' ', '')), '=');

    if (!/^[A-Z2-7]+$/.test(clean)) {
      throw new InvalidArgumentError('Not a base32 string.');
    }

    const bytes: number[] = [];
    let buffer = 0;
    let bits = 0;

    for (const character of clean) {
      buffer = ((buffer << 5) | ALPHABET.indexOf(character)) & 0xffff;
      bits += 5;

      // Leftover bits short of a whole byte are dropped.
      if (bits >= 8) {
        bytes.push((buffer >> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }

    return Uint8Array.from(bytes);
  }
}

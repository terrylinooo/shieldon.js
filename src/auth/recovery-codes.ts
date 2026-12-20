import { randomInt } from 'node:crypto';
import { assertInt, asciiLower } from '../support/php.js';
import { safeEqual, sha256Hex } from '../support/crypto.js';

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * Single-use codes that stand in for a lost authenticator: shown once,
 * kept only as SHA-256 hashes. Each is 10 characters from an alphabet
 * without look-alikes (about 49 bits), written "abcde-fghjk"; a slow hash
 * adds nothing at that length.
 */
export class RecoveryCodes {
  static readonly COUNT = 10;

  static generate(count: number = RecoveryCodes.COUNT): string[] {
    assertInt(count, 'count');
    const codes: string[] = [];

    while (codes.length < count) {
      let code = '';

      for (let i = 0; i < 10; i++) {
        code += ALPHABET.charAt(randomInt(ALPHABET.length));
      }

      codes.push(`${code.slice(0, 5)}-${code.slice(5)}`);
    }

    return codes;
  }

  /** The hash to store: the code without case, spaces or dashes. */
  static hash(code: string): string {
    return sha256Hex(asciiLower(code.replace(/[ -]/g, '')));
  }

  static hashAll(codes: readonly string[]): string[] {
    return codes.map((code) => RecoveryCodes.hash(code));
  }

  /**
   * The hashes left once `code` is used, or null when `code` is not one
   * of them.
   */
  static redeem(hashes: readonly string[], code: string): string[] | null {
    const given = RecoveryCodes.hash(code);
    const left: string[] = [];
    let found = false;

    for (const hash of hashes) {
      if (!found && safeEqual(hash, given)) {
        found = true;
        continue;
      }

      left.push(hash);
    }

    return found ? left : null;
  }
}

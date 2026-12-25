import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { InvalidArgumentError } from '../errors.js';

/** How PasswordHasher hashes (tests and slow machines lower the cost). */
export interface PasswordHasherOptions {
  /** PBKDF2 iterations for new hashes; 600000 by default (OWASP's figure for PBKDF2-HMAC-SHA256). */
  iterations?: number;
}

/** `$pbkdf2-sha256$i=<iterations>$<salt>$<key>`, base64 without padding. */
const PHC = /^\$pbkdf2-sha256\$i=([1-9][0-9]{0,8})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]{43})$/;

const SALT_BYTES = 16;

const KEY_BYTES = 32;

/** The most iterations a stored hash may ask for, so a planted hash cannot stall a sign-in. */
const MAX_ITERATIONS = 100_000_000;

/** Standard base64 without its padding, as the PHC string format writes it. */
function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replaceAll('=', '');
}

/** The bytes of unpadded base64, or null when the text is not its canonical form. */
function unb64(text: string): Buffer | null {
  const bytes = Buffer.from(text, 'base64');

  return b64(bytes) === text ? bytes : null;
}

const pbkdf2Async = promisify(pbkdf2);

function derive(password: string, salt: Uint8Array, iterations: number): Promise<Buffer> {
  return pbkdf2Async(password, salt, iterations, KEY_BYTES, 'sha256');
}

/**
 * The panel's password hashes: PBKDF2-HMAC-SHA256 as a PHC string,
 * `$pbkdf2-sha256$i=600000$<16-byte salt>$<32-byte key>`, the format every
 * port of the panel shares. The iterations are read from each stored
 * hash, so a hash made with fewer keeps working, and needsRehash() says
 * when it should be made again (at the next sign-in). The key is compared
 * in constant time; the password is never kept.
 */
export class PasswordHasher {
  static readonly DEFAULT_ITERATIONS = 600_000;

  readonly iterations: number;

  /**
   * @throws {InvalidArgumentError} when the iterations are not a whole number from 1 to 100000000.
   */
  constructor(options: PasswordHasherOptions = {}) {
    this.iterations = options.iterations ?? PasswordHasher.DEFAULT_ITERATIONS;

    if (!Number.isSafeInteger(this.iterations) || this.iterations < 1 || this.iterations > MAX_ITERATIONS) {
      throw new InvalidArgumentError('The PBKDF2 iterations must be a whole number from 1 to 100000000.');
    }

    Object.freeze(this);
  }

  /** A new hash of `password`, with a random salt. */
  async hash(password: string): Promise<string> {
    return PasswordHasher.format(password, randomBytes(SALT_BYTES), this.iterations);
  }

  /** The hash of `password` with a given salt: for test vectors; use hash() otherwise. */
  static async format(password: string, salt: Uint8Array, iterations: number): Promise<string> {
    const key = await derive(password, salt, iterations);

    return `$pbkdf2-sha256$i=${String(iterations)}$${b64(salt)}$${b64(key)}`;
  }

  /** Whether `password` is the one `hash` was made from; false for a hash this class cannot read. */
  async verify(password: string, hash: string): Promise<boolean> {
    const parsed = PasswordHasher.parse(hash);

    if (parsed === null) {
      return false;
    }

    const key = await derive(password, parsed.salt, parsed.iterations);

    return timingSafeEqual(key, parsed.key);
  }

  /** Whether `hash` should be made again: unreadable, or with fewer iterations than this hasher uses. */
  needsRehash(hash: string): boolean {
    const parsed = PasswordHasher.parse(hash);

    return parsed === null || parsed.iterations < this.iterations;
  }

  private static parse(hash: string): { iterations: number; salt: Buffer; key: Buffer } | null {
    const match = PHC.exec(hash);
    const iterations = Number(match?.[1]);
    const salt = unb64(match?.[2] ?? '');
    const key = unb64(match?.[3] ?? '');

    if (match === null || iterations > MAX_ITERATIONS || salt === null || key === null) {
      return null;
    }

    return { iterations, salt, key };
  }
}

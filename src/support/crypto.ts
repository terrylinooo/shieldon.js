/**
 * Hashing and comparison helpers over node:crypto.
 *
 * @internal Not exported from the package root.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

/** The bytes of a string as PHP sees them: UTF-8. */
export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** PHP hash('sha256', $data): lower-case hex. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * PHP hash_equals(): whether two secrets are equal, in a time that does
 * not depend on where they differ. Strings of different lengths are
 * unequal at once, as in PHP (the length is not secret).
 */
export function safeEqual(known: string, given: string): boolean {
  const a = utf8(known);
  const b = utf8(given);

  return a.length === b.length && timingSafeEqual(a, b);
}

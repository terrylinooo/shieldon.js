/**
 * What the self-hosted CAPTCHAs (image, proof of work, slider) share:
 * random numbers from the CSPRNG, the posted fields they read, and the
 * HMACs that sign their tokens.
 *
 * @internal Not exported from the package root.
 */
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { InvalidArgumentError } from '../errors.js';
import { utf8 } from '../support/crypto.js';
import type { CaptchaInput } from './captcha-interface.js';

/** PHP random_int(): a whole number from `min` to `max`, both included, from the CSPRNG. */
export function between(min: number, max: number): number {
  return randomInt(min, max + 1);
}

/** PHP bin2hex(random_bytes($bytes)). */
export function randomHex(bytes: number): string {
  return randomBytes(bytes).toString('hex');
}

/** A posted field, when it is a string; null when it is missing or anything else (an array, say). */
export function postedString(input: CaptchaInput, name: string): string | null {
  const value = Object.hasOwn(input, name) ? input[name] : undefined;

  return typeof value === 'string' ? value : null;
}

/**
 * The secret's bytes, checked to be at least 16 long. The secret never
 * reaches an error message.
 *
 * @throws {InvalidArgumentError} with `message` when it is shorter.
 */
export function secretBytes(secret: string | Uint8Array, message: string): Uint8Array {
  const bytes = typeof secret === 'string' ? utf8(secret) : Uint8Array.from(secret);

  if (bytes.length < 16) {
    throw new InvalidArgumentError(message);
  }

  return bytes;
}

/**
 * hash_hmac('sha256', implode("\n", [$version, ...$values]), $secret, true)
 * as base64url without padding: 43 characters.
 */
export function signature(secret: Uint8Array, version: string, values: readonly string[]): string {
  return createHmac('sha256', secret)
    .update([version, ...values].join('\n'))
    .digest('base64url');
}

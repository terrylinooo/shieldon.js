import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { SecretBox } from '../contracts/secret-box.js';
import { InvalidArgumentError } from '../errors.js';
import { UnreadableSecretError } from '../settings/unreadable-secret.js';

const PREFIX = 'v1.';

const IV_BYTES = 12;

const TAG_BYTES = 16;

/**
 * A SecretBox over a secret key of the app's: AES-256-GCM, under a key
 * HKDF-SHA256 derives from it, so one secret key can serve other uses
 * under other labels. A sealed value is `v1.` and base64url of the IV,
 * the ciphertext and the tag; altering any of it, or opening it with
 * another key, fails.
 *
 * The admin panel seals its accounts' TOTP secrets with it, under the
 * panel's `secretKey`.
 */
export class KeyedSecretBox implements SecretBox {
  /** The shortest secret key taken. */
  static readonly MIN_KEY_LENGTH = 32;

  private readonly key: Buffer;

  /**
   * @param secretKey At least 32 characters, random: `openssl rand -base64 32` gives one.
   * @param label What the sealed values are for; another label derives another key.
   * @throws {InvalidArgumentError} when the secret key is shorter than 32 characters.
   */
  constructor(secretKey: string, label = 'shieldon panel secrets') {
    if (secretKey.length < KeyedSecretBox.MIN_KEY_LENGTH) {
      throw new InvalidArgumentError(
        `The secret key must have at least ${String(KeyedSecretBox.MIN_KEY_LENGTH)} characters; "openssl rand -base64 32" makes one.`,
      );
    }

    this.key = Buffer.from(hkdfSync('sha256', secretKey, Buffer.alloc(0), label, 32));
    Object.freeze(this);
  }

  seal(secret: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const sealed = Buffer.concat([iv, cipher.update(secret, 'utf8'), cipher.final(), cipher.getAuthTag()]);

    return PREFIX + sealed.toString('base64url');
  }

  /**
   * @throws {UnreadableSecretError} when it was sealed with another key or label, or altered.
   */
  open(sealed: string): string {
    const bytes = sealed.startsWith(PREFIX) ? Buffer.from(sealed.slice(PREFIX.length), 'base64url') : Buffer.alloc(0);

    if (bytes.length < IV_BYTES + TAG_BYTES) {
      throw UnreadableSecretError.sealedElsewhere();
    }

    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, IV_BYTES));
      decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));

      return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES, bytes.length - TAG_BYTES)), decipher.final()]).toString(
        'utf8',
      );
    } catch {
      throw UnreadableSecretError.sealedElsewhere();
    }
  }
}

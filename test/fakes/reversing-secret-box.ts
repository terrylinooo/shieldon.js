import type { SecretBox } from '../../src/contracts/secret-box.js';
import { UnreadableSecretError } from '../../src/settings/unreadable-secret.js';

/** Seals a secret as "sealed:" and the secret reversed: enough to tell a sealed value from a clear one. */
export class ReversingSecretBox implements SecretBox {
  seal(secret: string): string {
    return `sealed:${Array.from(secret).reverse().join('')}`;
  }

  open(sealed: string): string {
    if (!sealed.startsWith('sealed:')) {
      throw UnreadableSecretError.sealedElsewhere();
    }

    return Array.from(sealed.slice(7)).reverse().join('');
  }
}

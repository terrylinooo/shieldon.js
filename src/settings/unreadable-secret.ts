import { RuntimeError } from '../errors.js';

function nameOf(key: string | null): string {
  return key === null ? 'A stored secret' : `Setting "${key}"`;
}

/**
 * A stored secret that cannot be opened: it was sealed with another key
 * (the encryption key was rotated, say) or altered, and must be entered
 * again; or there is no SecretBox to open it with. The message names the
 * setting, never the value.
 */
export class UnreadableSecretError extends RuntimeError {
  private constructor(
    message: string,
    readonly key: string | null,
    cause: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
  }

  /**
   * The SecretBox could not open it: another key sealed it, or it was altered.
   *
   * @param cause What the SecretBox caught, if anything; never the secret.
   */
  static sealedElsewhere(key: string | null = null, cause?: unknown): UnreadableSecretError {
    return new UnreadableSecretError(
      `${nameOf(key)} was stored encrypted with another key (was the encryption key, APP_KEY in Laravel, changed?) or altered: enter it again.`,
      key,
      cause,
    );
  }

  static noBox(key: string): UnreadableSecretError {
    return new UnreadableSecretError(
      `${nameOf(key)} is stored sealed and needs a SecretBox to be opened.`,
      key,
      undefined,
    );
  }

  /** The same failure, naming the setting. */
  forKey(key: string): UnreadableSecretError {
    return UnreadableSecretError.sealedElsewhere(key, this.cause);
  }
}

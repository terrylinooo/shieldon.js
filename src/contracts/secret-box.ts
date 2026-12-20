/**
 * Seals the credentials stored as settings (`SettingType.Secret`), so the
 * settings store and its cache hold them encrypted, and opens them again
 * for the code that needs them. Either method may be async (a key held
 * by a key management service).
 */
export interface SecretBox {
  /** The secret, encrypted and authenticated, as a string a settings store keeps. */
  seal(secret: string): string | Promise<string>;

  /**
   * The secret sealed by seal().
   *
   * @throws {UnreadableSecretError} (or rejects with it) when it was sealed with another key or altered; its message never holds the value.
   */
  open(sealed: string): string | Promise<string>;
}

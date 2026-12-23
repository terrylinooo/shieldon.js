import { RecoveryCodes } from '../auth/recovery-codes.js';
import { Totp } from '../auth/totp.js';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { SecretBox } from '../contracts/secret-box.js';
import { TwoFactorMethod } from '../enums/two-factor-method.js';
import type { AccountStore } from './account-store.js';
import type { Account } from './account.js';
import { AccountError } from './accounts.js';

/**
 * An account's second factor (PHP `TwoFactor`): a TOTP secret sealed by
 * the panel's SecretBox, and ten single-use recovery codes kept as
 * hashes.
 *
 * Setting it up takes two steps: begin() stores a new secret, not yet in
 * force, and hands back the secret and the otpauth URI for the QR code;
 * confirm() turns it on once a code from the app matches, and hands back
 * the recovery codes. Neither is stored or logged in clear anywhere else.
 *
 * @internal Not exported from the package root.
 */
export class TwoFactor {
  constructor(
    private readonly store: AccountStore,
    private readonly box: SecretBox,
    private readonly clock: Clock,
    /** The issuer an authenticator app shows: the app's name. */
    private readonly issuer: string,
  ) {}

  /**
   * A new secret, in force once confirmed. Replaces one begun before.
   *
   * @throws {AccountError} (rejects) when the account has one on already.
   */
  async begin(account: Account): Promise<{ secret: string; uri: string }> {
    if (account.twoFactor) {
      throw new AccountError('two_factor', 'Two-factor authentication is already on: turn it off first.');
    }

    const secret = Totp.secret();

    await this.store.setTwoFactor(
      account.id,
      { secret: await this.box.seal(secret), confirmedAt: null, recovery: [], lastStep: null },
      this.now(),
    );

    return { secret, uri: Totp.uri(secret, this.issuer, account.username) };
  }

  /**
   * Turn the secret begun on with a code from the app: the recovery
   * codes, or null when the code does not match (or nothing was begun).
   */
  async confirm(account: Account, code: string): Promise<string[] | null> {
    const stored = await this.store.twoFactor(account.id);
    const secret = await this.open(stored.secret);

    if (account.twoFactor || secret === null) {
      return null;
    }

    const step = Totp.verify(secret, code, this.now(), stored.lastStep);

    if (step === null) {
      return null;
    }

    const codes = RecoveryCodes.generate();

    await this.store.setTwoFactor(
      account.id,
      { confirmedAt: this.now(), recovery: RecoveryCodes.hashAll(codes), lastStep: step },
      this.now(),
    );

    return codes;
  }

  /**
   * New recovery codes in place of the old ones.
   *
   * @throws {AccountError} (rejects) when two-factor authentication is off.
   */
  async regenerate(account: Account): Promise<string[]> {
    if (!account.twoFactor) {
      throw new AccountError('two_factor', 'Two-factor authentication is off.');
    }

    const codes = RecoveryCodes.generate();
    await this.store.setTwoFactor(account.id, { recovery: RecoveryCodes.hashAll(codes) }, this.now());

    return codes;
  }

  /** Turn it off, and forget the secret and the codes. */
  async disable(account: Account): Promise<void> {
    await this.store.setTwoFactor(
      account.id,
      { secret: null, confirmedAt: null, recovery: [], lastStep: null },
      this.now(),
    );
  }

  /**
   * Whether `code` is the app's current code, never used before, or one
   * of the recovery codes, which is then used up: which of the two it
   * matched, or null when it matched neither.
   */
  async verify(account: Account, code: string): Promise<TwoFactorMethod | null> {
    const stored = await this.store.twoFactor(account.id);
    const secret = await this.open(stored.secret);

    if (stored.confirmedAt === null || secret === null) {
      return null;
    }

    const step = Totp.verify(secret, code, this.now(), stored.lastStep);

    if (step !== null) {
      return (await this.store.useStep(account.id, step)) ? TwoFactorMethod.Totp : null;
    }

    const left = RecoveryCodes.redeem(stored.recovery, code);

    return left !== null && (await this.store.swapRecovery(account.id, stored.recovery, left))
      ? TwoFactorMethod.RecoveryCode
      : null;
  }

  /** How many recovery codes are left. */
  async recoveryLeft(account: Account): Promise<number> {
    return (await this.store.twoFactor(account.id)).recovery.length;
  }

  /** The secret, or null when there is none or it cannot be read (sealed under another key: reset the account's 2FA). */
  private async open(sealed: string | null): Promise<string | null> {
    if (sealed === null) {
      return null;
    }

    try {
      const secret = await this.box.open(sealed);
      Totp.code(secret, 0);

      return secret;
    } catch {
      return null;
    }
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }
}

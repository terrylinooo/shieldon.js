import type { Permissions } from '../access/permissions.js';
import type { AccountStore } from './account-store.js';
import type { Clock } from '../contracts/clock.js';
import { type Role, roleGrant } from '../enums/role.js';
import { InvalidArgumentError } from '../errors.js';
import { Timestamp } from '../clock/timestamp.js';
import { sha256Hex } from '../support/crypto.js';
import type { Account } from './account.js';
import type { PasswordHasher } from './password-hasher.js';

/**
 * An account change refused (PHP `AccountException`): `field` is the
 * input it is about (username, name, password, role, account), for a 422's
 * `errors`; the message never holds a password.
 */
export class AccountError extends InvalidArgumentError {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

/** The length of a text as PHP's mb_strlen() counts it: code points. */
function length(text: string): number {
  return Array.from(text).length;
}

/**
 * The rules about the panel's accounts, which the panel and the CLI
 * (`shieldon admin`) share (PHP `Accounts`): a username is unique and
 * plain, a password has 12 to 256 characters and is kept only as a
 * PasswordHasher hash, an Owner holds every permission.
 */
export class Accounts {
  static readonly MIN_PASSWORD = 12;

  /** Long enough for any passphrase, short enough to keep hashing cheap. */
  static readonly MAX_PASSWORD = 256;

  static readonly USERNAME = /^[A-Za-z0-9][A-Za-z0-9._@-]{1,63}$/;

  static readonly MAX_NAME = 100;

  constructor(
    private readonly store: AccountStore,
    private readonly hasher: PasswordHasher,
    private readonly clock: Clock,
  ) {}

  find(id: number): Promise<Account | null> {
    return this.store.find(id);
  }

  findByUsername(username: string): Promise<Account | null> {
    return this.store.findByUsername(username.trim());
  }

  all(): Promise<Account[]> {
    return this.store.all();
  }

  async hasOwner(): Promise<boolean> {
    return (await this.store.owners()) > 0;
  }

  /**
   * @param permissions The boxes ticked; null for the role's preset.
   * @throws {AccountError} (rejects) when the username is malformed or taken, the name too long or the password too short or too long.
   */
  async create(
    username: string,
    name: string,
    password: string,
    role: Role,
    permissions: Permissions | null = null,
  ): Promise<Account> {
    const plain = username.trim();

    if (!Accounts.USERNAME.test(plain)) {
      throw new AccountError(
        'username',
        'A username has 2 to 64 letters, digits, dots, dashes, underscores or @, and starts with a letter or a digit.',
      );
    }

    if ((await this.store.findByUsername(plain)) !== null) {
      throw new AccountError('username', 'This username is taken.');
    }

    const display = Accounts.name(name, plain);
    Accounts.assertPassword(password);

    const id = await this.store.insert(
      {
        username: plain,
        name: display,
        passwordHash: await this.hasher.hash(password),
        role,
        permissions: roleGrant(role, permissions),
      },
      this.now(),
    );

    const account = await this.store.find(id);

    if (account === null) {
      throw new AccountError('username', 'The account could not be read back.');
    }

    return account;
  }

  /**
   * @throws {AccountError} (rejects) when the password is too short or too long.
   */
  async setPassword(account: Account, password: string): Promise<void> {
    Accounts.assertPassword(password);

    await this.store.setPassword(account.id, await this.hasher.hash(password), this.now());
  }

  /** Turn the account's second factor off: its secret, recovery codes and last step go. */
  async resetTwoFactor(account: Account): Promise<void> {
    await this.store.setTwoFactor(
      account.id,
      { secret: null, confirmedAt: null, recovery: [], lastStep: null },
      this.now(),
    );
  }

  async checkPassword(account: Account, password: string): Promise<boolean> {
    const hash = await this.store.password(account.id);

    return hash !== null && (await this.hasher.verify(password, hash));
  }

  /**
   * The account `username` names, if `password` is its password. An
   * unknown username costs one hash check too, so the time taken does not
   * say whether it exists. A right password whose hash has fewer
   * iterations than the hasher's is hashed again.
   */
  async attempt(username: string, password: string): Promise<Account | null> {
    const account = length(password) > Accounts.MAX_PASSWORD ? null : await this.findByUsername(username);
    const hash = account === null ? null : await this.store.password(account.id);

    if (account === null || hash === null) {
      // A hash no password gives, as costly as a real one (PHP checks the
      // first account's hash instead, which costs a read of every account).
      const dummy = `$pbkdf2-sha256$i=${String(this.hasher.iterations)}$${'A'.repeat(22)}$${'A'.repeat(43)}`;
      await this.hasher.verify(password, dummy);

      return null;
    }

    if (!(await this.hasher.verify(password, hash))) {
      return null;
    }

    if (this.hasher.needsRehash(hash)) {
      await this.store.setPassword(account.id, await this.hasher.hash(password), this.now());
    }

    return account;
  }

  /** Record a sign-in: now, from `ip`. */
  async recordLogin(account: Account, ip: string | null): Promise<void> {
    await this.store.recordLogin(account.id, this.now(), ip);
  }

  /**
   * A fingerprint of the account's password hash (PHP
   * `Accounts::fingerprint()`): a session keeps the one of its sign-in and
   * ends when they no longer match, so a new password (from the panel or
   * `shieldon admin password`) ends every older session, whatever the
   * session store and whichever process holds it.
   */
  async fingerprint(account: Account): Promise<string> {
    return sha256Hex((await this.store.password(account.id)) ?? '');
  }

  /**
   * @throws {AccountError} when the password is too short or too long.
   */
  static assertPassword(password: string): void {
    const count = length(password);

    if (count < Accounts.MIN_PASSWORD) {
      throw new AccountError('password', `A password has at least ${String(Accounts.MIN_PASSWORD)} characters.`);
    }

    if (count > Accounts.MAX_PASSWORD) {
      throw new AccountError('password', `A password has at most ${String(Accounts.MAX_PASSWORD)} characters.`);
    }
  }

  private static name(name: string, username: string): string {
    const plain = name.trim();

    if (length(plain) > Accounts.MAX_NAME) {
      throw new AccountError('name', `A name has at most ${String(Accounts.MAX_NAME)} characters.`);
    }

    return plain === '' ? username : plain;
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }
}

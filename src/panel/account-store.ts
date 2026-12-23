import type { Permissions } from '../access/permissions.js';
import type { Role } from '../enums/role.js';
import type { Account } from './account.js';

/** A new account, its password already hashed. */
export interface NewAccount {
  username: string;
  name: string;
  /** The PHC string PasswordHasher made. */
  passwordHash: string;
  role: Role;
  permissions: Permissions;
}

/** The second factor as stored: nothing in it is a secret in clear. */
export interface StoredTwoFactor {
  /** The TOTP secret, sealed; null when none is set up. */
  secret: string | null;
  /** Unix seconds when the setup was confirmed; null while it is not. */
  confirmedAt: number | null;
  /** The SHA-256 hashes of the recovery codes left. */
  recovery: readonly string[];
  /** The last TOTP step used, so a code cannot be used twice. */
  lastStep: number | null;
}

/**
 * The admin panel's accounts (PHP `Shieldon\Laravel\Storage\AccountStore`).
 * They are the panel's own, apart from the app's users and from the PHP
 * package's. A username is stored in lower case and looked up without
 * case. Secrets go in already hashed or sealed, and come out only through
 * the methods named after them. Times are Unix seconds.
 *
 * InMemoryAccountStore keeps them in the process (tests, a single
 * process), SqlAccountStore in a SQL database.
 */
export interface AccountStore {
  find(id: number): Promise<Account | null>;

  findByUsername(username: string): Promise<Account | null>;

  /** Every account, by username. */
  all(): Promise<Account[]>;

  /** How many accounts are Owners. */
  owners(): Promise<number>;

  /** Store a new account; resolves to its id, the next of the store's. */
  insert(account: NewAccount, now: number): Promise<number>;

  /** The password hash; null for an account that does not exist. */
  password(id: number): Promise<string | null>;

  setPassword(id: number, hash: string, now: number): Promise<void>;

  /** The second factor; empty for an account that does not exist. */
  twoFactor(id: number): Promise<StoredTwoFactor>;

  /** Change the fields of the second factor `values` names, and only those. */
  setTwoFactor(id: number, values: Partial<StoredTwoFactor>, now: number): Promise<void>;

  /**
   * Move the last TOTP step used forward, only if `step` is later than
   * the one stored: of two requests with the same code, one wins.
   */
  useStep(id: number, step: number): Promise<boolean>;

  /**
   * Replace the recovery codes' hashes only if they are still `before`: a
   * code used twice at once works once.
   */
  swapRecovery(id: number, before: readonly string[], after: readonly string[]): Promise<boolean>;

  recordLogin(id: number, now: number, ip: string | null): Promise<void>;
}

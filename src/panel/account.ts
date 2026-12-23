import type { Permissions } from '../access/permissions.js';
import { type Role, roleGrant } from '../enums/role.js';

/** What an Account holds (PHP `Account`'s constructor arguments). */
export interface AccountData {
  id: number;
  /** In lower case. */
  username: string;
  name: string;
  role: Role;
  permissions: Permissions;
  /** Whether a second factor is set up and confirmed. */
  twoFactor: boolean;
  /** Unix seconds, or null before the first sign-in. */
  lastLoginAt: number | null;
  lastLoginIp: string | null;
  /** Unix seconds. */
  createdAt: number;
}

/**
 * One of the panel's own accounts, as an AccountStore reads it. It holds
 * no secret: the password hash, the TOTP secret and the recovery codes
 * stay in the store, read only where they are checked.
 */
export class Account {
  readonly id: number;
  readonly username: string;
  readonly name: string;
  readonly role: Role;
  readonly permissions: Permissions;
  readonly twoFactor: boolean;
  readonly lastLoginAt: number | null;
  readonly lastLoginIp: string | null;
  readonly createdAt: number;

  constructor(data: AccountData) {
    this.id = data.id;
    this.username = data.username;
    this.name = data.name;
    this.role = data.role;
    this.permissions = data.permissions;
    this.twoFactor = data.twoFactor;
    this.lastLoginAt = data.lastLoginAt;
    this.lastLoginIp = data.lastLoginIp;
    this.createdAt = data.createdAt;
    Object.freeze(this);
  }

  /** The same account with `changes` made. */
  with(changes: Partial<AccountData>): Account {
    return new Account({
      id: this.id,
      username: this.username,
      name: this.name,
      role: this.role,
      permissions: this.permissions,
      twoFactor: this.twoFactor,
      lastLoginAt: this.lastLoginAt,
      lastLoginIp: this.lastLoginIp,
      createdAt: this.createdAt,
      ...changes,
    });
  }

  /** Whether the permissions are the role's preset, or ticked by hand. */
  isCustom(): boolean {
    return !this.permissions.equals(roleGrant(this.role));
  }
}

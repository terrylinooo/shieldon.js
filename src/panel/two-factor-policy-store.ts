import type { Role } from '../enums/role.js';

/**
 * Where the admin panel keeps its two-factor policy (PHP
 * `TwoFactorPolicy`): the roles an Owner requires two-factor
 * authentication of. An account of such a role without it is sent to the
 * setup screen right after its password, and can do nothing else until
 * it is on. Not a setting of the firewall: only the panel reads it.
 *
 * InMemoryTwoFactorPolicyStore keeps it in the process,
 * SqlTwoFactorPolicyStore in a SQL database.
 */
export interface TwoFactorPolicyStore {
  /** The roles that must use two-factor authentication, in the order of Role. */
  roles(): Promise<Role[]>;

  /** Require it of `roles` (and of no other role) from now on; `now` in Unix seconds. */
  put(roles: readonly Role[], now: number): Promise<void>;
}

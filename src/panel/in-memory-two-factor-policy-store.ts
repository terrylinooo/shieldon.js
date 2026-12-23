import { Role } from '../enums/role.js';
import { enumCases } from '../support/enum.js';
import type { TwoFactorPolicyStore } from './two-factor-policy-store.js';

/**
 * A TwoFactorPolicyStore in this process's memory: for tests, and for an
 * app that sets its policy at start (`new InMemoryTwoFactorPolicyStore(['admin'])`).
 */
export class InMemoryTwoFactorPolicyStore implements TwoFactorPolicyStore {
  private current: Role[] = [];

  constructor(roles: readonly Role[] = []) {
    this.current = InMemoryTwoFactorPolicyStore.sorted(roles);
  }

  roles(): Promise<Role[]> {
    return Promise.resolve([...this.current]);
  }

  put(roles: readonly Role[]): Promise<void> {
    this.current = InMemoryTwoFactorPolicyStore.sorted(roles);

    return Promise.resolve();
  }

  /** The roles of `roles`, once each, in the order of Role. */
  static sorted(roles: readonly unknown[]): Role[] {
    return enumCases(Role).filter((role) => roles.includes(role));
  }
}

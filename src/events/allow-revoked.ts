import type { Rule } from '../rules/rule.js';

/**
 * Dispatched when an administrator takes back an allow (RevokeAllow).
 */
export class AllowRevoked {
  /**
   * @param rule The allow that was deleted.
   */
  constructor(readonly rule: Rule) {
    Object.freeze(this);
  }
}

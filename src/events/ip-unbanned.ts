import type { Rule } from '../rules/rule.js';

/**
 * Dispatched when an administrator lifts a ban (UnbanIp).
 */
export class IpUnbanned {
  /**
   * @param rule The ban that was deleted.
   */
  constructor(readonly rule: Rule) {
    Object.freeze(this);
  }
}

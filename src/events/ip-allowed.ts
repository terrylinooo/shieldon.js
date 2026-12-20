import type { Rule } from '../rules/rule.js';

/**
 * Dispatched when an administrator allows an IP address (AllowIp).
 */
export class IpAllowed {
  /**
   * @param rule The allow as stored.
   */
  constructor(readonly rule: Rule) {
    Object.freeze(this);
  }
}

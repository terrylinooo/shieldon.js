import type { Rule } from '../rules/rule.js';

/**
 * Dispatched when a ban is stored: by an administrator (BanIp), or
 * automatically, through the Firewall, when a challenged visitor is
 * banned for a while (TemporaryBans) or a stage asked for a ban
 * (RequestedBans: the honeypot; `Rule.reason` says which).
 */
export class IpBanned {
  /**
   * @param rule The ban as stored.
   * @param manual Whether an administrator banned the address.
   */
  constructor(
    readonly rule: Rule,
    readonly manual: boolean,
  ) {
    Object.freeze(this);
  }
}

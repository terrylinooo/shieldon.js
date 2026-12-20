import { Timestamp } from '../clock/timestamp.js';
import { IpFamily } from '../enums/ip-family.js';
import type { Reason } from '../enums/reason.js';
import { IpRange } from '../net/ip-range.js';
import type { Rule } from '../rules/rule.js';

/**
 * One address or CIDR range on an edge firewall's blocklist.
 *
 * Entries are compared by `cidr`, the canonical CIDR form, so
 * "192.0.2.1", "192.0.2.1/32" and "::ffff:192.0.2.1" are one entry.
 * `reason` and `since` come from the ban the entry was built from; an
 * entry read back from a provider has neither.
 */
export class EdgeEntry {
  /** The canonical CIDR form: "192.0.2.1/32", "2001:db8::/48". */
  readonly cidr: string;

  readonly family: IpFamily;

  /** When the ban began, to the second, or null when unknown. */
  readonly since: Date | null;

  /**
   * @throws {InvalidArgumentError} when `range` is not an IP address or CIDR range.
   */
  constructor(
    range: string,
    readonly reason: Reason | null = null,
    since: Date | null = null,
  ) {
    const parsed = IpRange.parse(range);
    this.cidr = parsed.cidr();
    this.family = parsed.isIpv4() ? IpFamily.V4 : IpFamily.V6;
    this.since = since === null ? null : Timestamp.truncate(since);
    Object.freeze(this);
  }

  /**
   * The entry for a stored ban: its address, reason and creation time
   * (for an escalated ban, when it became permanent).
   */
  static fromRule(rule: Rule): EdgeEntry {
    return new EdgeEntry(rule.ip, rule.reason, rule.createdAt);
  }

  range(): IpRange {
    return IpRange.parse(this.cidr);
  }

  isSingleAddress(): boolean {
    return this.range().isSingleAddress();
  }

  /**
   * The address alone for a single address ("192.0.2.1"), the CIDR form
   * otherwise: what most providers take.
   */
  notation(): string {
    return this.isSingleAddress() ? (this.cidr.split('/')[0] ?? this.cidr) : this.cidr;
  }
}

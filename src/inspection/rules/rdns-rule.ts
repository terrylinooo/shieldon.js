import type { HostnameResolver } from '../../contracts/hostname-resolver.js';
import { ForwardConfirmation } from '../../dns/forward-confirmation.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { Hostname } from '../../net/hostname.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import { Fragments } from './fragments.js';

/** What an RdnsRule checks (PHP named arguments). */
export interface RdnsRuleOptions {
  /** Domains; a hostname equal to or under one is denied. */
  deny?: Iterable<string>;
  /** Deny addresses without a PTR record. */
  requireHostname?: boolean;
  /** Deny hostnames whose A/AAAA records do not point back to the visitor's IP. */
  requireForwardMatch?: boolean;
}

/**
 * Denies visitors by the reverse DNS (PTR) hostname of their IP.
 *
 * - `deny` lists domains; a hostname equal to or under one is denied.
 * - `requireHostname` denies addresses without a PTR record.
 * - `requireForwardMatch` denies hostnames whose A/AAAA records do not
 *   point back to the visitor's IP (forward-confirmed reverse DNS).
 *
 * The two flags together are 2.x strict mode. Every inspection costs a DNS
 * lookup, so give the rule a CachedResolver; with nothing configured it
 * does no lookup at all.
 *
 * The cache is keyed by address, so a client that rotates through many
 * addresses (an IPv6 /64 with a slow reverse zone it controls) misses it on
 * every request and holds a request for the resolver's timeout each time.
 * Unlike TrustedBotRule, this rule has no lookup budget: keep it off on
 * sites reachable over IPv6 unless something in front of it (a CDN, a
 * proxy rule) bounds how many new addresses one network can bring.
 */
export class RdnsRule implements Stage {
  private readonly deny: readonly string[];
  private readonly requireHostname: boolean;
  private readonly requireForwardMatch: boolean;

  /**
   * @throws {InvalidArgumentError} when a domain is blank.
   */
  constructor(
    private readonly resolver: HostnameResolver,
    options: RdnsRuleOptions = {},
  ) {
    this.deny = Object.freeze(Fragments.from(options.deny ?? [], 'rDNS domain'));
    this.requireHostname = options.requireHostname ?? false;
    this.requireForwardMatch = options.requireForwardMatch ?? false;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'rdns',
      name: 'Reverse DNS',
      description:
        'Denies visitors by the reverse DNS hostname of their address: a listed domain or one under it (without regard to letter case), and, when those options are on, no hostname or one that does not resolve back. A DNS lookup for each new address (then cached) with no budget, so a client rotating IPv6 addresses can hold workers in slow lookups: turn it on only behind a CDN or a proxy rate limit.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Dns,
      settings: ['rules.rdns.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    if (this.deny.length === 0 && !this.requireHostname && !this.requireForwardMatch) {
      return null;
    }

    const hostname = await this.resolver.hostname(visitor.ip);

    if (hostname === null) {
      return this.requireHostname || this.requireForwardMatch
        ? Verdict.deny(Reason.RdnsDenied, { detail: 'no reverse DNS record' })
        : null;
    }

    if (this.deny.some((domain) => Hostname.isWithin(hostname, domain))) {
      return Verdict.deny(Reason.RdnsDenied, { detail: hostname });
    }

    if (this.requireForwardMatch && !(await ForwardConfirmation.pointsBack(this.resolver, hostname, visitor.ip))) {
      return Verdict.deny(Reason.RdnsDenied, { detail: `${hostname} does not resolve back` });
    }

    return null;
  }
}

import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { Action } from '../enums/action.js';
import { Reason } from '../enums/reason.js';
import { RuleType } from '../enums/rule-type.js';
import type { BanRequest } from '../inspection/ban-request.js';
import { RuleListRule } from '../inspection/rules/rule-list-rule.js';
import type { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import { IpAddress } from '../net/ip-address.js';
import { IpRange } from '../net/ip-range.js';
import { Rule } from './rule.js';

/** What RequestedBans counts with (PHP named arguments). */
export interface RequestedBansOptions {
  /** Counts the requests a ban waits for (BanRequest.after); without it, the first bans. */
  counters?: CounterStore | null;
  /** The IPv6 network those requests are counted by, as the filters' ipv6Prefix. */
  ipv6Prefix?: number;
}

/**
 * Stores the bans deny verdicts ask for (Verdict.deny({ ban }), a
 * BanRequest), as the honeypot (HoneypotRule) asks for one for a client
 * that requested a decoy URL, and the scanner probes (ProbeRule) for one
 * that keeps probing.
 *
 * The stage that asks stays free of side effects (the panel's dry run
 * may run it, and shows the ban it would ask for); the Firewall stores
 * the ban, as it stores TemporaryBans', and announces it (IpBanned). The
 * ban is a deny, not a temporary ban: a CAPTCHA cannot lift it, and
 * RuleListRule refuses the address on every later request.
 *
 * An internal address (loopback, private, shared or link-local: INTERNAL)
 * is denied but never banned. Such a client address almost always means
 * a proxy the app does not trust yet, whose one ban would shut out every
 * visitor behind it.
 *
 * A rule the address already has wins when it is an allow (an
 * administrator's, whatever the order of the stages), a manual ban
 * (whatever its length) or a ban that lasts at least as long; a
 * temporary ban or a shorter automatic ban is replaced. A verdict giving
 * Reason.ManualBan is never stored: that reason marks an administrator's
 * ban, which the edge firewalls get first. That costs one lookup, and one
 * write, only for a request that asked for a ban; a verdict of a stored
 * rule (RuleListRule.STORED_RULE) costs nothing.
 *
 * A ban that waits for several requests (BanRequest.after) is counted in
 * `counters`, by reason and client (an IPv4 address, or the IPv6 network
 * of `ipv6Prefix` bits, as the filters count: a scanner rotating through
 * its /64 is one client), in windows of BanRequest.within seconds aligned
 * to the epoch. The requests of the window and of the one before are
 * added up, so a client needs to stay under `after` in any two windows in
 * a row to escape, not in each one: at most about (after - 1) / 2
 * requests a window, for good. Once the sum reaches `after`, each address
 * of the client is asked to be banned once a window (a counter claimed
 * atomically), so requests arriving together store one ban and announce
 * it once, and each address a rotating scanner moves to is banned at its
 * first request. That is one counter write per request that asks, two
 * past the count. Without a counter store, the first request bans. As
 * with TemporaryBans, the lookup and the save are two statements: two
 * requests of a ban at once that does not wait both save, the later one
 * restarting the ban.
 */
export class RequestedBans {
  /**
   * The ranges whose addresses are never banned: where proxies, load
   * balancers and the host itself sit, not visitors from the internet.
   */
  static readonly INTERNAL: readonly string[] = Object.freeze([
    '0.0.0.0/8',
    '10.0.0.0/8',
    '100.64.0.0/10',
    '127.0.0.0/8',
    '169.254.0.0/16',
    '172.16.0.0/12',
    '192.168.0.0/16',
    '::/128',
    '::1/128',
    'fc00::/7',
    'fe80::/10',
  ]);

  private readonly internal: readonly IpRange[];
  private readonly counters: CounterStore | null;
  private readonly ipv6Prefix: number;

  constructor(
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
    options: RequestedBansOptions = {},
  ) {
    this.internal = RequestedBans.INTERNAL.map((range) => IpRange.parse(range));
    this.counters = options.counters ?? null;
    this.ipv6Prefix = options.ipv6Prefix ?? 64;
    Object.freeze(this);
  }

  /**
   * Store the ban the verdict asks for, and resolve to it, or to null
   * when it asks for none, the address is internal or it keeps the rule
   * it has.
   */
  async ban(visitor: Visitor, verdict: Verdict): Promise<Rule | null> {
    const request = verdict.ban;

    if (request === null || verdict.reason === null || !this.asks(visitor, verdict)) {
      return null;
    }

    if (!(await this.due(visitor, verdict.reason, request))) {
      return null;
    }

    const now = this.clock.now();
    const seconds = request.seconds;
    const expiresAt = seconds === null ? null : Timestamp.at(Timestamp.of(now) + seconds);
    const existing = await this.rules.find(visitor.ip);

    if (existing !== null && RequestedBans.keeps(existing, expiresAt)) {
      return null;
    }

    const ban = Rule.deny(visitor.ip, verdict.reason, now, expiresAt);
    await this.rules.save(ban);

    return ban;
  }

  /**
   * Whether the verdict asks for a ban this class would store, the
   * address's current rule aside: a deny with a BanRequest, not a stored
   * rule's own verdict, not the reason of a manual ban (which only an
   * administrator gives, and which the edge firewalls get first), and
   * not for an internal address. The panel's dry run asks it too.
   */
  asks(visitor: Visitor, verdict: Verdict): boolean {
    return (
      verdict.ban !== null &&
      verdict.action === Action.Deny &&
      verdict.reason !== null &&
      verdict.reason !== Reason.ManualBan &&
      !Object.hasOwn(verdict.context, RuleListRule.STORED_RULE) &&
      !this.isInternal(visitor.ip)
    );
  }

  /** Whether `ip` is in an INTERNAL range. */
  isInternal(ip: string): boolean {
    return this.internal.some((range) => range.contains(ip));
  }

  /**
   * The verdict for a visitor just banned: `retry_after` is how long
   * the ban lasts, and is left out for a ban for good.
   */
  announce(verdict: Verdict, ban: Rule): Verdict {
    const seconds = ban.secondsLeft(this.clock.now());

    return seconds === null ? verdict : verdict.withContext({ retry_after: seconds });
  }

  /**
   * Whether this request is the one the ban waits for: always for a ban
   * that waits for none; else the first of its address once the client
   * made `after` requests within this window and the one before (see the
   * class).
   */
  private async due(visitor: Visitor, reason: Reason, request: BanRequest): Promise<boolean> {
    const counters = this.counters;
    const within = request.within;

    if (request.after < 2 || within === null || counters === null) {
      return true;
    }

    const window = Math.floor(Timestamp.of(this.clock.now()) / within);
    const client = IpAddress.clientKey(visitor.ip, this.ipv6Prefix);
    const key = (index: number, who: string): string =>
      `shieldon:ban_after:${reason}:${String(within)}:${String(index)}:${who}`;
    // Kept for two windows: the next one adds it up too.
    const count =
      (await counters.increment(key(window, client), 2 * within)) + (await counters.get(key(window - 1, client)));

    return count >= request.after && (await counters.increment(key(window, `asked:${visitor.ip}`), within)) === 1;
  }

  /** Whether `existing` stays instead of a ban until `expiresAt` (null: for good). */
  private static keeps(existing: Rule, expiresAt: Date | null): boolean {
    switch (existing.type) {
      case RuleType.Allow:
        return true;
      case RuleType.TemporaryDeny:
        return false;
      case RuleType.Deny:
        // A manual ban stays whatever its length: it keeps its reason, and its place at the edge.
        return (
          existing.reason === Reason.ManualBan ||
          existing.expiresAt === null ||
          (expiresAt !== null && existing.expiresAt.getTime() >= expiresAt.getTime())
        );
    }
  }
}

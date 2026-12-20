import { createHash } from 'node:crypto';
import type { Clock } from '../../contracts/clock.js';
import type { CounterStore } from '../../contracts/counter-store.js';
import type { HostnameResolver } from '../../contracts/hostname-resolver.js';
import { ForwardConfirmation } from '../../dns/forward-confirmation.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { IpAddress } from '../../net/ip-address.js';
import { assertInt } from '../../support/php.js';
import { Window } from '../filters/window.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import { TrustedBot } from './trusted-bot.js';

/** The settings of a TrustedBotRule (PHP named arguments). */
export interface TrustedBotRuleOptions {
  /** TrustedBot instances; left out or null for TrustedBot.defaults(). */
  bots?: Iterable<TrustedBot> | null;
  denyImpostors?: boolean;
  lookupsPerClient?: number;
  /** Null for no global limit. */
  lookupsTotal?: number | null;
  ipv6Prefix?: number;
  rememberVerified?: number;
  rememberImpostors?: number;
}

/**
 * Lets verified search engine and social network crawlers through.
 *
 * A visitor whose User-Agent claims to be a trusted bot is verified with
 * forward-confirmed reverse DNS: the IP's PTR hostname must be under one of
 * the bot's domains, and that hostname must resolve back to the IP.
 *
 * - Verified: allowed, skipping every later stage (detail: the bot name).
 * - Claimed but not verified: denied as an impostor, unless `denyImpostors`
 *   is off, in which case the visitor continues down the pipeline.
 * - Not claiming a bot: no DNS lookup, next stage.
 *
 * DNS lookups wait for as long as the resolver waits, and anyone can send
 * a Googlebot User-Agent from an address whose reverse zone they control
 * and leave unanswered. So lookups are rationed:
 *
 * - Each outcome is remembered per address in the CounterStore, verified
 *   ones for `rememberVerified` seconds and impostors for
 *   `rememberImpostors` (shorter, so a transient DNS failure does not lock
 *   a real crawler out for long). A remembered address costs no lookup
 *   and no budget.
 * - Fresh verifications are limited per client (an IPv4 address or an IPv6
 *   network of `ipv6Prefix` bits) to `lookupsPerClient` a minute, and
 *   across all clients to `lookupsTotal` a minute (null for no global limit).
 * - A claim over budget is not verified and not denied: the visitor
 *   continues down the pipeline like any other, so the later filters still
 *   apply and a real crawler arriving in a burst is not shut out.
 *
 * The budgets only hold if the CounterStore is shared by every request that
 * can reach this rule (every process of the site).
 */
export class TrustedBotRule implements Stage {
  private readonly bots: readonly TrustedBot[];
  private readonly minute: Window;
  private readonly denyImpostors: boolean;
  private readonly lookupsPerClient: number;
  private readonly lookupsTotal: number | null;
  private readonly ipv6Prefix: number;
  private readonly rememberVerified: number;
  private readonly rememberImpostors: number;

  /**
   * @throws {InvalidArgumentError} when a list entry is not a TrustedBot or a number is out of range.
   */
  constructor(
    private readonly resolver: HostnameResolver,
    private readonly counters: CounterStore,
    clock: Clock,
    options: TrustedBotRuleOptions = {},
  ) {
    const {
      denyImpostors = true,
      lookupsPerClient = 10,
      lookupsTotal = 100,
      ipv6Prefix = 64,
      rememberVerified = 3600,
      rememberImpostors = 300,
    } = options;

    IpAddress.assertIpv6Prefix(ipv6Prefix);
    assertInt(lookupsPerClient, 'lookupsPerClient');
    assertInt(rememberVerified, 'rememberVerified');
    assertInt(rememberImpostors, 'rememberImpostors');

    if (lookupsTotal !== null) {
      assertInt(lookupsTotal, 'lookupsTotal');
    }

    if (lookupsPerClient < 1 || (lookupsTotal !== null && lookupsTotal < 1)) {
      throw new InvalidArgumentError('Trusted bot lookup limits must be at least 1.');
    }

    if (rememberVerified < 1 || rememberImpostors < 1) {
      throw new InvalidArgumentError('Trusted bot verifications must be remembered for at least one second.');
    }

    const list: TrustedBot[] = [];

    for (const bot of options.bots ?? TrustedBot.defaults()) {
      if (!(bot instanceof TrustedBot)) {
        throw new InvalidArgumentError('Trusted bots must be TrustedBot instances.');
      }

      list.push(bot);
    }

    this.bots = Object.freeze(list);
    this.minute = new Window(counters, clock, 60);
    this.denyImpostors = denyImpostors;
    this.lookupsPerClient = lookupsPerClient;
    this.lookupsTotal = lookupsTotal;
    this.ipv6Prefix = ipv6Prefix;
    this.rememberVerified = rememberVerified;
    this.rememberImpostors = rememberImpostors;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'trusted_bots',
      name: 'Trusted crawlers',
      description:
        "Lets search engine and social network crawlers through once reverse and forward DNS confirm them, and they skip every later stage; a client that only borrows a crawler's user agent is denied. Only clients claiming to be a crawler cost a DNS lookup, rationed per client and in all, and each outcome is remembered in the counter store.",
      kind: StageKind.Rule,
      verdicts: [Action.Allow, Action.Deny],
      cost: StageCost.Dns,
      settings: ['rules.trusted_bots.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    const claimed = this.bots.filter((bot) => bot.isClaimedBy(visitor.userAgent));

    if (claimed.length === 0) {
      return null;
    }

    const ip = visitor.ip;

    for (const bot of claimed) {
      if ((await this.counters.get(TrustedBotRule.verifiedKey(bot, ip))) > 0) {
        return Verdict.allow(Reason.TrustedBot, bot.name);
      }
    }

    if ((await this.counters.get(TrustedBotRule.impostorKey(claimed, ip))) > 0) {
      return this.impostor(claimed, 'not verified recently');
    }

    if (!(await this.withinBudget(ip))) {
      return null;
    }

    const hostname = await this.resolver.hostname(ip);

    if (hostname !== null) {
      for (const bot of claimed) {
        if (bot.owns(hostname) && (await ForwardConfirmation.pointsBack(this.resolver, hostname, ip))) {
          await this.counters.increment(TrustedBotRule.verifiedKey(bot, ip), this.rememberVerified);

          return Verdict.allow(Reason.TrustedBot, bot.name);
        }
      }
    }

    await this.counters.increment(TrustedBotRule.impostorKey(claimed, ip), this.rememberImpostors);

    return this.impostor(claimed, `rDNS ${hostname ?? 'none'}`);
  }

  /**
   * Whether `ip` was verified as one of the bots recently (within
   * `rememberVerified` seconds). No DNS lookup: only what inspect()
   * remembered, so an edge firewall (EdgeSafety) never blocks a crawler
   * the site let through.
   */
  async isVerified(ip: string): Promise<boolean> {
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      return false;
    }

    for (const bot of this.bots) {
      if ((await this.counters.get(TrustedBotRule.verifiedKey(bot, canonical))) > 0) {
        return true;
      }
    }

    return false;
  }

  /** Count one fresh verification and say whether it may go ahead. */
  private async withinBudget(ip: string): Promise<boolean> {
    const [perClient] = await this.minute.hit('bot-lookups', IpAddress.clientKey(ip, this.ipv6Prefix));

    if (perClient > this.lookupsPerClient) {
      return false;
    }

    if (this.lookupsTotal === null) {
      return true;
    }

    const [total] = await this.minute.hit('bot-lookups', 'all');

    return total <= this.lookupsTotal;
  }

  private impostor(claimed: readonly TrustedBot[], why: string): Verdict | null {
    if (!this.denyImpostors) {
      return null;
    }

    const names = claimed.map((bot) => bot.name).join(', ');

    return Verdict.deny(Reason.FakeTrustedBot, { detail: `claims ${names}, ${why}` });
  }

  /**
   * Bot names come from the config and may contain any character, so they
   * are hashed together with the domains: editing a bot's domains starts
   * its verifications afresh.
   */
  private static verifiedKey(bot: TrustedBot, ip: string): string {
    return `shieldon:bot:ok:${TrustedBotRule.fingerprint([bot])}:${ip}`;
  }

  /**
   * Keyed by the claimed bots as well as the address, so an address that
   * failed as Googlebot may still verify as Bingbot. A client can dodge
   * this cache by changing the bots it claims, but each fresh claim still
   * spends its lookup budget.
   */
  private static impostorKey(claimed: readonly TrustedBot[], ip: string): string {
    return `shieldon:bot:fake:${TrustedBotRule.fingerprint(claimed)}:${ip}`;
  }

  private static fingerprint(bots: readonly TrustedBot[]): string {
    const parts = bots.map((bot) => `${bot.name}\0${bot.domains.join('\0')}`);

    return createHash('sha1').update(parts.join('\x01'), 'utf8').digest('hex').slice(0, 16);
  }
}

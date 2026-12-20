import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { Reason } from '../enums/reason.js';
import { InvalidArgumentError } from '../errors.js';
import { IpBanned } from '../events/ip-banned.js';
import { MAX_BAN_SECONDS } from '../inspection/ban-request.js';
import { Rule } from '../rules/rule.js';

/**
 * An administrator bans an IP address (2.x: the panel's "ban" button).
 *
 * The visitor is refused, not challenged: a CAPTCHA cannot lift a manual
 * ban. Without `seconds` the ban is permanent. The ban replaces any rule
 * the address had, an allow included.
 */
export class BanIp {
  /** A hundred years: longer is a permanent ban, so leave `seconds` out. */
  static readonly MAX_SECONDS = MAX_BAN_SECONDS;

  constructor(
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @param seconds How long the ban lasts; null for good.
   * @throws {InvalidArgumentError} (rejects) when the IP is not valid or `seconds` is not between one and MAX_SECONDS.
   */
  async run(ip: string, seconds: number | null = null): Promise<Rule> {
    if (seconds !== null && !(Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= BanIp.MAX_SECONDS)) {
      throw new InvalidArgumentError(
        `A ban must last between 1 and ${String(BanIp.MAX_SECONDS)} seconds (leave the duration out for a permanent ban), ${String(seconds)} given.`,
      );
    }

    const now = this.clock.now();
    const rule = Rule.deny(ip, Reason.ManualBan, now, expiry(now, seconds));

    await this.rules.save(rule);
    await this.events?.dispatch(new IpBanned(rule, true));

    return rule;
  }
}

/** `now` plus `seconds`, or null for none. */
export function expiry(now: Date, seconds: number | null): Date | null {
  return seconds === null ? null : Timestamp.at(Timestamp.of(now) + seconds);
}

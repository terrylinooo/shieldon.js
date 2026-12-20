import type { Clock } from '../contracts/clock.js';
import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { InvalidArgumentError } from '../errors.js';
import { IpAllowed } from '../events/ip-allowed.js';
import { Rule } from '../rules/rule.js';
import { BanIp, expiry } from './ban-ip.js';

/**
 * An administrator allows an IP address (2.x: the panel's "allow" button).
 *
 * The visitor skips every stage after RuleListRule, the filters included.
 * Without `seconds` the allow is permanent. It replaces any rule the
 * address had, a ban included.
 */
export class AllowIp {
  /** A hundred years: longer is a permanent allow, so leave `seconds` out. */
  static readonly MAX_SECONDS = BanIp.MAX_SECONDS;

  constructor(
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @param seconds How long the allow lasts; null for good.
   * @throws {InvalidArgumentError} (rejects) when the IP is not valid or `seconds` is not between one and MAX_SECONDS.
   */
  async run(ip: string, seconds: number | null = null): Promise<Rule> {
    if (seconds !== null && !(Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= AllowIp.MAX_SECONDS)) {
      throw new InvalidArgumentError(
        `An allow must last between 1 and ${String(AllowIp.MAX_SECONDS)} seconds (leave the duration out for a permanent allow), ${String(seconds)} given.`,
      );
    }

    const now = this.clock.now();
    const rule = Rule.allow(ip, now, expiry(now, seconds));

    await this.rules.save(rule);
    await this.events?.dispatch(new IpAllowed(rule));

    return rule;
  }
}

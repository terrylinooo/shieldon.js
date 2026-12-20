import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { RuleType } from '../enums/rule-type.js';
import { InvalidArgumentError } from '../errors.js';
import { IpUnbanned } from '../events/ip-unbanned.js';
import { IpAddress } from '../net/ip-address.js';
import type { Rule } from '../rules/rule.js';

/**
 * An administrator lifts the ban of an IP address, permanent or temporary,
 * manual or automatic.
 *
 * An allow rule is not a ban and is left alone. The filters may still
 * challenge the address for what they counted; ResetCounters starts those
 * counts over.
 */
export class UnbanIp {
  constructor(
    private readonly rules: RuleRepository,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @returns The ban that was lifted, or null when the address had none.
   * @throws {InvalidArgumentError} (rejects) when the IP is not valid.
   */
  async run(ip: string): Promise<Rule | null> {
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      throw new InvalidArgumentError(`"${ip}" is not a valid IP address.`);
    }

    const rule = await this.rules.find(canonical);

    if (
      rule === null ||
      rule.type === RuleType.Allow ||
      !(await this.rules.delete(canonical, RuleType.Deny, RuleType.TemporaryDeny))
    ) {
      return null;
    }

    await this.events?.dispatch(new IpUnbanned(rule));

    return rule;
  }
}

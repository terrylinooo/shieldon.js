import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { RuleType } from '../enums/rule-type.js';
import { InvalidArgumentError } from '../errors.js';
import { AllowRevoked } from '../events/allow-revoked.js';
import { IpAddress } from '../net/ip-address.js';
import type { Rule } from '../rules/rule.js';

/**
 * An administrator takes back the allow of an IP address, so the address
 * goes through every stage again. The counterpart of UnbanIp: a ban is not
 * an allow and is left alone.
 */
export class RevokeAllow {
  constructor(
    private readonly rules: RuleRepository,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @returns The allow that was deleted, or null when the address had none.
   * @throws {InvalidArgumentError} (rejects) when the IP is not valid.
   */
  async run(ip: string): Promise<Rule | null> {
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      throw new InvalidArgumentError(`"${ip}" is not a valid IP address.`);
    }

    const rule = await this.rules.find(canonical);

    if (rule?.type !== RuleType.Allow || !(await this.rules.delete(canonical, RuleType.Allow))) {
      return null;
    }

    await this.events?.dispatch(new AllowRevoked(rule));

    return rule;
  }
}

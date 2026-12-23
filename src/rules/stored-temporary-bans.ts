import type { Clock } from '../contracts/clock.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import type { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import type { Rule } from './rule.js';
import { TemporaryBans } from './temporary-bans.js';

/**
 * TemporaryBans whose length is read when a challenge comes: the stored
 * setting `bans.temporary_seconds` in force (PHP's Firewall reads it
 * from the settings on each request), so a length changed on the panel's
 * Settings page applies from the next challenge, and null there turns
 * temporary bans off. Shieldon.firewall() uses it unless `banSeconds` is
 * given.
 */
export class StoredTemporaryBans {
  /**
   * @param seconds Resolves to the ban's length in force, or null for no temporary bans.
   */
  constructor(
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
    private readonly seconds: () => Promise<number | null>,
  ) {
    Object.freeze(this);
  }

  /** TemporaryBans.ban() with the length in force; null, storing nothing, while temporary bans are off. */
  async ban(visitor: Visitor, verdict: Verdict): Promise<Rule | null> {
    const seconds = await this.seconds();

    return seconds === null ? null : new TemporaryBans(this.rules, this.clock, seconds).ban(visitor, verdict);
  }

  /** TemporaryBans.announce(): the ban stored tells its own length. */
  announce(verdict: Verdict, ban: Rule): Verdict {
    return new TemporaryBans(this.rules, this.clock).announce(verdict, ban);
  }
}

import type { Clock } from '../contracts/clock.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { Action } from '../enums/action.js';
import { InvalidArgumentError } from '../errors.js';
import { RuleListRule } from '../inspection/rules/rule-list-rule.js';
import type { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import { assertInt } from '../support/php.js';
import { Rule } from './rule.js';

/**
 * Turns a challenge into a temporary ban (2.x "temporarily banned"), so a
 * challenged visitor stays challenged on every later request until the ban
 * ends or they pass the CAPTCHA, even after the filter window that tripped
 * has closed.
 *
 * The Firewall calls ban() for every challenge verdict; RuleListRule then
 * challenges the visitor from the stored rule. A visitor who already has a
 * rule of any kind keeps it.
 *
 * The lookup and the save are two statements: two requests from a new
 * visitor at once may both save, the later one restarting the ban.
 */
export class TemporaryBans {
  /**
   * @throws {InvalidArgumentError} when `seconds` is below one.
   */
  constructor(
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
    private readonly seconds = 3600,
  ) {
    assertInt(seconds, 'seconds');

    if (seconds < 1) {
      throw new InvalidArgumentError(`A temporary ban must last at least one second, ${String(seconds)} given.`);
    }

    Object.freeze(this);
  }

  /**
   * Ban the visitor when the verdict challenges them, and resolve to the
   * new ban, or null when none was stored. A challenge from a stored rule
   * (RuleListRule) costs nothing; any other costs one lookup, and one
   * write for a visitor not banned yet.
   */
  async ban(visitor: Visitor, verdict: Verdict): Promise<Rule | null> {
    if (verdict.action !== Action.Challenge || verdict.reason === null) {
      return null;
    }

    if (Object.hasOwn(verdict.context, RuleListRule.STORED_RULE) || (await this.rules.find(visitor.ip)) !== null) {
      return null;
    }

    const now = this.clock.now();
    const ban = Rule.temporaryDeny(visitor.ip, verdict.reason, now, new Date(now.getTime() + this.seconds * 1000));
    await this.rules.save(ban);

    return ban;
  }

  /**
   * The verdict for a visitor just banned. The ban outlasts the filter
   * window that tripped, so `retry_after` becomes the ban's length (or
   * stays the window's, when that is longer): the visitor and a client
   * honouring Retry-After learn when the challenge really ends.
   */
  announce(verdict: Verdict, ban: Rule): Verdict {
    const window = verdict.context['retry_after'];

    return verdict.withContext({
      retry_after: Math.max(
        typeof window === 'number' && Number.isInteger(window) ? window : 0,
        ban.secondsLeft(this.clock.now()) ?? this.seconds,
      ),
    });
  }
}

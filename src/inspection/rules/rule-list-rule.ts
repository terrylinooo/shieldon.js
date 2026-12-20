import type { Clock } from '../../contracts/clock.js';
import type { RuleRepository } from '../../contracts/rule-repository.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { RuleType } from '../../enums/rule-type.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import type { Escalation } from '../../rules/escalation.js';
import type { Rule } from '../../rules/rule.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict, type VerdictContext } from '../verdict.js';
import type { Visitor } from '../visitor.js';

/**
 * Applies the rules stored in a RuleRepository (2.x rule table): manual
 * allows and bans, and the temporary bans of challenged visitors.
 *
 * An allowed IP skips every later stage. A banned IP is denied. A
 * temporarily banned IP is challenged; with an Escalation, each request it
 * sends while banned counts as an attempt, and enough attempts in quick
 * succession turn the ban permanent (2.x "failed attempts in a row").
 * Without one, the default as in 2.x, a temporary ban never escalates.
 *
 * Cost: one primary key lookup per request, plus one write per request
 * from a temporarily banned visitor when escalation is on. Context:
 * `retry_after` (seconds) for bans that expire, and STORED_RULE on every
 * deny and challenge, so TemporaryBans knows the visitor already has a
 * rule without looking it up again.
 */
export class RuleListRule implements Stage {
  /**
   * The context key holding the RuleType value of the stored rule that
   * gave the verdict. Internal: not meant to be shown to visitors.
   *
   * Only this stage sets it. TemporaryBans skips any verdict carrying it,
   * on the promise that the visitor already has a rule, so a stage that
   * sets it without one would let its visitors go unbanned.
   */
  static readonly STORED_RULE = 'stored_rule';

  /**
   * The context key holding the attempt count on the verdict of a request
   * that turned a temporary ban permanent, so the Firewall can announce
   * the escalation. Internal, like STORED_RULE.
   */
  static readonly ESCALATED = 'escalated_after';

  constructor(
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
    private readonly escalation: Escalation | null = null,
  ) {
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'rule_list',
      name: 'Stored rules',
      description:
        'Applies the allows and bans stored in the database: those made on the Rules page or with the API, and the temporary bans of challenged visitors. An allowed address skips every later stage, a banned one is denied, and a temporarily banned one is challenged until the ban ends or it passes the CAPTCHA. One database lookup per request.',
      kind: StageKind.Rule,
      verdicts: [Action.Allow, Action.Deny, Action.Challenge],
      cost: StageCost.Database,
      settings: ['bans.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    const rule = await this.rules.find(visitor.ip);

    switch (rule?.type) {
      case undefined:
        return null;
      case RuleType.Allow:
        return Verdict.allow(Reason.IpAllowed, 'rule list');
      case RuleType.Deny:
        return Verdict.deny(rule.reason, { detail: 'rule list', context: this.context(rule) });
      case RuleType.TemporaryDeny:
        return this.temporaryDeny(rule);
    }
  }

  private async temporaryDeny(rule: Rule): Promise<Verdict> {
    if (this.escalation !== null) {
      const attempts = await this.rules.recordAttempt(rule.ip, this.escalation.within, this.escalation.resetAfter);

      // escalate() only turns a temporary ban that is still stored
      // into a permanent one: a rule lifted or replaced since find()
      // stays as it is, and this request is only challenged.
      if (attempts >= this.escalation.attempts && (await this.rules.escalate(rule.ip))) {
        return Verdict.deny(rule.reason, {
          detail: `rule list, escalated after ${String(attempts)} attempts`,
          context: { [RuleListRule.STORED_RULE]: RuleType.Deny, [RuleListRule.ESCALATED]: attempts },
        });
      }
    }

    return Verdict.challenge(rule.reason, { detail: 'rule list', context: this.context(rule) });
  }

  private context(rule: Rule): VerdictContext {
    const seconds = rule.secondsLeft(this.clock.now());

    return {
      ...(seconds === null ? {} : { retry_after: seconds }),
      [RuleListRule.STORED_RULE]: rule.type,
    };
  }
}

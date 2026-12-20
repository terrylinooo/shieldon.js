import type { CaptchaInput, CaptchaInterface } from '../captcha/captcha-interface.js';
import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { ChallengeOutcome } from '../enums/challenge-outcome.js';
import { RuleType } from '../enums/rule-type.js';
import { CaptchaPassed } from '../events/captcha-passed.js';
import type { InspectionPipeline } from '../inspection/inspection-pipeline.js';
import type { Visitor } from '../inspection/visitor.js';

/**
 * A challenged visitor answers the CAPTCHA (2.x: captchaResponse() and
 * unban()).
 *
 * When the CAPTCHA is solved, the visitor's temporary ban is lifted and
 * every Resettable stage forgets what it counted for them, so the next
 * request goes through instead of tripping the same filter window again.
 * A permanent ban is never lifted: such a visitor gets Denied without the
 * CAPTCHA being checked, which also spares the provider a request.
 *
 * Cost: one rule lookup, the CAPTCHA check, and on success one
 * conditional delete and one counter delete per reset window.
 */
export class ResolveChallenge {
  constructor(
    private readonly rules: RuleRepository,
    private readonly pipeline: InspectionPipeline,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @param input The parsed request body of the challenge form.
   */
  async run(visitor: Visitor, captcha: CaptchaInterface, input: CaptchaInput): Promise<ChallengeOutcome> {
    if ((await this.rules.find(visitor.ip))?.type === RuleType.Deny) {
      return ChallengeOutcome.Denied;
    }

    if (!(await captcha.verify(visitor, input))) {
      return ChallengeOutcome.Failed;
    }

    // lift() only deletes a temporary ban that is still stored: a ban
    // escalated since find() stays, and the next request is denied.
    const lifted = await this.rules.lift(visitor.ip);

    await this.pipeline.reset(visitor);
    await this.events?.dispatch(new CaptchaPassed(visitor, lifted));

    return ChallengeOutcome.Passed;
  }
}

import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { trim } from '../../support/php.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import { Fragments } from './fragments.js';

/** The list of a UserAgentRule (PHP named arguments). */
export interface UserAgentRuleOptions {
  deny?: Iterable<string>;
  /** Deny a missing or blank User-Agent too (2.x strict mode). */
  denyEmpty?: boolean;
}

/**
 * Denies user agents that contain a listed fragment (case-insensitive).
 *
 * Fragments are plain text, not regular expressions, so a list entry can
 * never break or slow down matching. With `denyEmpty`, a missing or blank
 * User-Agent is denied too (2.x strict mode).
 */
export class UserAgentRule implements Stage {
  private readonly deny: readonly string[];
  private readonly denyEmpty: boolean;

  /**
   * @throws {InvalidArgumentError} when a fragment is blank.
   */
  constructor(options: UserAgentRuleOptions = {}) {
    this.deny = Object.freeze(Fragments.from(options.deny ?? [], 'user agent'));
    this.denyEmpty = options.denyEmpty ?? false;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'user_agent',
      name: 'User agents',
      description:
        'Denies requests whose User-Agent contains a listed fragment (case-insensitive), and an empty one when that is on. Checked in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
      settings: ['rules.user_agent.'],
    });
  }

  inspect(visitor: Visitor): Verdict | null {
    const userAgent = trim(visitor.userAgent);

    if (userAgent === '') {
      return this.denyEmpty ? Verdict.deny(Reason.UserAgentDenied, { detail: 'empty user agent' }) : null;
    }

    const match = Fragments.find(userAgent, this.deny);

    return match === null ? null : Verdict.deny(Reason.UserAgentDenied, { detail: match });
  }
}

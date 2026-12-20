import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { IpSet } from '../../net/ip-set.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';

/** The lists of an IpRule (PHP named arguments). */
export interface IpRuleOptions {
  allow?: Iterable<string>;
  deny?: Iterable<string>;
  /** Deny every visitor not on the allow list (2.x strict mode). */
  denyAll?: boolean;
}

/**
 * Allow and deny lists of IP addresses and CIDR ranges, IPv4 and IPv6.
 *
 * The allow list wins: an allowed visitor skips every later stage. With
 * `denyAll`, every visitor not on the allow list is denied (2.x strict
 * mode).
 */
export class IpRule implements Stage {
  private readonly allow: IpSet;
  private readonly deny: IpSet;
  private readonly denyAll: boolean;

  /**
   * @throws {InvalidArgumentError} when an entry is not a valid address or range.
   */
  constructor(options: IpRuleOptions = {}) {
    this.allow = IpSet.from(options.allow ?? []);
    this.deny = IpSet.from(options.deny ?? []);
    this.denyAll = options.denyAll ?? false;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'ip',
      name: 'IP addresses',
      description:
        'Allows the addresses and ranges on its allow list, which then skip every later stage, and denies those on its deny list, or every address not allowed when that is on. Checked in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Allow, Action.Deny],
      cost: StageCost.Memory,
      settings: ['rules.ip.'],
    });
  }

  inspect(visitor: Visitor): Verdict | null {
    const allowed = this.allow.match(visitor.ip);

    if (allowed !== null) {
      return Verdict.allow(Reason.IpAllowed, allowed);
    }

    const denied = this.deny.match(visitor.ip);

    if (denied !== null) {
      return Verdict.deny(Reason.IpDenied, { detail: denied });
    }

    return this.denyAll ? Verdict.deny(Reason.IpDenied, { detail: 'not on the allow list' }) : null;
  }
}

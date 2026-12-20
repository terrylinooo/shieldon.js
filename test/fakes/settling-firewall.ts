import type { EventDispatcherInterface } from '../../src/contracts/event-dispatcher.js';
import type { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import type { Verdict } from '../../src/inspection/verdict.js';
import type { Visitor } from '../../src/inspection/visitor.js';
import type { RequestedBans } from '../../src/rules/requested-bans.js';
import type { Rule } from '../../src/rules/rule.js';
import type { TemporaryBans } from '../../src/rules/temporary-bans.js';

/** The events the stand-in dispatches, named as the PHP event classes (stage 4 ports them). */
export type SettledEvent =
  | { readonly event: 'IpBanned'; readonly ban: Rule; readonly manual: boolean }
  | { readonly event: 'BanEscalated'; readonly visitor: Visitor; readonly attempts: number }
  | { readonly event: 'VisitorBlocked'; readonly visitor: Visitor; readonly verdict: Verdict };

export interface SettlingFirewallOptions {
  events?: EventDispatcherInterface | null;
  temporaryBans?: TemporaryBans | null;
  requestedBans?: RequestedBans | null;
}

/**
 * What `Firewall::inspect()` does with a verdict (its private settle()),
 * for the stage 2 tests that run "through the firewall": the Firewall
 * itself is ported in stage 4, and these tests then run on it.
 */
export class SettlingFirewall {
  private readonly events: EventDispatcherInterface | null;
  private readonly temporaryBans: TemporaryBans | null;
  private readonly requestedBans: RequestedBans | null;

  constructor(
    private readonly pipeline: InspectionPipeline,
    options: SettlingFirewallOptions = {},
  ) {
    this.events = options.events ?? null;
    this.temporaryBans = options.temporaryBans ?? null;
    this.requestedBans = options.requestedBans ?? null;
  }

  async inspect(visitor: Visitor): Promise<Verdict> {
    let verdict = await this.pipeline.inspect(visitor);

    if (verdict.isAllowed()) {
      return verdict;
    }

    const ban = (await this.temporaryBans?.ban(visitor, verdict)) ?? null;

    if (ban !== null && this.temporaryBans !== null) {
      verdict = this.temporaryBans.announce(verdict, ban);
      await this.events?.dispatch({ event: 'IpBanned', ban, manual: false });
    }

    const requested = (await this.requestedBans?.ban(visitor, verdict)) ?? null;

    if (requested !== null && this.requestedBans !== null) {
      verdict = this.requestedBans.announce(verdict, requested);
      await this.events?.dispatch({ event: 'IpBanned', ban: requested, manual: false });
    }

    if (this.events !== null) {
      const attempts = verdict.context[RuleListRule.ESCALATED];

      if (typeof attempts === 'number' && verdict.reason !== null) {
        await this.events.dispatch({ event: 'BanEscalated', visitor, attempts });
      }

      await this.events.dispatch({ event: 'VisitorBlocked', visitor, verdict });
    }

    return verdict;
  }
}

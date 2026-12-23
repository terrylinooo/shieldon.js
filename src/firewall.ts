import { SystemClock } from './clock/system-clock.js';
import type { Clock } from './contracts/clock.js';
import type { EventDispatcherInterface } from './contracts/event-dispatcher.js';
import { BanEscalated } from './events/ban-escalated.js';
import { IpBanned } from './events/ip-banned.js';
import { VisitorBlocked } from './events/visitor-blocked.js';
import { runStage } from './inspection/inspection-pipeline.js';
import type { PipelineRunner } from './inspection/pipeline-runner.js';
import { RuleListRule } from './inspection/rules/rule-list-rule.js';
import type { Stage } from './inspection/stage.js';
import { Verdict } from './inspection/verdict.js';
import type { Visitor } from './inspection/visitor.js';
import type { RequestedBans } from './rules/requested-bans.js';
import type { TemporaryBans } from './rules/temporary-bans.js';

/**
 * The release of this package, as in package.json (PHP
 * `Firewall::VERSION`, which follows CHANGELOG.md).
 */
export const VERSION = '1.0.0';

/** What a Firewall works with besides its pipeline (PHP named arguments). */
export interface FirewallOptions {
  /** Where the events go; none are dispatched without one. */
  events?: EventDispatcherInterface | null;
  /** Bans a challenged visitor for a while: TemporaryBans, or StoredTemporaryBans (the length the settings store). */
  temporaryBans?: Pick<TemporaryBans, 'ban' | 'announce'> | null;
  /** The clock of the events' times; the system clock by default. */
  clock?: Clock;
  /** Stores the bans a stage asks for (the honeypot). */
  requestedBans?: RequestedBans | null;
}

/**
 * The entry point every platform calls once per request.
 *
 * With TemporaryBans, a challenged visitor is also banned for a while, so
 * the stored rule (RuleListRule) keeps challenging them on later requests,
 * and the verdict returned says how long that ban lasts (`retry_after`).
 * With RequestedBans, a visitor denied by a stage that asks for a ban
 * (the honeypot) is banned as it asks, and `retry_after` says until when.
 *
 * Events, for a blocked visitor only: IpBanned when a temporary or a
 * requested ban is stored, BanEscalated when RuleListRule made a ban
 * permanent, then VisitorBlocked. Each is awaited before the next. A
 * visitor let through costs no event and no clock read.
 */
export class Firewall {
  /** The release of this package. */
  static readonly VERSION = VERSION;

  private readonly events: EventDispatcherInterface | null;
  private readonly temporaryBans: Pick<TemporaryBans, 'ban' | 'announce'> | null;
  private readonly clock: Clock;
  private readonly requestedBans: RequestedBans | null;

  constructor(
    private readonly pipeline: PipelineRunner,
    options: FirewallOptions = {},
  ) {
    this.events = options.events ?? null;
    this.temporaryBans = options.temporaryBans ?? null;
    this.clock = options.clock ?? new SystemClock();
    this.requestedBans = options.requestedBans ?? null;
    Object.freeze(this);
  }

  async inspect(visitor: Visitor): Promise<Verdict> {
    return this.settle(visitor, await this.pipeline.inspect(visitor));
  }

  /**
   * A second look by one stage at a visitor the pipeline already let
   * through, when something the stage could not know then has come to
   * light (the scanner probes: the route that was to serve the path
   * answered 404). Only `stage` runs, so no other stage counts the
   * request twice; a verdict it returns is stored, announced and
   * dispatched as inspect() does. `previous` is the verdict inspect()
   * gave the visitor: unless it is undecided (every stage passed), a
   * stage decided, an allow too (an allow list, a trusted crawler, a
   * stage of the app letting its monitoring in), and it is returned as
   * it is, `stage` never run.
   */
  async inspectWith(stage: Stage, visitor: Visitor, previous: Verdict): Promise<Verdict> {
    if (!previous.undecided) {
      return previous;
    }

    return this.settle(visitor, (await runStage(stage, visitor)) ?? Verdict.undecided());
  }

  private async settle(visitor: Visitor, given: Verdict): Promise<Verdict> {
    let verdict = given;

    if (verdict.isAllowed()) {
      return verdict;
    }

    if (this.temporaryBans !== null) {
      const ban = await this.temporaryBans.ban(visitor, verdict);

      if (ban !== null) {
        verdict = this.temporaryBans.announce(verdict, ban);
        await this.events?.dispatch(new IpBanned(ban, false));
      }
    }

    if (this.requestedBans !== null) {
      const requested = await this.requestedBans.ban(visitor, verdict);

      if (requested !== null) {
        verdict = this.requestedBans.announce(verdict, requested);
        await this.events?.dispatch(new IpBanned(requested, false));
      }
    }

    if (this.events !== null) {
      const now = this.clock.now();
      const attempts = verdict.context[RuleListRule.ESCALATED];

      if (typeof attempts === 'number' && Number.isInteger(attempts) && verdict.reason !== null) {
        await this.events.dispatch(new BanEscalated(visitor, verdict.reason, attempts, now));
      }

      await this.events.dispatch(new VisitorBlocked(visitor, verdict, now));
    }

    return verdict;
  }
}

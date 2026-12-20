import { Action } from '../enums/action.js';
import { OrderProblem } from '../enums/order-problem.js';
import { StageCost } from '../enums/stage-cost.js';
import { StageKind } from '../enums/stage-kind.js';
import { StageSource } from '../enums/stage-source.js';
import { BuiltinStages } from './builtin-stages.js';
import { OrderFinding } from './order-finding.js';
import type { PipelineEntry } from './pipeline-entry.js';
import type { PipelineLayout } from './pipeline-layout.js';

/**
 * Judges an order of the pipeline before it is stored, so the Rule
 * components page refuses an order that breaks a promise and warns of
 * one that is merely questionable. Only the stages switched on count. A
 * stage that does not describe itself is never judged: nothing is known
 * of it.
 *
 * Generic rules, from what each stage says it does (its
 * StageDescription: kind, verdicts, cost), whoever wrote it:
 *
 * - AllowAfterFilter (error) / CustomAllowAfterFilter (warning): a stage
 *   that can allow after a filter. An error for Shieldon's own stages, a
 *   warning for a component or an app stage, which may mean it.
 * - DenyAfterFilter (warning): a stage that denies or challenges, not a
 *   filter and not one that allows, after a filter.
 * - CostlyBeforeCheap (warning): a stage that looks up DNS and does not
 *   allow before a stage checked in memory that denies.
 * - NothingEnabled (warning): every stage switched off.
 *
 * Rules on Shieldon's stages by id (BuiltinStages), each about what an
 * administrator expects of them:
 *
 * - ManualRulesShadowed (error): rule_list after a stage that denies or
 *   challenges (not a filter), other than ip.
 * - BansSkipped (error) / CustomBansSkipped (warning): a stage that can
 *   allow, other than ip, before rule_list: who it lets in skips the
 *   manual and temporary bans. An error for Shieldon's own (the trusted
 *   crawlers), a warning for a component or an app stage.
 * - AllowListShadowed (error): ip after a stage that denies or
 *   challenges (not a filter), other than rule_list.
 * - BansOverAllowList (warning): rule_list before ip.
 * - CustomAllowBeforeIp (warning): a component or an app stage that can
 *   allow before ip: who it lets in skips the IP deny list.
 * - CrawlersBlocked (warning): a stage that denies or challenges (not a
 *   filter), other than ip, rule_list and a stage that asks for bans,
 *   before trusted_bots.
 * - BanBeforeAllow (warning): a stage that asks for bans
 *   (StageDescription.bans, such as honeypot and probes) before a stage
 *   that can allow, other than ip and rule_list (which find
 *   AllowListShadowed and ManualRulesShadowed): who that stage lets in is
 *   banned instead. It stands for CrawlersBlocked too.
 * - SessionLimitUnguarded (warning): session_limit without frequency
 *   before it.
 * - StoredRulesOff (warning): rule_list switched off while temporary
 *   bans are on.
 *
 * The warnings that loosen the firewall (CustomBansSkipped,
 * CustomAllowBeforeIp, StoredRulesOff, NothingEnabled) are let through
 * only with a recent password confirmation
 * (orderProblemNeedsConfirmation()).
 */
export class OrderJudge {
  /**
   * @param temporaryBans Whether challenged visitors are banned for a while (bans.temporary_seconds is set).
   * @returns Errors first, then warnings, each in pipeline order.
   */
  judge(layout: PipelineLayout, temporaryBans = false): OrderFinding[] {
    const enabled = layout.enabled();
    const position = new Map(enabled.map((entry, index) => [entry.id(), index] as const));
    const before = (index: number, id: string): boolean => index < (position.get(id) ?? -1);
    const findings = enabled.length === 0 ? [new OrderFinding(OrderProblem.NothingEnabled)] : [];
    let filter: string | null = null;
    let frequency = false;

    enabled.forEach((entry, index) => {
      const stage = entry.stage;
      const id = entry.id();
      const custom = entry.source !== StageSource.Builtin;
      const allows = stage.can(Action.Allow);
      const blocker = stage.kind !== StageKind.Filter && stage.blocks();

      if (filter !== null && allows) {
        findings.push(
          new OrderFinding(custom ? OrderProblem.CustomAllowAfterFilter : OrderProblem.AllowAfterFilter, id, filter),
        );
      } else if (filter !== null && blocker) {
        findings.push(new OrderFinding(OrderProblem.DenyAfterFilter, id, filter));
      }

      if (allows && id !== BuiltinStages.IP && before(index, BuiltinStages.RULE_LIST)) {
        findings.push(
          new OrderFinding(
            custom ? OrderProblem.CustomBansSkipped : OrderProblem.BansSkipped,
            id,
            BuiltinStages.RULE_LIST,
          ),
        );
      }

      if (allows && custom && before(index, BuiltinStages.IP)) {
        findings.push(new OrderFinding(OrderProblem.CustomAllowBeforeIp, id, BuiltinStages.IP));
      }

      if (
        blocker &&
        !allows &&
        !stage.bans &&
        id !== BuiltinStages.IP &&
        id !== BuiltinStages.RULE_LIST &&
        before(index, BuiltinStages.TRUSTED_BOTS)
      ) {
        findings.push(new OrderFinding(OrderProblem.CrawlersBlocked, id, BuiltinStages.TRUSTED_BOTS));
      }

      const allowing = stage.bans ? this.allowAfter(enabled, index) : null;

      if (allowing !== null) {
        findings.push(new OrderFinding(OrderProblem.BanBeforeAllow, id, allowing));
      }

      if (id === BuiltinStages.RULE_LIST) {
        const blocking = this.blockerBefore(enabled, index, BuiltinStages.IP);

        if (blocking !== null) {
          findings.push(new OrderFinding(OrderProblem.ManualRulesShadowed, id, blocking));
        }

        if (before(index, BuiltinStages.IP)) {
          findings.push(new OrderFinding(OrderProblem.BansOverAllowList, id, BuiltinStages.IP));
        }
      }

      if (id === BuiltinStages.IP) {
        const blocking = this.blockerBefore(enabled, index, BuiltinStages.RULE_LIST);

        if (blocking !== null) {
          findings.push(new OrderFinding(OrderProblem.AllowListShadowed, id, blocking));
        }
      }

      const cheaper = stage.cost === StageCost.Dns && !allows ? this.cheapDenyAfter(enabled, index) : null;

      if (cheaper !== null) {
        findings.push(new OrderFinding(OrderProblem.CostlyBeforeCheap, id, cheaper));
      }

      if (id === BuiltinStages.SESSION_LIMIT && !frequency) {
        findings.push(new OrderFinding(OrderProblem.SessionLimitUnguarded, id, BuiltinStages.FREQUENCY));
      }

      frequency ||= id === BuiltinStages.FREQUENCY;

      if (filter === null && stage.kind === StageKind.Filter) {
        filter = id;
      }
    });

    if (temporaryBans && layout.find(BuiltinStages.RULE_LIST) !== null && !layout.isEnabled(BuiltinStages.RULE_LIST)) {
      findings.push(new OrderFinding(OrderProblem.StoredRulesOff, BuiltinStages.RULE_LIST));
    }

    return [...findings.filter((finding) => finding.isError()), ...findings.filter((finding) => !finding.isError())];
  }

  /**
   * The first stage before `index` that denies or challenges and is not
   * a filter (filters are left to AllowAfterFilter), other than `except`
   * and other than a stage that can allow (left to BansSkipped).
   */
  private blockerBefore(enabled: readonly PipelineEntry[], index: number, except: string): string | null {
    const found = enabled
      .slice(0, index)
      .find(
        (entry) =>
          entry.id() !== except &&
          entry.stage.kind !== StageKind.Filter &&
          entry.stage.blocks() &&
          !(except === BuiltinStages.IP && entry.stage.can(Action.Allow)),
      );

    return found?.id() ?? null;
  }

  /** The first stage after `index` that can allow, other than ip and rule_list. */
  private allowAfter(enabled: readonly PipelineEntry[], index: number): string | null {
    const found = enabled
      .slice(index + 1)
      .find(
        (entry) =>
          entry.stage.can(Action.Allow) && entry.id() !== BuiltinStages.IP && entry.id() !== BuiltinStages.RULE_LIST,
      );

    return found?.id() ?? null;
  }

  /** The first stage after `index` that is checked in memory and denies. */
  private cheapDenyAfter(enabled: readonly PipelineEntry[], index: number): string | null {
    const found = enabled
      .slice(index + 1)
      .find(
        (entry) =>
          entry.stage.cost === StageCost.Memory &&
          entry.stage.kind !== StageKind.Filter &&
          entry.stage.can(Action.Deny),
      );

    return found?.id() ?? null;
  }
}

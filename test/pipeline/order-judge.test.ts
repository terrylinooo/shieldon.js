import { describe, expect, it } from 'vitest';
import type { Component } from '../../src/components/component.js';
import { Action } from '../../src/enums/action.js';
import { ComponentAction } from '../../src/enums/component-action.js';
import { enumCases } from '../../src/support/enum.js';
import { FindingSeverity } from '../../src/enums/finding-severity.js';
import { OrderProblem, orderProblemNeedsConfirmation, orderProblemSeverity } from '../../src/enums/order-problem.js';
import { StageCost } from '../../src/enums/stage-cost.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { CookieFilter } from '../../src/inspection/filters/cookie-filter.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { SessionLimitFilter } from '../../src/inspection/filters/session-limit-filter.js';
import { HeaderRule } from '../../src/inspection/rules/header-rule.js';
import { HoneypotRule } from '../../src/inspection/rules/honeypot-rule.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RdnsRule } from '../../src/inspection/rules/rdns-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { TrustedBotRule } from '../../src/inspection/rules/trusted-bot-rule.js';
import { UserAgentRule } from '../../src/inspection/rules/user-agent-rule.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { OrderFinding } from '../../src/pipeline/order-finding.js';
import { OrderJudge } from '../../src/pipeline/order-judge.js';
import type { StageClass } from '../../src/pipeline/pipeline-entry.js';
import { PipelineRefusedError } from '../../src/pipeline/pipeline-refused.js';
import { Component as ComponentClass } from '../../src/components/component.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Pipelines, stdClass } from '../fakes/pipelines.js';

type Judged = StageClass | StageDescription | Component;

/**
 * The findings when only `stages` are on, in that order: classes and
 * descriptions are configured, components built in the panel.
 */
function judged(stages: readonly Judged[], temporaryBans = false): [string, string | null, string | null][] {
  const components = stages.filter((stage): stage is Component => stage instanceof ComponentClass);
  const configured = stages.filter(
    (stage): stage is StageClass | StageDescription => !(stage instanceof ComponentClass),
  );
  const layout = Pipelines.layout(configured, components);
  const on = stages.map((stage) => {
    if (stage instanceof ComponentClass) {
      return stage.stageId();
    }

    return stage instanceof StageDescription ? stage.id : Pipelines.entry(stage).id();
  });
  const off = layout.ids().filter((id) => !on.includes(id));

  return new OrderJudge()
    .judge(layout.rearranged([...on, ...off], off), temporaryBans)
    .map((finding) => [finding.problem, finding.stage, finding.other]);
}

const partners = new StageDescription({
  id: 'app.partners',
  name: 'Partners',
  kind: StageKind.Rule,
  verdicts: [Action.Allow],
  cost: StageCost.Memory,
});

describe('OrderJudge', () => {
  it('finds nothing wrong with the default order', () => {
    const layout = Pipelines.layout([
      IpRule,
      RuleListRule,
      TrustedBotRule,
      HoneypotRule,
      UserAgentRule,
      HeaderRule,
      FrequencyFilter,
    ]);

    expect(new OrderJudge().judge(layout, true)).toEqual([]);
  });

  it.each<[string, StageClass, string]>([
    ['the IP rule', IpRule, 'ip'],
    ['the stored rules', RuleListRule, 'rule_list'],
    ['trusted crawlers', TrustedBotRule, 'trusted_bots'],
  ])('refuses a stage that allows after a filter (%s)', (_name, stage, id) => {
    expect(judged([FrequencyFilter, stage])).toContainEqual(['allow_after_filter', id, 'frequency']);
  });

  it('only warns of a component or an app stage that allows after a filter, which may be meant', () => {
    // Count everyone, let the API past the cookie check, then check the cookie.
    expect(judged([FrequencyFilter, Pipelines.component(4, ComponentAction.Allow), CookieFilter])).toEqual([
      ['custom_allow_after_filter', 'component:4', 'frequency'],
    ]);
    expect(judged([FrequencyFilter, partners])).toEqual([['custom_allow_after_filter', 'app.partners', 'frequency']]);
    expect(orderProblemSeverity(OrderProblem.CustomAllowAfterFilter)).toBe(FindingSeverity.Warning);
  });

  it('refuses the stored rules after a rule that blocks, other than the IP rule', () => {
    expect(judged([IpRule, UserAgentRule, RuleListRule])).toEqual([
      ['manual_rules_shadowed', 'rule_list', 'user_agent'],
    ]);
    expect(judged([IpRule, Pipelines.component(2), RuleListRule])).toEqual([
      ['manual_rules_shadowed', 'rule_list', 'component:2'],
    ]);
    expect(judged([IpRule, RuleListRule])).toEqual([]);
  });

  it('refuses a built-in stage that allows before the stored rules, which lets banned addresses in', () => {
    expect(judged([TrustedBotRule, RuleListRule])).toEqual([['bans_skipped', 'trusted_bots', 'rule_list']]);
  });

  it('warns of a component or an app stage that allows before the stored rules', () => {
    expect(judged([IpRule, Pipelines.component(1, ComponentAction.Allow), RuleListRule])).toEqual([
      ['custom_bans_skipped', 'component:1', 'rule_list'],
    ]);
    expect(judged([IpRule, partners, RuleListRule])).toEqual([['custom_bans_skipped', 'app.partners', 'rule_list']]);
    expect(judged([IpRule, RuleListRule, Pipelines.component(1, ComponentAction.Allow)])).toEqual([]);
  });

  it('warns of a component or an app stage that allows before the IP rule, which skips its deny list', () => {
    expect(judged([Pipelines.component(1, ComponentAction.Allow), IpRule])).toEqual([
      ['custom_allow_before_ip', 'component:1', 'ip'],
    ]);
  });

  it('refuses the IP rule after a rule that blocks, other than the stored rules', () => {
    expect(judged([HeaderRule, IpRule])).toEqual([['allow_list_shadowed', 'ip', 'header']]);
  });

  it('warns of the stored rules before the IP rule, where a ban wins over the allow list', () => {
    expect(judged([RuleListRule, IpRule])).toEqual([['bans_over_allow_list', 'rule_list', 'ip']]);
  });

  it('warns of a stage that blocks before the trusted crawlers', () => {
    expect(
      judged([IpRule, RuleListRule, UserAgentRule, Pipelines.component(3, ComponentAction.Challenge), TrustedBotRule]),
    ).toEqual([
      ['crawlers_blocked', 'user_agent', 'trusted_bots'],
      ['crawlers_blocked', 'component:3', 'trusted_bots'],
    ]);
    expect(judged([IpRule, RuleListRule, TrustedBotRule, UserAgentRule])).toEqual([]);
  });

  it('warns of the honeypot before a stage that allows, once', () => {
    // Before the trusted crawlers: this finding, not crawlers_blocked as well.
    expect(judged([IpRule, RuleListRule, HoneypotRule, TrustedBotRule])).toEqual([
      ['ban_before_allow', 'honeypot', 'trusted_bots'],
    ]);
    expect(
      judged([IpRule, RuleListRule, HoneypotRule, Pipelines.component(5, ComponentAction.Allow), TrustedBotRule]),
    ).toContainEqual(['ban_before_allow', 'honeypot', 'component:5']);
    expect(judged([IpRule, RuleListRule, TrustedBotRule, HoneypotRule, partners])).toEqual([
      ['ban_before_allow', 'honeypot', 'app.partners'],
    ]);
    expect(judged([IpRule, RuleListRule, TrustedBotRule, partners, HoneypotRule])).toEqual([]);
    expect(orderProblemSeverity(OrderProblem.BanBeforeAllow)).toBe(FindingSeverity.Warning);
    expect(orderProblemNeedsConfirmation(OrderProblem.BanBeforeAllow)).toBe(false);
  });

  it('warns of an app stage that asks for bans before a stage that allows, as of the honeypot', () => {
    const tarpit = new StageDescription({
      id: 'app.tarpit',
      name: 'Tarpit',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
      bans: true,
    });
    const blocker = new StageDescription({
      id: 'app.blocker',
      name: 'Blocker',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });

    expect(judged([IpRule, RuleListRule, tarpit, TrustedBotRule])).toEqual([
      ['ban_before_allow', 'app.tarpit', 'trusted_bots'],
    ]);
    // A stage that only denies is told it blocks the crawlers instead.
    expect(judged([IpRule, RuleListRule, blocker, TrustedBotRule])).toEqual([
      ['crawlers_blocked', 'app.blocker', 'trusted_bots'],
    ]);
    expect(HoneypotRule.describe().bans).toBe(true);
    expect(TrustedBotRule.describe().bans).toBe(false);
  });

  it('refuses the honeypot before the allow list or the stored rules', () => {
    expect(judged([HoneypotRule, IpRule, RuleListRule])).toEqual([
      ['allow_list_shadowed', 'ip', 'honeypot'],
      ['manual_rules_shadowed', 'rule_list', 'honeypot'],
    ]);
    expect(judged([IpRule, HoneypotRule, RuleListRule])).toEqual([['manual_rules_shadowed', 'rule_list', 'honeypot']]);
  });

  it('warns of the honeypot below a filter or a DNS rule', () => {
    expect(judged([IpRule, FrequencyFilter, HoneypotRule])).toEqual([['deny_after_filter', 'honeypot', 'frequency']]);
    expect(judged([IpRule, RdnsRule, HoneypotRule])).toEqual([['costly_before_cheap', 'rdns', 'honeypot']]);
  });

  it('warns of a stage that denies or challenges after a filter', () => {
    expect(judged([IpRule, FrequencyFilter, Pipelines.component(2)])).toEqual([
      ['deny_after_filter', 'component:2', 'frequency'],
    ]);
    expect(judged([IpRule, FrequencyFilter, Pipelines.component(2, ComponentAction.Challenge)])).toEqual([
      ['deny_after_filter', 'component:2', 'frequency'],
    ]);
  });

  it('warns of a DNS rule before a cheaper rule that denies', () => {
    expect(judged([RdnsRule, UserAgentRule])).toEqual([['costly_before_cheap', 'rdns', 'user_agent']]);
    expect(judged([UserAgentRule, RdnsRule])).toEqual([]);
    // The crawler rule allows, so it belongs early whatever it costs.
    expect(judged([TrustedBotRule, UserAgentRule])).toEqual([]);
  });

  it('warns of the online limit without the frequency filter before it', () => {
    expect(judged([SessionLimitFilter, FrequencyFilter])).toEqual([
      ['session_limit_unguarded', 'session_limit', 'frequency'],
    ]);
    expect(judged([FrequencyFilter, SessionLimitFilter])).toEqual([]);
  });

  it('warns when the stored rules are off while temporary bans are on', () => {
    expect(judged([IpRule], true)).toEqual([['stored_rules_off', 'rule_list', null]]);
    expect(judged([IpRule])).toEqual([]);
  });

  it('asks for a confirmation only for an order that opens the site up', () => {
    expect(enumCases(OrderProblem).filter((problem) => orderProblemNeedsConfirmation(problem))).toEqual([
      OrderProblem.CustomBansSkipped,
      OrderProblem.CustomAllowBeforeIp,
      OrderProblem.StoredRulesOff,
      OrderProblem.NothingEnabled,
    ]);
  });

  it('warns when every stage is off', () => {
    const layout = Pipelines.layout([IpRule]);
    const off = layout.rearranged(layout.ids(), layout.ids());

    expect(new OrderJudge().judge(off)).toEqual([new OrderFinding(OrderProblem.NothingEnabled)]);
  });

  it('judges an app stage by what it says it does, and leaves a plain one alone', () => {
    const counter = new StageDescription({
      id: 'quota',
      name: 'Quota',
      kind: StageKind.Filter,
      verdicts: [Action.Challenge],
      cost: StageCost.Counters,
    });

    expect(judged([counter, IpRule])).toEqual([['allow_after_filter', 'ip', 'quota']]);
    expect(judged([stdClass, IpRule])).toEqual([]);
  });

  it('lists errors before warnings', () => {
    expect(judged([FrequencyFilter, UserAgentRule, IpRule])).toEqual([
      ['allow_after_filter', 'ip', 'frequency'],
      ['allow_list_shadowed', 'ip', 'user_agent'],
      ['deny_after_filter', 'user_agent', 'frequency'],
    ]);
    expect(orderProblemSeverity(OrderProblem.AllowListShadowed)).toBe(FindingSeverity.Error);
    expect(orderProblemSeverity(OrderProblem.DenyAfterFilter)).toBe(FindingSeverity.Warning);
    expect(new OrderFinding(OrderProblem.CostlyBeforeCheap).isError()).toBe(false);
    expect(new OrderFinding(OrderProblem.AllowListShadowed, 'ip').severity()).toBe(FindingSeverity.Error);
  });

  it('only judges the stages that are on', () => {
    // The frequency filter comes first but is off.
    const layout = Pipelines.layout([IpRule, FrequencyFilter]);
    const off = layout.ids().filter((id) => id !== 'ip');

    expect(
      new OrderJudge().judge(layout.rearranged(['frequency', 'ip', ...off.filter((id) => id !== 'frequency')], off)),
    ).toEqual([]);
  });
});

describe('PipelineRefusedError', () => {
  it('names the errors of a refused order, and keeps every finding', () => {
    const findings = [
      new OrderFinding(OrderProblem.AllowListShadowed, 'ip', 'header'),
      new OrderFinding(OrderProblem.NothingEnabled),
      new OrderFinding(OrderProblem.BansSkipped),
    ];
    const error = new PipelineRefusedError(findings);

    expect(error).toBeInstanceOf(InvalidArgumentError);
    expect(error.name).toBe('PipelineRefusedError');
    expect(error.message).toBe('This order of the pipeline is refused: allow_list_shadowed (ip), bans_skipped.');
    expect(error.findings).toEqual(findings);
  });
});

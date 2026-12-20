import { beforeEach, describe, expect, it } from 'vitest';
import { ComponentStage } from '../../src/components/component-stage.js';
import { Action } from '../../src/enums/action.js';
import { ComponentAction } from '../../src/enums/component-action.js';
import { Reason } from '../../src/enums/reason.js';
import { StageCost } from '../../src/enums/stage-cost.js';
import { TrialOutcome } from '../../src/enums/trial-outcome.js';
import { Trap } from '../../src/honeypot/trap.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { HoneypotRule } from '../../src/inspection/rules/honeypot-rule.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { UserAgentRule } from '../../src/inspection/rules/user-agent-rule.js';
import type { Stage } from '../../src/inspection/stage.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';
import type { PipelineEntry } from '../../src/pipeline/pipeline-entry.js';
import { PipelineTrial } from '../../src/pipeline/pipeline-trial.js';
import type { TrialStep } from '../../src/pipeline/trial-step.js';
import { Pipelines } from '../fakes/pipelines.js';

function outcomes(steps: readonly TrialStep[]): Record<string, string> {
  return Object.fromEntries(steps.map((step) => [step.stage, step.outcome]));
}

let built: string[];
let trial: PipelineTrial;

beforeEach(() => {
  built = [];
  trial = new PipelineTrial((entry: PipelineEntry): Stage => {
    built.push(entry.id());

    if (entry.component !== null) {
      return new ComponentStage(entry.component);
    }

    return entry.stageClass === IpRule
      ? new IpRule({ deny: ['203.0.113.0/24'] })
      : new UserAgentRule({ deny: ['curl'] });
  });
});

describe('PipelineTrial', () => {
  it('runs only the stages checked in memory, and says which decided', async () => {
    let layout = Pipelines.layout([IpRule, RuleListRule, UserAgentRule, FrequencyFilter], [Pipelines.component(1)]);
    layout = layout.rearranged(layout.ids(), [
      'honeypot',
      'probes',
      'rdns',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
    ]);

    const result = await trial.run(
      layout,
      new Visitor('198.51.100.7', { userAgent: 'curl/8.0', path: '/admin/users' }),
    );

    expect(result.verdict.action).toBe(Action.Deny);
    expect(result.verdict.reason).toBe(Reason.UserAgentDenied);
    expect(result.stage).toBe('user_agent');
    expect(result.skipped).toEqual(['rule_list', 'trusted_bots']);
    expect(outcomes(result.steps)).toEqual({
      ip: 'passed',
      rule_list: 'skipped',
      trusted_bots: 'skipped',
      honeypot: 'off',
      probes: 'off',
      user_agent: 'decided',
      header: 'not_reached',
      rdns: 'off',
      'component:1': 'not_reached',
      frequency: 'not_reached',
      cookie: 'off',
      referer: 'off',
      multi_session: 'off',
      session_limit: 'off',
    });
    expect(built).toEqual(['ip', 'user_agent']);
  });

  it('lets a request every stage passes through', async () => {
    const layout = Pipelines.layout([IpRule], [Pipelines.component(2, ComponentAction.Allow)]);

    const result = await trial.run(layout, new Visitor('198.51.100.7', { userAgent: 'Mozilla/5.0', path: '/' }));

    expect(result.verdict.isAllowed()).toBe(true);
    expect(result.verdict.undecided).toBe(true);
    expect(result.verdict.reason).toBeNull();
    expect(result.stage).toBeNull();
    expect(outcomes(result.steps)['component:2']).toBe(TrialOutcome.Off);
  });

  it('shows a component deciding with its name', async () => {
    const layout = Pipelines.layout([], [Pipelines.component(5, ComponentAction.Challenge, 'Admin area')], {
      order: ['component:5'],
      enabled: ['component:5'],
    });
    const result = await trial.run(layout, new Visitor('198.51.100.7', { path: '/admin' }));

    expect(result.stage).toBe('component:5');
    expect(result.verdict.action).toBe(Action.Challenge);
    expect(result.verdict.detail).toBe('Admin area');
    expect(result.steps.find((step) => step.verdict !== null)?.verdict?.reason).toBe(Reason.CustomRule);
  });

  it('runs the honeypot, which is checked in memory, and says the ban it would ask for without storing one', async () => {
    const traps = new TrapSet(
      [new Trap('/checkout/paypal/capture/b81d04f6a2', 'paypal', 'checkoutPaypalCapture')],
      new Date('2026-12-13T08:00:00Z'),
    );
    const honeypot = new PipelineTrial((entry): Stage =>
      entry.id() === 'honeypot' ? new HoneypotRule(traps, { banSeconds: 3600 }) : new IpRule(),
    );
    const layout = Pipelines.layout([IpRule, HoneypotRule]);

    const result = await honeypot.run(
      layout,
      new Visitor('198.51.100.7', { userAgent: 'curl/8.0', path: '/checkout/paypal/capture/b81d04f6a2' }),
    );

    // The trial has no rule store to write to: the ban is only described.
    expect(result.stage).toBe('honeypot');
    expect(result.verdict.reason).toBe(Reason.Honeypot);
    expect(result.verdict.ban?.seconds).toBe(3600);
    expect(outcomes(result.steps)['honeypot']).toBe('decided');
  });

  it('awaits a stage that answers with a promise, and refuses an answer that is no verdict', async () => {
    const quick = new StageDescription({ id: 'app.quick', name: 'Quick', cost: StageCost.Memory });
    const layout = Pipelines.layout([quick]);
    const visitor = new Visitor('198.51.100.7');
    const later = new PipelineTrial(() => ({ inspect: () => Promise.resolve(Verdict.deny(Reason.CustomRule)) }));
    const broken = new PipelineTrial(() => ({ inspect: () => 'deny' as unknown as Verdict }));

    expect((await later.run(layout, visitor)).stage).toBe('app.quick');
    await expect(broken.run(layout, visitor)).rejects.toThrow(TypeError);
  });
});

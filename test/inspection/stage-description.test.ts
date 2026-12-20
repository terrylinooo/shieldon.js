import { describe, expect, it } from 'vitest';
import { Action } from '../../src/enums/action.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { describeStage, describedStageOf, type DescribedStage } from '../../src/inspection/described-stage.js';
import { CookieFilter } from '../../src/inspection/filters/cookie-filter.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { MultiSessionFilter } from '../../src/inspection/filters/multi-session-filter.js';
import { RefererFilter } from '../../src/inspection/filters/referer-filter.js';
import { SessionLimitFilter } from '../../src/inspection/filters/session-limit-filter.js';
import { HeaderRule } from '../../src/inspection/rules/header-rule.js';
import { HoneypotRule } from '../../src/inspection/rules/honeypot-rule.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { ProbeRule } from '../../src/inspection/rules/probe-rule.js';
import { RdnsRule } from '../../src/inspection/rules/rdns-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { TrustedBotRule } from '../../src/inspection/rules/trusted-bot-rule.js';
import { UserAgentRule } from '../../src/inspection/rules/user-agent-rule.js';
import type { Stage } from '../../src/inspection/stage.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { BuiltinStages } from '../../src/pipeline/builtin-stages.js';
import type { Verdict } from '../../src/inspection/verdict.js';

/**
 * The built-in stages. The settings schema (stage 4) comes later: until
 * then the test checks each settings prefix by its form only.
 */
const BUILTIN = BuiltinStages.CLASSES;

const FILTERS: readonly DescribedStage[] = [
  FrequencyFilter,
  CookieFilter,
  RefererFilter,
  MultiSessionFilter,
  SessionLimitFilter,
];

describe('StageDescription', () => {
  it.each(BUILTIN.map((stage) => [stage.name, stage] as const))(
    'describes every built-in stage with its own id, kind, verdicts, cost and options (%s)',
    (_name, stage) => {
      const description = stage.describe();

      expect(description.id).toMatch(StageDescription.ID);
      expect(description.described).toBe(true);
      expect(description.kind).toBe(FILTERS.includes(stage) ? StageKind.Filter : StageKind.Rule);
      expect(description.verdicts).not.toEqual([]);
      expect(description.cost).not.toBeNull();
      expect(description.description).not.toBe('');
      expect(description.settings).not.toEqual([]);

      for (const prefix of description.settings) {
        expect(prefix).toMatch(/^[a-z_]+(?:\.[a-z_]+)*\.$/);
      }
    },
  );

  it.each(BUILTIN.map((stage) => [stage.name, stage] as const))(
    'names no Laravel command or Blade component in its description (%s)',
    (_name, stage) => {
      expect(stage.describe().description).not.toMatch(/shieldon:[a-z]|<x-shieldon/);
    },
  );

  it('gives every built-in stage an id of its own', () => {
    const ids = BUILTIN.map((stage) => stage.describe().id);

    expect([...new Set(ids)]).toEqual(ids);
    expect(BuiltinStages.isBuiltin(BuiltinStages.CLASSES[0])).toBe(true);
    expect(BuiltinStages.isBuiltin(StageDescription)).toBe(false);
    expect(BuiltinStages.CLASSES).toEqual([
      IpRule,
      RuleListRule,
      TrustedBotRule,
      HoneypotRule,
      ProbeRule,
      UserAgentRule,
      HeaderRule,
      RdnsRule,
      FrequencyFilter,
      CookieFilter,
      RefererFilter,
      MultiSessionFilter,
      SessionLimitFilter,
    ]);
  });

  it('describes a plain stage by its class', () => {
    const stage = StageDescription.forClass('App\\Firewall\\GeoRule');

    expect(stage.id).toBe('App\\Firewall\\GeoRule');
    expect(stage.name).toBe('GeoRule');
    expect(stage.described).toBe(false);
    expect(stage.kind).toBe(StageKind.Custom);
    expect(stage.blocks()).toBe(false);
    expect(StageDescription.shortName('Plain')).toBe('Plain');
  });

  it('keeps each verdict once and says what the stage can do', () => {
    const stage = new StageDescription({
      id: 'geo',
      name: 'Countries',
      verdicts: [Action.Deny, Action.Deny, Action.Queue],
    });

    expect(stage.verdicts).toEqual([Action.Deny, Action.Queue]);
    expect(stage.can(Action.Allow)).toBe(false);
    expect(stage.blocks()).toBe(true);
  });

  it('falls back to its own name and description where a language has none', () => {
    const stage = new StageDescription({
      id: 'geo',
      name: 'Countries',
      description: 'Denies countries.',
      translations: { zh_TW: { name: '國家' } },
    });

    expect(stage.localized('zh_TW')).toEqual({ name: '國家', description: 'Denies countries.' });
    expect(stage.localized('ja')).toEqual({ name: 'Countries', description: 'Denies countries.' });
  });

  it.each([
    ['an id with a space', 'geo rule', 'Geo', ''],
    ['an empty id', '', 'Geo', ''],
    ['a blank name', 'geo', ' ', ''],
    ['a long name', 'geo', 'a'.repeat(101), ''],
    ['a long description', 'geo', 'Geo', 'a'.repeat(2001)],
  ])('refuses an id, a name or a description that does not fit (%s)', (_name, id, name, description) => {
    expect(() => new StageDescription({ id, name, description })).toThrow(InvalidArgumentError);
  });

  it('finds the description of a stage instance, or describes it by its class', () => {
    class Plain implements Stage {
      inspect(): Verdict | null {
        return null;
      }
    }

    const ip = new IpRule();

    expect(describedStageOf(ip)).toBe(IpRule);
    expect(describeStage(ip).id).toBe('ip');
    expect(describedStageOf(new Plain())).toBeNull();
    expect(describeStage(new Plain())).toMatchObject({ id: 'Plain', described: false });
  });
});

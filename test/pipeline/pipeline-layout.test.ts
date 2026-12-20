import { describe, expect, it } from 'vitest';
import { ComponentAction } from '../../src/enums/component-action.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { StageSource } from '../../src/enums/stage-source.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { SessionLimitFilter } from '../../src/inspection/filters/session-limit-filter.js';
import { HeaderRule } from '../../src/inspection/rules/header-rule.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { TrustedBotRule } from '../../src/inspection/rules/trusted-bot-rule.js';
import { UserAgentRule } from '../../src/inspection/rules/user-agent-rule.js';
import type { Stage } from '../../src/inspection/stage.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { PipelineEntry } from '../../src/pipeline/pipeline-entry.js';
import { PipelineLayout } from '../../src/pipeline/pipeline-layout.js';
import { Pipelines, stdClass } from '../fakes/pipelines.js';

const DEFAULT_STAGES = [IpRule, RuleListRule, TrustedBotRule, UserAgentRule, HeaderRule, FrequencyFilter];

function switches(layout: PipelineLayout): Record<string, boolean> {
  return Object.fromEntries(layout.entries.map((entry) => [entry.id(), entry.enabled]));
}

describe('PipelineLayout', () => {
  it('runs the configured stages in their order, and offers the other built-ins switched off at their place', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES);

    expect(layout.ids()).toEqual([
      'ip',
      'rule_list',
      'trusted_bots',
      'honeypot',
      'probes',
      'user_agent',
      'header',
      'rdns',
      'frequency',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
    ]);
    expect(layout.enabled().map((entry) => entry.id())).toEqual([
      'ip',
      'rule_list',
      'trusted_bots',
      'user_agent',
      'header',
      'frequency',
    ]);
    expect(layout.stored).toBe(false);
    expect(layout.differsFromDefault()).toBe(false);
    expect(layout.find('ip')?.source).toBe(StageSource.Builtin);
    expect(layout.find('ip')?.stageClass).toBe(IpRule);
    expect(layout.find('ip')?.component).toBeNull();
    expect(Object.isFrozen(layout)).toBe(true);
    expect(Object.isFrozen(layout.entries)).toBe(true);
  });

  it('keeps an unusual configured order, putting each left-out built-in after the built-in before it', () => {
    const layout = Pipelines.layout([FrequencyFilter, IpRule]);

    expect(layout.ids()).toEqual([
      'frequency',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
      'ip',
      'rule_list',
      'trusted_bots',
      'honeypot',
      'probes',
      'user_agent',
      'header',
      'rdns',
    ]);
  });

  it('lists an app stage under its id when it describes itself, under its class otherwise', () => {
    const own = new StageDescription({ id: 'geo', name: 'Countries', kind: StageKind.Rule });
    const layout = Pipelines.layout([IpRule, own, stdClass, FrequencyFilter]);

    expect(layout.ids().slice(0, 4)).toEqual(['ip', 'rule_list', 'trusted_bots', 'honeypot']);
    expect(layout.find('geo')?.source).toBe(StageSource.App);
    expect(layout.find('stdClass')?.stage.described).toBe(false);
    expect(layout.find('stdClass')?.stage.name).toBe('stdClass');
    expect(layout.isEnabled('geo')).toBe(true);
    expect(layout.isEnabled('missing')).toBe(false);
    expect(layout.find('missing')).toBeNull();
  });

  it('runs a class listed twice once', () => {
    expect(Pipelines.layout([IpRule, IpRule]).ids()).toHaveLength(13);
  });

  it('refuses two different classes known by the same class name', () => {
    // Two packages that each ship a plain stage named CountryRule.
    const first = class CountryRule implements Stage {
      inspect(): null {
        return null;
      }
    };
    const second = class CountryRule implements Stage {
      inspect(): null {
        return null;
      }
    };

    expect(() => Pipelines.layout([first, IpRule, second])).toThrow(InvalidArgumentError);
    expect(() => Pipelines.layout([first, IpRule, second])).toThrow(
      'Two different stage classes are both known as "CountryRule": give each a static describe() with its own id.',
    );
    expect(Pipelines.layout([first, IpRule, first]).ids()).toContain('CountryRule');
  });

  it('refuses a class known by the name of a described class, and merges two described classes of one id, as PHP does', () => {
    const plain = class ip implements Stage {
      inspect(): null {
        return null;
      }
    };
    const described = class Ip {
      static describe(): StageDescription {
        return new StageDescription({ id: 'ip', name: 'Another IP rule', kind: StageKind.Rule });
      }
    };

    expect(() => Pipelines.layout([IpRule, plain])).toThrow(InvalidArgumentError);
    expect(Pipelines.layout([IpRule, described]).find('ip')?.stageClass).toBe(IpRule);
    expect(Pipelines.layout([IpRule, described]).ids()).toHaveLength(13);
  });

  it('puts new components before the first filter, switched off', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [Pipelines.component(3), Pipelines.component(7)]);

    expect(layout.ids()).toEqual([
      'ip',
      'rule_list',
      'trusted_bots',
      'honeypot',
      'probes',
      'user_agent',
      'header',
      'rdns',
      'component:3',
      'component:7',
      'frequency',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
    ]);
    expect(layout.isEnabled('component:3')).toBe(false);
    expect(layout.find('component:3')?.source).toBe(StageSource.Panel);
  });

  it('puts components last when there is no filter at all', () => {
    const component = Pipelines.component(1);
    const layout = PipelineLayout.arrange(
      [Pipelines.entry(IpRule)],
      [],
      [
        new PipelineEntry(component.describe(), StageSource.Panel, true, { component }),
        new PipelineEntry(component.describe(), StageSource.Panel, true, { component }),
      ],
    );

    expect(layout.ids()).toEqual(['ip', 'component:1']);
    expect(layout.find('component:1')?.component).toBe(component);
  });

  it('keeps a stored order and its switches', () => {
    const order = [
      'rule_list',
      'ip',
      'trusted_bots',
      'honeypot',
      'probes',
      'component:3',
      'user_agent',
      'header',
      'rdns',
      'frequency',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
    ];
    const layout = Pipelines.layout(DEFAULT_STAGES, [Pipelines.component(3)], {
      order,
      disabled: ['header'],
      enabled: ['component:3'],
    });

    expect(layout.ids()).toEqual(order);
    expect(layout.stored).toBe(true);
    expect(layout.unknown).toEqual([]);
    expect(layout.differsFromDefault()).toBe(true);
    expect(switches(layout)).toMatchObject({
      rule_list: true,
      'component:3': true,
      header: false,
      frequency: true,
    });
  });

  it('puts a stage the stored order does not know after the stage before it in the default order, with its default switch', () => {
    // Stored before HeaderRule and the session limit were configured, and before component 9 was built.
    const order = ['ip', 'rule_list', 'trusted_bots', 'user_agent', 'frequency'];
    const layout = Pipelines.layout([...DEFAULT_STAGES, SessionLimitFilter], [Pipelines.component(9)], {
      order,
      disabled: [],
    });

    expect(layout.ids()).toEqual([
      'ip',
      'rule_list',
      'trusted_bots',
      'honeypot',
      'probes',
      'user_agent',
      'header',
      'rdns',
      'component:9',
      'frequency',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
    ]);
    expect(switches(layout)).toMatchObject({
      header: true,
      rdns: false,
      'component:9': false,
      session_limit: true,
    });
  });

  it('puts a new stage first when nothing before it in the default order is stored', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [], { order: ['frequency', 'rule_list'] });

    expect(layout.ids()).toEqual([
      'ip',
      'frequency',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
      'rule_list',
      'trusted_bots',
      'honeypot',
      'probes',
      'user_agent',
      'header',
      'rdns',
    ]);
  });

  it('drops stages the stored order or switches name that are gone, and lists them', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [], {
      order: ['App\\Gone', 'ip', 'ip', 'component:4'],
      disabled: ['component:5', 'App\\Gone'],
    });

    expect(layout.unknown).toEqual(['App\\Gone', 'component:4', 'component:5']);
    expect(layout.ids()).not.toContain('App\\Gone');
    expect(layout.ids()).toHaveLength(13);
  });

  it('switches a stage off from the stored switches even without a stored order', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [Pipelines.component(2)], { order: null, disabled: ['ip'] });

    expect(layout.isEnabled('ip')).toBe(false);
    expect(layout.stored).toBe(true);
    expect(layout.moved()).toBe(false);
    expect(layout.overrides()).toEqual({ enabled: [], disabled: ['ip'] });
    expect(layout.differsFromDefault()).toBe(true);
  });

  it('lets a stage switched off win over the same stage switched on', () => {
    expect(Pipelines.layout(DEFAULT_STAGES, [], { disabled: ['rdns'], enabled: ['rdns'] }).isEnabled('rdns')).toBe(
      false,
    );
  });

  it('follows the configuration after a save for every stage the page did not switch', () => {
    // Saved once with the default stages, moving the header rule up and switching the cookie filter on.
    const saved = Pipelines.layout(DEFAULT_STAGES);
    const order = saved.ids();
    [order[5], order[6]] = [order[6] ?? '', order[5] ?? ''];
    const stored = saved
      .rearranged(order, ['honeypot', 'probes', 'rdns', 'referer', 'multi_session', 'session_limit'])
      .toSettings().values;

    expect(stored).toEqual(
      new Map([
        ['pipeline.order', order],
        ['pipeline.enabled', ['cookie']],
      ]),
    );

    // Then the configuration gains the session limit and loses the header and the user agent rules.
    const later = Pipelines.layout([IpRule, RuleListRule, TrustedBotRule, FrequencyFilter, SessionLimitFilter], [], {
      order: stored.get('pipeline.order') ?? null,
      enabled: stored.get('pipeline.enabled') ?? [],
    });

    expect(later.isEnabled('session_limit')).toBe(true);
    expect(later.isEnabled('header')).toBe(false);
    expect(later.isEnabled('user_agent')).toBe(false);
    expect(later.isEnabled('cookie')).toBe(true);
    expect(later.ids().slice(0, 7)).toEqual([
      'ip',
      'rule_list',
      'trusted_bots',
      'honeypot',
      'probes',
      'header',
      'user_agent',
    ]);
  });

  it('keeps a switch the page made against the configuration when the configuration changes', () => {
    // The page switched the header rule off; the configuration still lists it, then lists it no more.
    const off = Pipelines.layout(DEFAULT_STAGES, [], { disabled: ['header'] });
    const gone = Pipelines.layout([IpRule, FrequencyFilter], [], { disabled: ['header'] });

    expect(off.isEnabled('header')).toBe(false);
    expect(gone.isEnabled('header')).toBe(false);
    expect(gone.overrides()).toEqual({ enabled: [], disabled: [] });
  });

  it("stores nothing for an order and switches that are the configuration's", () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [Pipelines.component(3)]);
    const same = layout.rearranged(layout.ids(), [
      'honeypot',
      'probes',
      'rdns',
      'component:3',
      'cookie',
      'referer',
      'multi_session',
      'session_limit',
    ]);

    expect(same.stored).toBe(false);
    expect(same.toSettings()).toEqual({
      values: new Map(),
      forget: ['pipeline.order', 'pipeline.enabled', 'pipeline.disabled'],
    });
  });

  it('goes back to the configuration', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [Pipelines.component(3)], {
      order: ['frequency', 'ip'],
      disabled: ['ip'],
      enabled: ['component:3', 'App\\Gone'],
    });
    const reset = layout.reset();

    expect(layout.stored).toBe(true);
    expect(layout.unknown).toEqual(['App\\Gone']);
    expect(reset.stored).toBe(false);
    expect(reset.unknown).toEqual([]);
    expect(reset.ids()).toEqual(reset.defaults);
    expect(reset.differsFromDefault()).toBe(false);
  });

  it('rearranges every stage, and stores the whole order with the switches', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES, [Pipelines.component(3, ComponentAction.Allow)]);
    const order = layout.ids().reverse();
    const next = layout.rearranged(order, ['frequency']);

    expect(next.ids()).toEqual(order);
    expect(next.stored).toBe(true);
    expect(next.moved()).toBe(true);
    expect(next.isEnabled('component:3')).toBe(true);
    expect(next.isEnabled('rdns')).toBe(true);
    expect(next.toSettings()).toEqual({
      values: new Map([
        ['pipeline.order', order],
        [
          'pipeline.enabled',
          ['session_limit', 'multi_session', 'referer', 'cookie', 'component:3', 'rdns', 'probes', 'honeypot'],
        ],
        ['pipeline.disabled', ['frequency']],
      ]),
      forget: [],
    });
    // Vitest's Map equality ignores the insertion order; PHP's toBe on the array does not.
    expect([...next.toSettings().values.keys()]).toEqual(['pipeline.order', 'pipeline.enabled', 'pipeline.disabled']);
    expect(
      layout
        .rearranged(layout.ids(), [
          'honeypot',
          'probes',
          'rdns',
          'cookie',
          'referer',
          'multi_session',
          'session_limit',
          'component:3',
        ])
        .differsFromDefault(),
    ).toBe(false);
  });

  it.each<[string, unknown[], unknown[]]>([
    ['a stage missing', ['ip'], []],
    [
      'a stage twice',
      [
        'ip',
        'ip',
        'rule_list',
        'trusted_bots',
        'user_agent',
        'header',
        'rdns',
        'frequency',
        'cookie',
        'referer',
        'multi_session',
      ],
      [],
    ],
    [
      'an unknown stage',
      [
        'ip',
        'rule_list',
        'trusted_bots',
        'user_agent',
        'header',
        'rdns',
        'frequency',
        'cookie',
        'referer',
        'multi_session',
        'session_limit',
        'App\\Gone',
      ],
      [],
    ],
    [
      'not a string',
      [
        'ip',
        'rule_list',
        'trusted_bots',
        'user_agent',
        'header',
        'rdns',
        'frequency',
        'cookie',
        'referer',
        'multi_session',
        3,
      ],
      [],
    ],
    ['switching off a stage there is not', [], ['App\\Gone']],
    ['a switch that is not a string', [], [false]],
  ])('refuses an order that does not name every stage once (%s)', (_name, order, disabled) => {
    const layout = Pipelines.layout(DEFAULT_STAGES);

    expect(() => layout.rearranged(order.length === 0 ? layout.ids() : order, disabled)).toThrow(InvalidArgumentError);
  });

  it('refuses an order of every stage once with an unknown one in place of a known one', () => {
    const layout = Pipelines.layout(DEFAULT_STAGES);
    const order = [...layout.ids().slice(1), 'App\\Gone'];

    expect(() => layout.rearranged(order, [])).toThrow('The order must name every stage of the pipeline once.');
    expect(() => layout.rearranged(layout.ids(), ['App\\Gone'])).toThrow(
      'Only a stage of the pipeline can be switched off.',
    );
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { ArrangePipeline } from '../../src/actions/arrange-pipeline.js';
import { UpdateSettings } from '../../src/actions/update-settings.js';
import { OrderProblem } from '../../src/enums/order-problem.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { SettingsUpdated } from '../../src/events/settings-updated.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import type { PipelineLayout } from '../../src/pipeline/pipeline-layout.js';
import { PipelineRefusedError } from '../../src/pipeline/pipeline-refused.js';
import { SettingsSchema } from '../../src/settings/settings-schema.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { Pipelines } from '../fakes/pipelines.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('ArrangePipeline', () => {
  let store: InMemorySettingsRepository;
  let events: RecordingDispatcher;
  let arrange: ArrangePipeline;
  let layout: PipelineLayout;

  const stored = async (): Promise<Record<string, unknown>> => Object.fromEntries(await store.all());

  beforeEach(() => {
    store = new InMemorySettingsRepository();
    events = new RecordingDispatcher();
    arrange = new ArrangePipeline(new UpdateSettings(store, SettingsSchema.defaults(), { events }));
    layout = Pipelines.layout([IpRule, RuleListRule, FrequencyFilter]);
  });

  it('stores the order and the stages switched against the configuration, and returns the warnings', async () => {
    const order = [
      'rule_list',
      'ip',
      'trusted_bots',
      'honeypot',
      'probes',
      'user_agent',
      'header',
      'rdns',
      'frequency',
      'session_limit',
      'cookie',
      'referer',
      'multi_session',
    ];
    const off = [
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
    ];

    const [next, findings] = await arrange.run(layout, order, off, true);

    expect(next.ids()).toEqual(order);
    expect(await stored()).toEqual({
      'pipeline.order': order,
      'pipeline.enabled': ['session_limit'],
      'pipeline.disabled': ['frequency'],
    });
    expect(findings.map((finding) => finding.problem)).toEqual([
      OrderProblem.BansOverAllowList,
      OrderProblem.SessionLimitUnguarded,
    ]);
    expect(events.events).toEqual([
      new SettingsUpdated(['pipeline.order', 'pipeline.enabled', 'pipeline.disabled'], []),
    ]);
  });

  it("forgets what is the configuration's again", async () => {
    const ids = layout.ids();

    await arrange.run(layout, ['rule_list', ...ids.filter((id) => id !== 'rule_list')], ['frequency']);
    const [next] = await arrange.run(
      layout,
      ids,
      ids.filter((id) => !['ip', 'rule_list', 'frequency'].includes(id)),
    );

    expect(await stored()).toEqual({});
    expect(next.stored).toBe(false);
  });

  it('refuses an order with an error, storing nothing', async () => {
    const order = ['frequency', ...layout.ids().filter((id) => id !== 'frequency')];
    const error = await arrange.run(layout, order, []).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PipelineRefusedError);
    expect((error as PipelineRefusedError).findings[0]?.problem).toBe(OrderProblem.AllowAfterFilter);
    expect((error as PipelineRefusedError).message).toContain('allow_after_filter (ip)');
    expect(await stored()).toEqual({});
  });

  it('refuses an order that does not name every stage once', async () => {
    await expect(arrange.run(layout, ['ip'], [])).rejects.toThrow(InvalidArgumentError);
    await expect(arrange.run(layout, ['ip'], [])).rejects.toThrow('every stage');
  });
});

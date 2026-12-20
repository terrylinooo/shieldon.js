import { describe, expect, it } from 'vitest';
import { ResetCounters } from '../../src/actions/reset-counters.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Action } from '../../src/enums/action.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { CountersReset } from '../../src/events/counters-reset.js';
import { Firewall } from '../../src/firewall.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { MultiSessionFilter } from '../../src/inspection/filters/multi-session-filter.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('ResetCounters', () => {
  it('starts the counts of an address over, sessions included, and leaves other addresses alone', async () => {
    const clock = new FrozenClock(1_728_000_000);
    const counters = new InMemoryCounterStore(clock);
    const pipeline = new InspectionPipeline([
      new MultiSessionFilter(counters, { limit: 1 }),
      new FrequencyFilter(counters, clock, { perMinute: 2 }),
    ]);
    const firewall = new Firewall(pipeline);
    const events = new RecordingDispatcher();
    const visit = async (ip: string, session = 's1'): Promise<Action> =>
      (await firewall.inspect(new Visitor(ip, { sessionId: session }))).action;

    for (let i = 0; i < 3; i++) {
      await visit('192.0.2.1');
      await visit('192.0.2.2');
    }

    expect(await visit('192.0.2.1', 's2')).toBe(Action.Challenge);

    await new ResetCounters(pipeline, events).run('192.0.2.1');

    expect(await visit('192.0.2.1', 's2')).toBe(Action.Allow);
    expect(await visit('192.0.2.2')).toBe(Action.Challenge);
    expect(events.events).toEqual([new CountersReset('192.0.2.1')]);
  });

  it('refuses an invalid address', async () => {
    await expect(new ResetCounters(new InspectionPipeline()).run('example.com')).rejects.toThrow(InvalidArgumentError);
  });
});

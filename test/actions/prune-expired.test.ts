import { beforeEach, describe, expect, it } from 'vitest';
import { PruneExpired } from '../../src/actions/prune-expired.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { ExpiredPruned } from '../../src/events/expired-pruned.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import { LogQuery } from '../../src/logs/log-query.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryLogRepository } from '../../src/storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('PruneExpired', () => {
  let clock: FrozenClock;
  let rules: InMemoryRuleRepository;
  let logs: InMemoryLogRepository;
  let events: RecordingDispatcher;
  let prune: PruneExpired;

  const at = (seconds: number): Date => new Date(clock.now().getTime() + seconds * 1000);

  beforeEach(async () => {
    clock = new FrozenClock(1_728_000_000);
    rules = new InMemoryRuleRepository(clock);
    logs = new InMemoryLogRepository();
    events = new RecordingDispatcher();
    prune = new PruneExpired(rules, logs, clock, events);

    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(-7200), at(-3600)));
    await rules.save(Rule.temporaryDeny('192.0.2.2', Reason.MinutelyLimit, clock.now(), at(3600)));
    await rules.save(Rule.deny('192.0.2.3', Reason.ManualBan, at(-365 * 86400)));

    for (const daysAgo of [40, 31, 29, 0]) {
      await logs.append(new LogEntry('192.0.2.9', Action.Deny, Reason.IpDenied, at(-daysAgo * 86400)));
    }
  });

  it('deletes expired rules and logs older than the retention', async () => {
    const pruned = await prune.run(30);

    expect(pruned).toEqual(new ExpiredPruned(1, 2));
    expect(await rules.count()).toBe(2);
    expect(await logs.count(new LogQuery())).toBe(2);
    expect(events.events).toEqual([pruned]);
  });

  it('keeps every log entry without a retention', async () => {
    expect(await new PruneExpired(rules, logs, clock).run(null)).toEqual(new ExpiredPruned(1, 0));
    expect(await logs.count(new LogQuery())).toBe(4);
  });

  it.each([0, PruneExpired.MAX_LOG_DAYS + 1, Number.MAX_SAFE_INTEGER, 1.5])(
    'refuses a retention below one day or beyond a hundred years (%s)',
    async (days) => {
      await expect(prune.run(days)).rejects.toThrow(InvalidArgumentError);
      expect(events.events).toEqual([]);
    },
  );

  it('refuses a retention below one day or beyond a hundred years', async () => {
    await expect(prune.run(0)).rejects.toThrow('Logs must be kept between 1 and 36500 days, 0 given.');
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import type { LogQuery } from '../../src/logs/log-query.js';
import { DailyCount } from '../../src/queries/daily-count.js';
import { Dashboard } from '../../src/queries/dashboard.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryLogRepository } from '../../src/storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';

let clock: FrozenClock;
let rules: InMemoryRuleRepository;
let logs: InMemoryLogRepository;

function ago(seconds: number): Date {
  return new Date(clock.now().getTime() - seconds * 1000);
}

async function log(action: Action, secondsAgo: number): Promise<void> {
  await logs.append(new LogEntry('192.0.2.9', action, Reason.MinutelyLimit, ago(secondsAgo)));
}

beforeEach(() => {
  clock = new FrozenClock(1_728_000_000);
  rules = new InMemoryRuleRepository(clock);
  logs = new InMemoryLogRepository();
});

describe('Dashboard', () => {
  it('counts the active rules by type', async () => {
    const now = clock.now();
    await rules.save(Rule.allow('192.0.2.1', now));
    await rules.save(Rule.deny('192.0.2.2', Reason.ManualBan, now));
    await rules.save(Rule.deny('192.0.2.3', Reason.ManualBan, now));
    await rules.save(Rule.temporaryDeny('192.0.2.4', Reason.MinutelyLimit, ago(7200), ago(3600)));
    await rules.save(Rule.temporaryDeny('192.0.2.5', Reason.MinutelyLimit, now, ago(-3600)));

    expect((await new Dashboard(rules, logs, clock).run()).rules).toStrictEqual({
      allow: 1,
      deny: 2,
      temporary_deny: 1,
    });
  });

  it('counts the logs of the last day and the period by action', async () => {
    await log(Action.Deny, 0);
    await log(Action.Deny, 86_399);
    await log(Action.Challenge, 86_400);
    await log(Action.Queue, 3 * 86_400);
    await log(Action.Deny, 7 * 86_400);

    const stats = await new Dashboard(rules, logs, clock).run();

    expect(stats.generatedAt).toEqual(clock.now());
    expect(stats.days).toBe(7);
    expect(stats.lastDay).toStrictEqual({ allow: 0, deny: 2, challenge: 0, queue: 0 });
    expect(stats.period).toStrictEqual({ allow: 0, deny: 2, challenge: 1, queue: 1 });
    expect(Object.keys(stats.period)).toEqual(['allow', 'deny', 'challenge', 'queue']);
    expect(Object.isFrozen(stats) && Object.isFrozen(stats.rules) && Object.isFrozen(stats.daily)).toBe(true);
  });

  it('counts the logs of each 24 hours ending with the current second, oldest first', async () => {
    await log(Action.Deny, 0);
    await log(Action.Deny, 86_401);
    await log(Action.Challenge, 86_401);
    await log(Action.Deny, 2 * 86_400 + 5);

    const end = Timestamp.of(clock.now()) + 1;
    const { daily } = await new Dashboard(rules, logs, clock, 3).run();

    expect(daily).toEqual([
      new DailyCount(Timestamp.at(end - 3 * 86_400), 1),
      new DailyCount(Timestamp.at(end - 2 * 86_400), 2),
      new DailyCount(Timestamp.at(end - 86_400), 1),
    ]);
  });

  it('sends at most CONCURRENCY counts at once, and still gets every figure', async () => {
    await log(Action.Deny, 0);
    let running = 0;
    let most = 0;
    const slow = {
      append: (entry: LogEntry) => logs.append(entry),
      query: (query: LogQuery) => logs.query(query),
      prune: (cutoff: Date) => logs.prune(cutoff),
      count: async (query: LogQuery): Promise<number> => {
        running++;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running--;

        return logs.count(query);
      },
    };

    const stats = await new Dashboard(rules, slow, clock, Dashboard.MAX_DAYS).run();

    expect(most).toBe(Dashboard.CONCURRENCY);
    expect(stats.lastDay[Action.Deny]).toBe(1);
    expect(stats.period[Action.Deny]).toBe(1);
    expect(stats.daily).toHaveLength(Dashboard.MAX_DAYS);
    expect(stats.daily.at(-1)?.count).toBe(1);
  });

  it.each([0, 91])('refuses a period it was not made for (%i)', (days) => {
    expect(() => new Dashboard(rules, logs, clock, days)).toThrow(InvalidArgumentError);
    expect(() => new Dashboard(rules, logs, clock, days)).toThrow('The dashboard covers between 1 and 90 days');
  });
});

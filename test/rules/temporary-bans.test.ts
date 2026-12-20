import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { RuleRepository } from '../../src/contracts/rule-repository.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Escalation } from '../../src/rules/escalation.js';
import { Rule } from '../../src/rules/rule.js';
import { TemporaryBans } from '../../src/rules/temporary-bans.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { SettlingFirewall } from '../fakes/settling-firewall.js';

/** What Firewall does with a verdict: ban(), then announce() a new ban. */
async function banAndAnnounce(bans: TemporaryBans, visitor: Visitor, verdict: Verdict): Promise<Verdict> {
  const ban = await bans.ban(visitor, verdict);

  return ban === null ? verdict : bans.announce(verdict, ban);
}

function later(now: Date, seconds: number): Date {
  return new Date(now.getTime() + seconds * 1000);
}

let clock: FrozenClock;
let rules: InMemoryRuleRepository;
let bans: TemporaryBans;
let visitor: Visitor;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  rules = new InMemoryRuleRepository(clock);
  bans = new TemporaryBans(rules, clock, 600);
  visitor = new Visitor('192.0.2.1');
});

describe('TemporaryBans', () => {
  it('bans a challenged visitor for the reason they were challenged', async () => {
    await banAndAnnounce(bans, visitor, Verdict.challenge(Reason.HourlyLimit));

    expect(await rules.find('192.0.2.1')).toEqual(
      Rule.temporaryDeny('192.0.2.1', Reason.HourlyLimit, clock.now(), later(clock.now(), 600)),
    );
  });

  it('tells the visitor the ban lasts longer than the window that tripped', async () => {
    const verdict = await banAndAnnounce(
      bans,
      visitor,
      Verdict.challenge(Reason.MinutelyLimit, { detail: 'per minute', context: { limit: 60, retry_after: 40 } }),
    );

    expect(verdict).toMatchObject({ action: Action.Challenge, reason: Reason.MinutelyLimit, detail: 'per minute' });
    expect(verdict.context).toStrictEqual({ retry_after: 600, limit: 60 });
    expect(Object.keys(verdict.context)).toEqual(['retry_after', 'limit']);
  });

  it('keeps a window that outlasts the ban', async () => {
    const verdict = await banAndAnnounce(
      bans,
      visitor,
      Verdict.challenge(Reason.DailyLimit, { context: { retry_after: 80_000 } }),
    );

    expect(verdict.context['retry_after']).toBe(80_000);
  });

  it.each([
    ['allow', () => Verdict.allow()],
    ['deny', () => Verdict.deny(Reason.IpDenied)],
    ['queue', () => Verdict.queue()],
  ])('ignores verdicts that are not challenges (%s)', async (_name, make) => {
    const verdict = make();

    expect(await banAndAnnounce(bans, visitor, verdict)).toBe(verdict);
    expect(await rules.count()).toBe(0);
  });

  it('keeps a rule the visitor already has', async () => {
    const now = clock.now();
    const existing = new Rule('192.0.2.1', RuleType.TemporaryDeny, Reason.MinutelyLimit, now, later(now, 60), 4);
    await rules.save(existing);
    clock.advance(10);

    const verdict = Verdict.challenge(Reason.HourlyLimit, { context: { retry_after: 30 } });

    expect(await banAndAnnounce(bans, visitor, verdict)).toBe(verdict);
    expect(await rules.find('192.0.2.1')).toEqual(existing);
  });

  it('does not look the visitor up again when a stored rule challenged them', async () => {
    const touched: string[] = [];
    const unused = new Proxy({} as RuleRepository, {
      get: (_target, name) => () => {
        touched.push(String(name));

        return Promise.resolve(null);
      },
    });
    const stored = new TemporaryBans(unused, clock, 600);

    await banAndAnnounce(
      stored,
      visitor,
      Verdict.challenge(Reason.MinutelyLimit, {
        detail: 'rule list',
        context: { [RuleListRule.STORED_RULE]: RuleType.TemporaryDeny },
      }),
    );

    expect(touched).toEqual([]);
  });

  it('replaces an expired rule', async () => {
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 60)));
    clock.advance(60);

    await banAndAnnounce(bans, visitor, Verdict.challenge(Reason.HourlyLimit));

    expect((await rules.find('192.0.2.1'))?.reason).toBe(Reason.HourlyLimit);
  });

  it('rejects a ban shorter than a second', () => {
    expect(() => new TemporaryBans(rules, clock, 0)).toThrow(
      new InvalidArgumentError('A temporary ban must last at least one second, 0 given.'),
    );
  });

  // Through the Firewall's settle() (a stand-in until stage 4 ports Firewall).
  it('keeps a visitor who tripped a filter challenged, then bans them for good when they hammer on', async () => {
    const firewall = new SettlingFirewall(
      new InspectionPipeline([
        new RuleListRule(rules, clock, new Escalation({ attempts: 10, within: 5, resetAfter: 1800 })),
        new FrequencyFilter(new InMemoryCounterStore(clock), clock, { perSecond: 2 }),
      ]),
      { temporaryBans: bans },
    );

    expect((await firewall.inspect(visitor)).action).toBe(Action.Allow);
    expect((await firewall.inspect(visitor)).action).toBe(Action.Allow);

    const challenged = await firewall.inspect(visitor);

    expect(challenged.action).toBe(Action.Challenge);
    expect(challenged.context['retry_after']).toBe(600);
    expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.TemporaryDeny);

    // The second window has closed, but the ban keeps the challenge.
    clock.advance(1);
    const kept = await firewall.inspect(visitor);

    expect(kept.reason).toBe(Reason.SecondlyLimit);
    expect(kept.context['retry_after']).toBe(599);

    for (let i = 2; i < 10; i++) {
      expect((await firewall.inspect(visitor)).action).toBe(Action.Challenge);
    }

    const denied = await firewall.inspect(visitor);

    expect(denied.action).toBe(Action.Deny);
    expect(denied.reason).toBe(Reason.SecondlyLimit);
    expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.Deny);
  });
});

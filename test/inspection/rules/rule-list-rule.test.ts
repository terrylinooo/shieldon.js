import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Timestamp } from '../../../src/clock/timestamp.js';
import type { RuleRepository } from '../../../src/contracts/rule-repository.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { RuleType } from '../../../src/enums/rule-type.js';
import { RuleListRule } from '../../../src/inspection/rules/rule-list-rule.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { Escalation } from '../../../src/rules/escalation.js';
import { Rule } from '../../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../../src/storage/in-memory-rule-repository.js';

function later(now: Date, seconds: number): Date {
  return new Date(now.getTime() + seconds * 1000);
}

let clock: FrozenClock;
let rules: InMemoryRuleRepository;
let stage: RuleListRule;
let visitor: Visitor;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  rules = new InMemoryRuleRepository(clock);
  stage = new RuleListRule(rules, clock, new Escalation({ attempts: 3, within: 5, resetAfter: 1800 }));
  visitor = new Visitor('192.0.2.1');
});

describe('RuleListRule', () => {
  it('passes a visitor without a rule on', async () => {
    expect(await stage.inspect(visitor)).toBeNull();
  });

  it('allows a visitor with an allow rule', async () => {
    await rules.save(Rule.allow('192.0.2.1', clock.now()));

    expect(await stage.inspect(visitor)).toMatchObject({ action: Action.Allow, reason: Reason.IpAllowed });
  });

  it('denies a banned visitor, with the time left when the ban expires', async () => {
    const now = clock.now();
    await rules.save(Rule.deny('192.0.2.1', Reason.ManualBan, now, later(now, 600)));

    const verdict = await stage.inspect(visitor);

    expect(verdict).toMatchObject({ action: Action.Deny, reason: Reason.ManualBan });
    expect(verdict?.context).toStrictEqual({ retry_after: 600, stored_rule: 'deny' });
    expect(Object.keys(verdict?.context ?? {})).toEqual(['retry_after', 'stored_rule']);

    await rules.save(Rule.deny('192.0.2.1', Reason.ManualBan, now));

    expect((await stage.inspect(visitor))?.context).toStrictEqual({ stored_rule: 'deny' });
  });

  it('matches the visitor by canonical address', async () => {
    await rules.save(Rule.deny('2001:db8::1', Reason.ManualBan, clock.now()));

    expect((await stage.inspect(new Visitor('2001:DB8:0::1')))?.action).toBe(Action.Deny);
  });

  it('challenges a temporarily banned visitor for the stored reason', async () => {
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 3600)));
    clock.advance(100);

    const verdict = await stage.inspect(visitor);

    expect(verdict).toMatchObject({ action: Action.Challenge, reason: Reason.MinutelyLimit });
    expect(verdict?.context).toStrictEqual({ retry_after: 3500, stored_rule: 'temporary_deny' });
  });

  it('ignores an expired rule', async () => {
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 60)));
    clock.advance(60);

    expect(await stage.inspect(visitor)).toBeNull();
  });

  it('escalates a temporary ban to a permanent one after rapid attempts', async () => {
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 3600)));

    expect((await stage.inspect(visitor))?.action).toBe(Action.Challenge);

    clock.advance(5);
    expect((await stage.inspect(visitor))?.action).toBe(Action.Challenge);

    clock.advance(5);
    const verdict = await stage.inspect(visitor);

    expect(verdict).toMatchObject({
      action: Action.Deny,
      reason: Reason.MinutelyLimit,
      detail: 'rule list, escalated after 3 attempts',
    });
    expect(verdict?.context).toStrictEqual({ stored_rule: 'deny', escalated_after: 3 });
    expect(await rules.find('192.0.2.1')).toMatchObject({
      type: RuleType.Deny,
      expiresAt: null,
      attempts: 0,
      lastAttemptAt: clock.now(),
    });

    // A day later the ban still holds; the temporary one would have expired.
    clock.advance(86400);
    expect((await stage.inspect(visitor))?.action).toBe(Action.Deny);
  });

  it('does not escalate a visitor who waits between attempts', async () => {
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 3600)));

    for (let i = 0; i < 10; i++) {
      clock.advance(6);
      expect((await stage.inspect(visitor))?.action).toBe(Action.Challenge);
    }

    expect((await rules.find('192.0.2.1'))?.attempts).toBe(0);
  });

  it('never escalates without an escalation policy, the default as in 2.x', async () => {
    const plain = new RuleListRule(rules, clock);
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 3600)));

    for (let i = 0; i < 20; i++) {
      expect((await plain.inspect(visitor))?.action).toBe(Action.Challenge);
    }

    expect((await rules.find('192.0.2.1'))?.lastAttemptAt).toBeNull();
  });

  it('leaves a rule replaced while the attempt was recorded as it is', async () => {
    // An admin allows the address between find() and the escalation.
    const inner = rules;
    const racing: RuleRepository = {
      find: (ip) => inner.find(ip),
      save: (rule) => inner.save(rule),
      delete: (ip, ...types) => inner.delete(ip, ...types),
      recordAttempt: async (ip, within, resetAfter) => {
        const attempts = await inner.recordAttempt(ip, within, resetAfter);
        await inner.save(Rule.allow(ip, Timestamp.at(1_700_000_000)));

        return attempts;
      },
      escalate: (ip) => inner.escalate(ip),
      lift: (ip) => inner.lift(ip),
      list: (type, limit, offset) => inner.list(type, limit, offset),
      count: (type) => inner.count(type),
      edgeBans: (manual, limit, after) => inner.edgeBans(manual, limit, after),
      countEdgeBans: () => inner.countEdgeBans(),
      prune: (cutoff) => inner.prune(cutoff),
    };
    const racingStage = new RuleListRule(racing, clock, new Escalation({ attempts: 1, within: 5, resetAfter: 1800 }));
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, later(now, 3600)));

    expect((await racingStage.inspect(visitor))?.action).toBe(Action.Challenge);
    expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.Allow);
  });
});

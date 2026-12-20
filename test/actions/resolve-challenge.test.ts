import { beforeEach, describe, expect, it } from 'vitest';
import { ResolveChallenge } from '../../src/actions/resolve-challenge.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Action } from '../../src/enums/action.js';
import { ChallengeOutcome } from '../../src/enums/challenge-outcome.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { CaptchaPassed } from '../../src/events/captcha-passed.js';
import { Firewall } from '../../src/firewall.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';
import { TemporaryBans } from '../../src/rules/temporary-bans.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeCaptcha } from '../fakes/fake-captcha.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('ResolveChallenge', () => {
  let clock: FrozenClock;
  let rules: InMemoryRuleRepository;
  let pipeline: InspectionPipeline;
  let firewall: Firewall;
  let events: RecordingDispatcher;
  let resolve: ResolveChallenge;
  let captcha: FakeCaptcha;
  let visitor: Visitor;

  const later = (seconds: number): Date => new Date(clock.now().getTime() + seconds * 1000);

  beforeEach(() => {
    clock = new FrozenClock(1_728_000_000);
    rules = new InMemoryRuleRepository(clock);
    pipeline = new InspectionPipeline([
      new RuleListRule(rules, clock),
      new FrequencyFilter(new InMemoryCounterStore(clock), clock, { perMinute: 2 }),
    ]);
    firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
    events = new RecordingDispatcher();
    resolve = new ResolveChallenge(rules, pipeline, events);
    captcha = new FakeCaptcha();
    visitor = new Visitor('192.0.2.1');
  });

  it('lifts the temporary ban of a visitor who passes, and lets the next request through', async () => {
    const verdicts: Action[] = [];

    for (let i = 0; i < 4; i++) {
      verdicts.push((await firewall.inspect(visitor)).action);
    }

    expect(verdicts).toEqual([Action.Allow, Action.Allow, Action.Challenge, Action.Challenge]);
    expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.TemporaryDeny);

    expect(await resolve.run(visitor, captcha, { answer: 'human' })).toBe(ChallengeOutcome.Passed);
    expect(await rules.find('192.0.2.1')).toBeNull();
    // Still inside the minute that tripped: the counts started over.
    expect((await firewall.inspect(visitor)).action).toBe(Action.Allow);
    expect((await firewall.inspect(visitor)).action).toBe(Action.Allow);
    expect((await firewall.inspect(visitor)).action).toBe(Action.Challenge);
    expect(events.events).toEqual([new CaptchaPassed(visitor, true)]);
  });

  it('keeps the ban when the answer is wrong', async () => {
    const ban = Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, clock.now(), later(3600));

    await rules.save(ban);

    expect(await resolve.run(visitor, captcha, { answer: 'bot' })).toBe(ChallengeOutcome.Failed);
    expect(await rules.find('192.0.2.1')).toEqual(ban);
    expect((await firewall.inspect(visitor)).action).toBe(Action.Challenge);
    expect(events.events).toEqual([]);
  });

  it('never lifts a permanent ban, and does not ask the CAPTCHA', async () => {
    const ban = Rule.deny('192.0.2.1', Reason.ManualBan, clock.now());

    await rules.save(ban);

    expect(await resolve.run(visitor, captcha, { answer: 'human' })).toBe(ChallengeOutcome.Denied);
    expect(captcha.verified).toBe(0);
    expect(await rules.find('192.0.2.1')).toEqual(ban);
  });

  it('resets the counts of a visitor challenged by a filter alone', async () => {
    const plain = new Firewall(pipeline);

    for (let i = 0; i < 3; i++) {
      await plain.inspect(visitor);
    }

    expect(await resolve.run(visitor, captcha, { answer: 'human' })).toBe(ChallengeOutcome.Passed);
    expect((await plain.inspect(visitor)).action).toBe(Action.Allow);
    expect(events.events).toEqual([new CaptchaPassed(visitor, false)]);
  });

  it('leaves other visitors alone', async () => {
    const other = Rule.temporaryDeny('192.0.2.2', Reason.MinutelyLimit, clock.now(), later(60));

    await rules.save(other);
    await resolve.run(visitor, captcha, { answer: 'human' });

    expect(await rules.find('192.0.2.2')).toEqual(other);
  });

  it('works without an event dispatcher', async () => {
    expect(await new ResolveChallenge(rules, pipeline).run(visitor, captcha, { answer: 'human' })).toBe(
      ChallengeOutcome.Passed,
    );
  });

  it('dispatches a frozen event', () => {
    expect(Object.isFrozen(new CaptchaPassed(visitor, true))).toBe(true);
  });
});

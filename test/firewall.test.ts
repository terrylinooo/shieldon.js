import { describe, expect, it } from 'vitest';
import { FrozenClock } from '../src/clock/frozen-clock.js';
import { Action } from '../src/enums/action.js';
import { Reason } from '../src/enums/reason.js';
import { BanEscalated } from '../src/events/ban-escalated.js';
import { IpBanned } from '../src/events/ip-banned.js';
import { VisitorBlocked } from '../src/events/visitor-blocked.js';
import { Firewall } from '../src/firewall.js';
import { InspectionPipeline } from '../src/inspection/inspection-pipeline.js';
import type { Resettable } from '../src/inspection/resettable.js';
import { RuleListRule } from '../src/inspection/rules/rule-list-rule.js';
import type { Stage } from '../src/inspection/stage.js';
import { Verdict } from '../src/inspection/verdict.js';
import { Visitor } from '../src/inspection/visitor.js';
import { Escalation } from '../src/rules/escalation.js';
import { Rule } from '../src/rules/rule.js';
import { TemporaryBans } from '../src/rules/temporary-bans.js';
import { InMemoryRuleRepository } from '../src/storage/in-memory-rule-repository.js';
import { RecordingDispatcher } from './fakes/recording-dispatcher.js';

/** A stage that gives `verdict`, and writes `name` in `log` when it runs. */
function stage(verdict: Verdict | null, log: string[] = [], name = ''): Stage {
  return {
    inspect(): Verdict | null {
      log.push(name);

      return verdict;
    },
  };
}

describe('Firewall', () => {
  it('allows a visitor when no stage objects', async () => {
    const verdict = await new Firewall(new InspectionPipeline([stage(null), stage(null)])).inspect(
      new Visitor('203.0.113.7'),
    );

    expect(verdict.action).toBe(Action.Allow);
  });

  it('stops at the first stage that returns a verdict', async () => {
    const log: string[] = [];
    const pipeline = new InspectionPipeline([
      stage(null, log, 'first'),
      stage(Verdict.deny(Reason.IpDenied), log, 'second'),
      stage(Verdict.allow(), log, 'third'),
    ]);

    const verdict = await pipeline.inspect(new Visitor('203.0.113.7'));

    expect(verdict.action).toBe(Action.Deny);
    expect(verdict.reason).toBe(Reason.IpDenied);
    expect(log).toEqual(['first', 'second']);
  });

  it('lets an allowlist stage short-circuit later stages', async () => {
    const log: string[] = [];
    const pipeline = new InspectionPipeline([
      stage(Verdict.allow(Reason.IpAllowed), log, 'allowlist'),
      stage(Verdict.deny(Reason.SecondlyLimit), log, 'rate'),
    ]);

    expect((await pipeline.inspect(new Visitor('203.0.113.7'))).reason).toBe(Reason.IpAllowed);
    expect(log).toEqual(['allowlist']);
  });

  it('dispatches VisitorBlocked only for blocking verdicts', async () => {
    const events = new RecordingDispatcher();
    const visitor = new Visitor('203.0.113.7');

    await new Firewall(new InspectionPipeline([stage(null)]), { events }).inspect(visitor);
    expect(events.events).toEqual([]);

    await new Firewall(new InspectionPipeline([stage(Verdict.queue())]), { events }).inspect(visitor);
    expect(events.events).toHaveLength(1);
    expect(events.events[0]).toBeInstanceOf(VisitorBlocked);
    expect((events.events[0] as VisitorBlocked).visitor).toBe(visitor);
  });

  it('resets only the stages that keep counts', async () => {
    const reset: string[] = [];
    const resettable: Stage & Resettable = {
      inspect: () => null,
      reset(visitor: Visitor): Promise<void> {
        reset.push(visitor.ip);

        return Promise.resolve();
      },
    };

    await new InspectionPipeline([stage(null), resettable]).reset(new Visitor('203.0.113.7'));

    expect(reset).toEqual(['203.0.113.7']);
  });

  it('shows visitors only the whitelisted context keys', () => {
    const verdict = Verdict.challenge(Reason.MinutelyLimit, {
      detail: 'internal note',
      context: { limit: 60, period: 60, retry_after: 42, [RuleListRule.STORED_RULE]: 'temporary_deny' },
    });

    expect(verdict.visibleContext()).toEqual({ retry_after: 42 });
    expect(Verdict.queue(undefined, { position: 3, limit: 10 }).visibleContext()).toEqual({ position: 3 });
  });

  it("returns and dispatches the verdict with the temporary ban's length", async () => {
    const clock = new FrozenClock(1_700_000_000);
    const events = new RecordingDispatcher();
    const firewall = new Firewall(
      new InspectionPipeline([stage(Verdict.challenge(Reason.MinutelyLimit, { context: { retry_after: 40 } }))]),
      { events, temporaryBans: new TemporaryBans(new InMemoryRuleRepository(clock), clock, 3600) },
    );

    const verdict = await firewall.inspect(new Visitor('203.0.113.7'));

    expect(verdict.visibleContext()).toEqual({ retry_after: 3600 });
    expect((events.events[1] as VisitorBlocked).verdict).toBe(verdict);
  });

  it('announces a new temporary ban, then the blocked visitor, with the time of the request', async () => {
    const clock = new FrozenClock(1_700_000_000);
    const rules = new InMemoryRuleRepository(clock);
    const events = new RecordingDispatcher();
    const visitor = new Visitor('203.0.113.7');
    const firewall = new Firewall(
      new InspectionPipeline([new RuleListRule(rules, clock), stage(Verdict.challenge(Reason.MinutelyLimit))]),
      { events, temporaryBans: new TemporaryBans(rules, clock, 600), clock },
    );

    await firewall.inspect(visitor);

    expect(events.events).toHaveLength(2);
    expect(events.events[0]).toBeInstanceOf(IpBanned);
    expect((events.events[0] as IpBanned).manual).toBe(false);
    expect((events.events[0] as IpBanned).rule).toEqual(await rules.find('203.0.113.7'));
    expect(events.events[1]).toBeInstanceOf(VisitorBlocked);
    expect((events.events[1] as VisitorBlocked).verdict.context['retry_after']).toBe(600);
    expect((events.events[1] as VisitorBlocked).occurredAt).toEqual(clock.now());

    // The stored ban challenges the next request; no second ban is announced.
    await firewall.inspect(visitor);

    expect(events.events).toHaveLength(3);
    expect(events.events[2]).toBeInstanceOf(VisitorBlocked);
  });

  it('announces a ban that escalated', async () => {
    const clock = new FrozenClock(1_700_000_000);
    const rules = new InMemoryRuleRepository(clock);
    const events = new RecordingDispatcher();
    const visitor = new Visitor('203.0.113.7');
    const now = clock.now();
    await rules.save(Rule.temporaryDeny('203.0.113.7', Reason.HourlyLimit, now, new Date(now.getTime() + 600 * 1000)));
    const firewall = new Firewall(
      new InspectionPipeline([new RuleListRule(rules, clock, new Escalation({ attempts: 2 }))]),
      { events, temporaryBans: null, clock },
    );

    await firewall.inspect(visitor);
    clock.advance(1);
    const verdict = await firewall.inspect(visitor);

    const escalated = events.events.filter((event): event is BanEscalated => event instanceof BanEscalated);

    expect(verdict.action).toBe(Action.Deny);
    expect(escalated).toHaveLength(1);
    expect(escalated[0]?.visitor).toBe(visitor);
    expect(escalated[0]?.reason).toBe(Reason.HourlyLimit);
    expect(escalated[0]?.attempts).toBe(2);
    expect(escalated[0]?.occurredAt).toEqual(clock.now());
    expect(verdict.visibleContext()).toEqual({});
  });

  it("takes a second look with one stage alone at an undecided verdict, stored and dispatched as the pipeline's is", async () => {
    const log: string[] = [];
    const events = new RecordingDispatcher();
    const firewall = new Firewall(new InspectionPipeline([stage(null, log, 'pipeline')]), { events });
    const visitor = new Visitor('203.0.113.7');
    const previous = await firewall.inspect(visitor);

    expect(previous.undecided).toBe(true);
    expect((await firewall.inspectWith(stage(null, log, 'again'), visitor, previous)).undecided).toBe(true);
    expect(events.events).toEqual([]);

    const verdict = await firewall.inspectWith(stage(Verdict.deny(Reason.ScanProbe), log, 'again'), visitor, previous);

    expect(verdict.reason).toBe(Reason.ScanProbe);
    expect(log).toEqual(['pipeline', 'again', 'again']);
    expect(events.events).toHaveLength(1);
    expect(events.events[0]).toBeInstanceOf(VisitorBlocked);
  });

  it.each<[string, Verdict]>([
    ['an allow without a reason', Verdict.allow()],
    ['an allow list', Verdict.allow(Reason.IpAllowed)],
    ['a deny', Verdict.deny(Reason.IpDenied)],
  ])('never overrides a verdict a stage gave, an allow without a reason included (%s)', async (_name, previous) => {
    const log: string[] = [];
    const events = new RecordingDispatcher();
    const firewall = new Firewall(new InspectionPipeline([]), { events });

    expect(
      await firewall.inspectWith(
        stage(Verdict.deny(Reason.ScanProbe), log, 'again'),
        new Visitor('203.0.113.7'),
        previous,
      ),
    ).toBe(previous);
    expect(log).toEqual([]);
    expect(events.events).toEqual([]);
  });

  it("tells the pipeline's undecided allow from a stage's", async () => {
    expect((await new InspectionPipeline([stage(null)]).inspect(new Visitor('203.0.113.7'))).undecided).toBe(true);
    expect((await new InspectionPipeline([stage(Verdict.allow())]).inspect(new Visitor('203.0.113.7'))).undecided).toBe(
      false,
    );
    expect(Verdict.undecided().withContext({ x: 1 }).undecided).toBe(true);
  });

  it('reads the time of a blocked request only when there are events to dispatch, from the system clock by default', async () => {
    const before = Date.now();
    const events = new RecordingDispatcher();
    const visitor = new Visitor('203.0.113.7');

    expect(
      (await new Firewall(new InspectionPipeline([stage(Verdict.deny(Reason.IpDenied))])).inspect(visitor)).action,
    ).toBe(Action.Deny);

    await new Firewall(new InspectionPipeline([stage(Verdict.deny(Reason.IpDenied))]), { events }).inspect(visitor);

    const blocked = events.events[0] as VisitorBlocked;

    expect(blocked.occurredAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(blocked.occurredAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(Object.isFrozen(blocked)).toBe(true);
  });

  it('awaits each event before the next', async () => {
    const order: string[] = [];
    const clock = new FrozenClock(1_700_000_000);
    const firewall = new Firewall(new InspectionPipeline([stage(Verdict.challenge(Reason.MinutelyLimit))]), {
      events: {
        async dispatch<T extends object>(event: T): Promise<T> {
          await new Promise((resolve) => setTimeout(resolve, event instanceof IpBanned ? 5 : 0));
          order.push(event.constructor.name);

          return event;
        },
      },
      temporaryBans: new TemporaryBans(new InMemoryRuleRepository(clock), clock, 600),
      clock,
    });

    await firewall.inspect(new Visitor('203.0.113.7'));

    expect(order).toEqual(['IpBanned', 'VisitorBlocked']);
  });

  it('refuses a stage of a second look that answers with no verdict', async () => {
    const firewall = new Firewall(new InspectionPipeline([]));

    await expect(
      firewall.inspectWith(
        { inspect: () => 'deny' as unknown as Verdict },
        new Visitor('203.0.113.7'),
        Verdict.undecided(),
      ),
    ).rejects.toThrow(TypeError);
  });

  it('keeps a copy of the time of the event', () => {
    const at = new Date(1_700_000_000_000);
    const visitor = new Visitor('203.0.113.7');
    const blocked = new VisitorBlocked(visitor, Verdict.deny(Reason.IpDenied), at);
    const escalated = new BanEscalated(visitor, Reason.HourlyLimit, 3, at);

    at.setTime(0);

    expect(blocked.occurredAt.getTime()).toBe(1_700_000_000_000);
    expect(escalated.occurredAt.getTime()).toBe(1_700_000_000_000);
  });

  it('lets no listener change the time of the event for the next one', () => {
    const visitor = new Visitor('203.0.113.7');
    const blocked = new VisitorBlocked(visitor, Verdict.deny(Reason.IpDenied), new Date(1_700_000_000_000));
    const escalated = new BanEscalated(visitor, Reason.HourlyLimit, 3, new Date(1_700_000_000_000));

    blocked.occurredAt.setTime(0);
    escalated.occurredAt.setTime(0);

    expect(blocked.occurredAt.getTime()).toBe(1_700_000_000_000);
    expect(escalated.occurredAt.getTime()).toBe(1_700_000_000_000);
    expect(blocked.occurredAt).not.toBe(blocked.occurredAt);
  });

  it('reads the clock once for a blocked request with events, and never otherwise', async () => {
    let reads = 0;
    const clock = {
      now(): Date {
        reads++;

        return new Date(1_700_000_000_000);
      },
    };
    const visitor = new Visitor('203.0.113.7');
    const events = new RecordingDispatcher();

    await new Firewall(new InspectionPipeline([stage(Verdict.allow())]), { events, clock }).inspect(visitor);
    await new Firewall(new InspectionPipeline([stage(null)]), { events, clock }).inspect(visitor);
    expect(reads).toBe(0);

    await new Firewall(new InspectionPipeline([stage(Verdict.deny(Reason.IpDenied))]), { clock }).inspect(visitor);
    expect(reads).toBe(0);

    await new Firewall(new InspectionPipeline([stage(Verdict.deny(Reason.IpDenied))]), { events, clock }).inspect(
      visitor,
    );
    expect(reads).toBe(1);
    expect(events.events).toHaveLength(1);
  });
});

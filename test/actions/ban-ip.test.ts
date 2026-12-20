import { beforeEach, describe, expect, it } from 'vitest';
import { BanIp } from '../../src/actions/ban-ip.js';
import { UnbanIp } from '../../src/actions/unban-ip.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { IpBanned } from '../../src/events/ip-banned.js';
import { IpUnbanned } from '../../src/events/ip-unbanned.js';
import { Firewall } from '../../src/firewall.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('BanIp and UnbanIp', () => {
  let clock: FrozenClock;
  let rules: InMemoryRuleRepository;
  let events: RecordingDispatcher;
  let ban: BanIp;
  let unban: UnbanIp;
  let firewall: Firewall;

  beforeEach(() => {
    clock = new FrozenClock(1_728_000_000);
    rules = new InMemoryRuleRepository(clock);
    events = new RecordingDispatcher();
    ban = new BanIp(rules, clock, events);
    unban = new UnbanIp(rules, events);
    firewall = new Firewall(new InspectionPipeline([new RuleListRule(rules, clock)]));
  });

  it('bans an address for good, so the firewall refuses it', async () => {
    const rule = await ban.run('2001:DB8::1');

    expect(rule.ip).toBe('2001:db8::1');
    expect(rule.type).toBe(RuleType.Deny);
    expect(rule.reason).toBe(Reason.ManualBan);
    expect(rule.expiresAt).toBeNull();
    expect(await rules.find('2001:db8::1')).toEqual(rule);
    expect((await firewall.inspect(new Visitor('2001:db8::1'))).action).toBe(Action.Deny);
    expect(events.events).toEqual([new IpBanned(rule, true)]);
  });

  it('bans an address for a while', async () => {
    const rule = await ban.run('192.0.2.1', 600);

    expect(rule.expiresAt).toEqual(new Date((1_728_000_000 + 600) * 1000));

    clock.advance(600);

    expect((await firewall.inspect(new Visitor('192.0.2.1'))).action).toBe(Action.Allow);
  });

  it('replaces an allow rule', async () => {
    await rules.save(Rule.allow('192.0.2.1', clock.now()));

    await ban.run('192.0.2.1');

    expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.Deny);
  });

  it.each<[string, number | null]>([
    ['not-an-ip', null],
    ['192.0.2.0/24', null],
    ['192.0.2.1', 0],
    ['192.0.2.1', BanIp.MAX_SECONDS + 1],
    ['192.0.2.1', Number.MAX_SAFE_INTEGER],
    ['192.0.2.1', Number.NaN],
  ])('refuses an invalid address or length (%s, %s)', async (ip, seconds) => {
    await expect(ban.run(ip, seconds)).rejects.toThrow(InvalidArgumentError);
    expect(await rules.count()).toBe(0);
  });

  it('refuses an invalid address or length', async () => {
    await expect(ban.run('192.0.2.1', 0)).rejects.toThrow(
      'A ban must last between 1 and 3153600000 seconds (leave the duration out for a permanent ban), 0 given.',
    );
  });

  it.each(['temporary', 'permanent'])('lifts a manual or automatic ban (%s)', async (type) => {
    const now = clock.now();
    const banned =
      type === 'temporary'
        ? Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, now, new Date(now.getTime() + 60_000))
        : Rule.deny('192.0.2.1', Reason.ManualBan, now);
    await rules.save(banned);

    expect(await unban.run('192.0.2.1')).toEqual(banned);
    expect(await rules.find('192.0.2.1')).toBeNull();
    expect((await firewall.inspect(new Visitor('192.0.2.1'))).action).toBe(Action.Allow);
    expect(events.events).toEqual([new IpUnbanned(banned)]);
  });

  it('lifts a manual or automatic ban', async () => {
    // Without a dispatcher, nothing is announced.
    await new BanIp(rules, clock).run('192.0.2.1');

    expect(await new UnbanIp(rules).run('192.0.2.1')).not.toBeNull();
    expect(events.events).toEqual([]);
  });

  it('leaves an allow rule and an address without a ban alone', async () => {
    const allow = Rule.allow('192.0.2.1', clock.now());
    await rules.save(allow);

    expect(await unban.run('192.0.2.1')).toBeNull();
    expect(await unban.run('192.0.2.2')).toBeNull();
    expect(await rules.find('192.0.2.1')).toEqual(allow);
    expect(events.events).toEqual([]);
  });

  it('finds the ban under any spelling of the address', async () => {
    await ban.run('2001:db8::1');

    expect(await unban.run('2001:0DB8:0:0::1')).not.toBeNull();
  });

  it('refuses an invalid address to unban', async () => {
    await expect(unban.run('nope')).rejects.toThrow(InvalidArgumentError);
  });
});

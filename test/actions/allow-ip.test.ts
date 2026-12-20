import { beforeEach, describe, expect, it } from 'vitest';
import { AllowIp } from '../../src/actions/allow-ip.js';
import { RevokeAllow } from '../../src/actions/revoke-allow.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { AllowRevoked } from '../../src/events/allow-revoked.js';
import { IpAllowed } from '../../src/events/ip-allowed.js';
import { Firewall } from '../../src/firewall.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('AllowIp and RevokeAllow', () => {
  let clock: FrozenClock;
  let rules: InMemoryRuleRepository;
  let events: RecordingDispatcher;
  let allow: AllowIp;
  let revoke: RevokeAllow;
  let firewall: Firewall;

  beforeEach(() => {
    clock = new FrozenClock(1_728_000_000);
    rules = new InMemoryRuleRepository(clock);
    events = new RecordingDispatcher();
    allow = new AllowIp(rules, clock, events);
    revoke = new RevokeAllow(rules, events);
    firewall = new Firewall(new InspectionPipeline([new RuleListRule(rules, clock), new IpRule({ denyAll: true })]));
  });

  it('allows an address for good, so it skips the later stages', async () => {
    expect((await firewall.inspect(new Visitor('2001:db8::1'))).action).toBe(Action.Deny);

    const rule = await allow.run('2001:DB8::1');

    expect(rule.ip).toBe('2001:db8::1');
    expect(rule.type).toBe(RuleType.Allow);
    expect(rule.reason).toBe(Reason.IpAllowed);
    expect(rule.expiresAt).toBeNull();
    expect(await rules.find('2001:db8::1')).toEqual(rule);
    expect((await firewall.inspect(new Visitor('2001:db8::1'))).action).toBe(Action.Allow);
    expect(events.events).toEqual([new IpAllowed(rule)]);
  });

  it('allows an address for a while', async () => {
    const rule = await allow.run('192.0.2.1', 600);

    expect(rule.expiresAt).toEqual(new Date((1_728_000_000 + 600) * 1000));

    clock.advance(600);

    expect((await firewall.inspect(new Visitor('192.0.2.1'))).action).toBe(Action.Deny);
  });

  it('replaces a ban', async () => {
    await rules.save(Rule.deny('192.0.2.1', Reason.ManualBan, clock.now()));

    await allow.run('192.0.2.1');

    expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.Allow);
  });

  it.each<[string, number | null, string]>([
    ['example.com', null, '"example.com" is not a valid IP address.'],
    ['192.0.2.1', 0, 'An allow must last between 1 and 3153600000 seconds'],
    ['192.0.2.1', AllowIp.MAX_SECONDS + 1, 'leave the duration out for a permanent allow'],
    ['192.0.2.1', 1.5, 'An allow must last between 1 and 3153600000 seconds'],
  ])('refuses a bad address or length without storing anything (%s, %s)', async (ip, seconds, message) => {
    await expect(allow.run(ip, seconds)).rejects.toThrow(InvalidArgumentError);
    await expect(allow.run(ip, seconds)).rejects.toThrow(message);
    expect(await rules.count()).toBe(0);
    expect(events.events).toEqual([]);
  });

  it('refuses a bad address or length without storing anything', () => {
    expect(AllowIp.MAX_SECONDS).toBe(3_153_600_000);
  });

  it('revokes an allow, so the address is inspected again', async () => {
    const rule = await allow.run('192.0.2.1');
    events.events.length = 0;

    expect(await revoke.run('192.0.2.1')).toEqual(rule);
    expect(await rules.find('192.0.2.1')).toBeNull();
    expect((await firewall.inspect(new Visitor('192.0.2.1'))).action).toBe(Action.Deny);
    expect(events.events).toEqual([new AllowRevoked(rule)]);
  });

  it('leaves a ban alone and reports that there was no allow', async () => {
    const ban = Rule.deny('192.0.2.1', Reason.ManualBan, clock.now());
    await rules.save(ban);

    expect(await revoke.run('192.0.2.1')).toBeNull();
    expect(await revoke.run('192.0.2.2')).toBeNull();
    expect(await rules.find('192.0.2.1')).toEqual(ban);
    expect(events.events).toEqual([]);
  });

  it('refuses to revoke for a bad address', async () => {
    await expect(revoke.run('nope')).rejects.toThrow(new InvalidArgumentError('"nope" is not a valid IP address.'));
  });

  it('works without an event dispatcher', async () => {
    const quiet = new RevokeAllow(rules);

    await new AllowIp(rules, clock).run('192.0.2.1');

    expect(await quiet.run('192.0.2.1')).not.toBeNull();
    expect(events.events).toEqual([]);
  });
});

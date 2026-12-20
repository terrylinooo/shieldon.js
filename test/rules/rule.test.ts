import { describe, expect, it } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Escalation } from '../../src/rules/escalation.js';
import { Rule } from '../../src/rules/rule.js';

describe('Rule', () => {
  it('keeps the address in canonical form and times to the second', () => {
    const rule = new Rule(
      '2001:DB8:0:0::1',
      RuleType.Deny,
      Reason.ManualBan,
      new Date('2026-01-01T10:00:00.750+08:00'),
    );

    expect(rule.ip).toBe('2001:db8::1');
    expect(rule.createdAt).toEqual(Timestamp.at(Timestamp.of(new Date('2026-01-01T02:00:00Z'))));
    expect(Rule.allow('::ffff:192.0.2.1', Timestamp.at(0)).ip).toBe('192.0.2.1');
  });

  it('rejects an invalid rule', () => {
    expect(() => Rule.allow('example.com', Timestamp.at(0))).toThrow(
      new InvalidArgumentError('"example.com" is not a valid IP address.'),
    );
    expect(() => Rule.temporaryDeny('192.0.2.1', Reason.ManualBan, Timestamp.at(10), Timestamp.at(10))).toThrow(
      new InvalidArgumentError('A rule must expire after it is created.'),
    );
    expect(() => new Rule('192.0.2.1', RuleType.Deny, Reason.ManualBan, Timestamp.at(0), null, -1)).toThrow(
      new InvalidArgumentError('Attempts cannot be negative, -1 given.'),
    );
  });

  it('is active until the second it expires', () => {
    const rule = Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, Timestamp.at(0), Timestamp.at(60));

    expect(rule.isActiveAt(Timestamp.at(59))).toBe(true);
    expect(rule.isActiveAt(Timestamp.at(60))).toBe(false);
    expect(rule.secondsLeft(Timestamp.at(15))).toBe(45);
    expect(rule.secondsLeft(Timestamp.at(90))).toBe(1);
    expect(Rule.deny('192.0.2.1', Reason.ManualBan, Timestamp.at(0)).secondsLeft(Timestamp.at(5))).toBeNull();
  });

  it('escalates to a permanent ban for the same reason', () => {
    const rule = new Rule(
      '192.0.2.1',
      RuleType.TemporaryDeny,
      Reason.DailyLimit,
      Timestamp.at(0),
      Timestamp.at(60),
      9,
      Timestamp.at(20),
    );

    expect(rule.escalated(Timestamp.at(21))).toEqual(
      new Rule('192.0.2.1', RuleType.Deny, Reason.DailyLimit, Timestamp.at(21), null, 0, Timestamp.at(21)),
    );
  });

  it.each([
    [0, 5, 1800],
    [10, 0, 1800],
    [10, 5, 0],
    [10, 60, 30],
  ])('validates escalation settings (%i, %i, %i)', (attempts, within, resetAfter) => {
    expect(() => new Escalation({ attempts, within, resetAfter })).toThrow(InvalidArgumentError);
  });

  it('counts attempts within the window and starts over after it', () => {
    const rule = Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, Timestamp.at(0), Timestamp.at(600));
    const first = rule.afterAttempt(Timestamp.at(3), 5, 1800);
    const second = first.afterAttempt(Timestamp.at(5), 5, 1800);

    expect(first.attempts).toBe(1);
    expect(second.attempts).toBe(2);
    expect(second.afterAttempt(Timestamp.at(1000), 5, 1800).attempts).toBe(2);
    expect(second.afterAttempt(Timestamp.at(5000), 5, 1800).attempts).toBe(0);
    expect(new Escalation().attempts).toBe(10);
  });
});

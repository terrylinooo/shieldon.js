import { describe, expect, it } from 'vitest';
import type { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import type { RuleRepository } from '../../src/contracts/rule-repository.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { enumCases } from '../../src/support/enum.js';

export interface RuleRepositoryFixture {
  rules: RuleRepository;
  clock: FrozenClock;
}

function at(offset = 0): Date {
  return Timestamp.at(1_700_000_000 + offset);
}

/**
 * The tests every RuleRepository passes (PHP ruleRepositoryContract()).
 *
 * `fixture` gives the repository under test and the clock it reads, at
 * 1_700_000_000, set up afresh before each test by the caller.
 */
export function ruleRepositoryContract(fixture: () => RuleRepositoryFixture): void {
  describe('RuleRepository contract', () => {
    it('finds nothing for an unknown address', async () => {
      const { rules } = fixture();

      expect(await rules.find('192.0.2.1')).toBeNull();
      expect(await rules.count()).toBe(0);
      expect(await rules.list()).toEqual([]);
    });

    it('stores and finds a rule exactly as saved', async () => {
      const { rules } = fixture();
      const rule = new Rule('2001:db8::1', RuleType.TemporaryDeny, Reason.MinutelyLimit, at(-10), at(3600), 3, at(-2));
      await rules.save(rule);

      expect(await rules.find('2001:db8::1')).toEqual(rule);
      expect(await rules.find('2001:db8::2')).toBeNull();
    });

    it('stores a rule that never expires', async () => {
      const { rules, clock } = fixture();
      const rule = Rule.deny('192.0.2.1', Reason.ManualBan, at());
      await rules.save(rule);
      clock.advance(10 * 365 * 86400);

      expect(await rules.find('192.0.2.1')).toEqual(rule);
    });

    it('replaces the rule of the same address', async () => {
      const { rules } = fixture();
      await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(), at(60)));
      const allow = Rule.allow('192.0.2.1', at());
      await rules.save(allow);

      expect(await rules.find('192.0.2.1')).toEqual(allow);
      expect(await rules.count()).toBe(1);
    });

    it('treats a rule as gone from the second it expires', async () => {
      const { rules, clock } = fixture();
      await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(), at(60)));
      clock.advance(59);

      expect(await rules.find('192.0.2.1')).not.toBeNull();
      expect(await rules.count()).toBe(1);

      clock.advance(1);

      expect(await rules.find('192.0.2.1')).toBeNull();
      expect(await rules.count()).toBe(0);
      expect(await rules.list()).toEqual([]);
      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(0);
    });

    it('deletes a rule, active or expired, and says whether there was one', async () => {
      const { rules, clock } = fixture();
      await rules.save(Rule.deny('192.0.2.1', Reason.ManualBan, at()));
      await rules.save(Rule.temporaryDeny('192.0.2.2', Reason.MinutelyLimit, at(), at(1)));
      clock.advance(5);

      expect(await rules.delete('192.0.2.1')).toBe(true);
      expect(await rules.delete('192.0.2.2')).toBe(true);
      expect(await rules.delete('192.0.2.1')).toBe(false);
      expect(await rules.find('192.0.2.1')).toBeNull();
    });

    it('deletes a rule only when it is of one of the given types', async () => {
      const { rules } = fixture();
      await rules.save(Rule.deny('192.0.2.1', Reason.ManualBan, at()));
      await rules.save(Rule.allow('192.0.2.2', at()));

      expect(await rules.delete('192.0.2.1', RuleType.Allow)).toBe(false);
      expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.Deny);
      expect(await rules.delete('192.0.2.2', RuleType.Deny, RuleType.TemporaryDeny)).toBe(false);
      expect((await rules.find('192.0.2.2'))?.type).toBe(RuleType.Allow);
      expect(await rules.delete('192.0.2.1', RuleType.Deny, RuleType.TemporaryDeny)).toBe(true);
      expect(await rules.delete('192.0.2.2', RuleType.Allow)).toBe(true);
      expect(await rules.count()).toBe(0);
    });

    it('counts attempts made in quick succession', async () => {
      const { rules, clock } = fixture();
      await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(), at(3600)));

      // The first attempt is measured from the rule's creation.
      clock.advance(5);
      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(1);

      clock.advance(5);
      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(2);

      expect(await rules.find('192.0.2.1')).toMatchObject({ attempts: 2, lastAttemptAt: at(10) });
    });

    it('keeps the count after a pause and resets it after a long one', async () => {
      const { rules, clock } = fixture();
      await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(), at(86400)));
      await rules.recordAttempt('192.0.2.1', 5, 1800);
      await rules.recordAttempt('192.0.2.1', 5, 1800);

      clock.advance(6);
      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(2);

      clock.advance(1800);
      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(2);

      clock.advance(1801);
      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(0);
      expect((await rules.find('192.0.2.1'))?.lastAttemptAt).toEqual(at(3607));
    });

    it('records no attempt without a rule', async () => {
      const { rules } = fixture();

      expect(await rules.recordAttempt('192.0.2.1', 5, 1800)).toBe(0);
      expect(await rules.find('192.0.2.1')).toBeNull();
    });

    it('escalates an active temporary ban to a permanent one', async () => {
      const { rules, clock } = fixture();
      const ban = new Rule('192.0.2.1', RuleType.TemporaryDeny, Reason.MinutelyLimit, at(-10), at(3600), 9, at(-1));
      await rules.save(ban);

      expect(await rules.escalate('192.0.2.1')).toBe(true);
      expect(await rules.find('192.0.2.1')).toEqual(ban.escalated(at()));
      expect(await rules.escalate('192.0.2.1')).toBe(false);

      clock.advance(10 * 365 * 86400);
      expect((await rules.find('192.0.2.1'))?.type).toBe(RuleType.Deny);
    });

    it('escalates nothing but an active temporary ban', async () => {
      const { rules, clock } = fixture();
      const allow = Rule.allow('192.0.2.1', at(-10));
      const deny = Rule.deny('192.0.2.2', Reason.ManualBan, at(-10), at(60));
      const expired = Rule.temporaryDeny('192.0.2.3', Reason.MinutelyLimit, at(-10), at());
      await rules.save(allow);
      await rules.save(deny);
      await rules.save(expired);

      expect(await rules.escalate('192.0.2.1')).toBe(false);
      expect(await rules.escalate('192.0.2.2')).toBe(false);
      expect(await rules.escalate('192.0.2.3')).toBe(false);
      expect(await rules.escalate('192.0.2.4')).toBe(false);
      expect(await rules.find('192.0.2.1')).toEqual(allow);
      expect(await rules.find('192.0.2.2')).toEqual(deny);
      expect(await rules.find('192.0.2.4')).toBeNull();

      clock.advance(-1);
      expect(await rules.find('192.0.2.3')).toEqual(expired);
    });

    it('lifts an active temporary ban and nothing else', async () => {
      const { rules, clock } = fixture();
      await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(-10), at(3600)));
      const allow = Rule.allow('192.0.2.2', at(-10));
      const deny = Rule.deny('192.0.2.3', Reason.ManualBan, at(-10), at(60));
      const expired = Rule.temporaryDeny('192.0.2.4', Reason.MinutelyLimit, at(-10), at());
      await rules.save(allow);
      await rules.save(deny);
      await rules.save(expired);

      expect(await rules.lift('192.0.2.1')).toBe(true);
      expect(await rules.find('192.0.2.1')).toBeNull();
      expect(await rules.lift('192.0.2.1')).toBe(false);
      expect(await rules.lift('192.0.2.2')).toBe(false);
      expect(await rules.lift('192.0.2.3')).toBe(false);
      expect(await rules.lift('192.0.2.4')).toBe(false);
      expect(await rules.lift('192.0.2.5')).toBe(false);
      expect(await rules.find('192.0.2.2')).toEqual(allow);
      expect(await rules.find('192.0.2.3')).toEqual(deny);

      clock.advance(-1);
      expect(await rules.find('192.0.2.4')).toEqual(expired);
    });

    it('lists active rules newest first, then by address', async () => {
      const { rules } = fixture();
      const b = Rule.deny('192.0.2.2', Reason.ManualBan, at(-10));
      const a = Rule.deny('192.0.2.1', Reason.ManualBan, at(-10));
      const newest = Rule.allow('2001:db8::1', at(-5));
      const temporary = Rule.temporaryDeny('192.0.2.3', Reason.HourlyLimit, at(-20), at(60));
      await rules.save(b);
      await rules.save(a);
      await rules.save(newest);
      await rules.save(temporary);
      await rules.save(Rule.temporaryDeny('192.0.2.4', Reason.HourlyLimit, at(-20), at(-1)));

      expect(await rules.list()).toEqual([newest, a, b, temporary]);
      expect(await rules.list(null, 2, 1)).toEqual([a, b]);
      expect(await rules.list(RuleType.Deny)).toEqual([a, b]);
      expect(await rules.list(RuleType.TemporaryDeny)).toEqual([temporary]);
      expect(await rules.count()).toBe(4);
      expect(await rules.count(RuleType.Allow)).toBe(1);
    });

    it('gives the bans the edge gets, manual or for good, newest first, paged by key', async () => {
      const { rules } = fixture();
      const manual = Rule.deny('192.0.2.1', Reason.ManualBan, at(-10), at(60));
      const manualB = Rule.deny('192.0.2.2', Reason.ManualBan, at(-10));
      const older = Rule.deny('192.0.2.3', Reason.ManualBan, at(-30));
      const forGood = Rule.deny('198.51.100.1', Reason.Honeypot, at(-5));

      for (const rule of [
        manual,
        manualB,
        older,
        forGood,
        Rule.deny('198.51.100.2', Reason.Honeypot, at(-1), at(86400)),
        Rule.deny('198.51.100.3', Reason.ManualBan, at(-50), at(-1)),
        Rule.temporaryDeny('198.51.100.4', Reason.HourlyLimit, at(-1), at(60)),
        Rule.allow('198.51.100.5', at(-1)),
      ]) {
        await rules.save(rule);
      }

      expect(await rules.edgeBans(true, 10)).toEqual([manual, manualB, older]);
      expect(await rules.edgeBans(true, 1, manual)).toEqual([manualB]);
      expect(await rules.edgeBans(true, 10, manualB)).toEqual([older]);
      expect(await rules.edgeBans(true, 10, older)).toEqual([]);
      expect(await rules.edgeBans(false, 10)).toEqual([forGood]);
      expect(await rules.countEdgeBans()).toBe(4);

      // A newer ban saved, or the page's last deleted, between pages changes nothing after it.
      await rules.save(Rule.deny('192.0.2.9', Reason.ManualBan, at()));
      await rules.delete('192.0.2.1');

      expect(await rules.edgeBans(true, 10, manual)).toEqual([manualB, older]);
    });

    it('gives as edge bans exactly the rules DesiredBlocklist::pushes() says go to the edge', async () => {
      const { rules } = fixture();

      for (const [i, reason] of enumCases(Reason).entries()) {
        for (const [j, expiresIn] of [null, 60, -1].entries()) {
          const expiry = expiresIn === null ? null : at(expiresIn);
          await rules.save(Rule.deny(`192.0.${String(j)}.${String(i)}`, reason, at(-10 - i), expiry));
          await rules.save(
            Rule.temporaryDeny(`198.51.${String(j)}.${String(i)}`, reason, at(-10 - i), expiry ?? at(60)),
          );
        }

        await rules.save(Rule.deny(`203.0.113.${String(i)}`, reason, at(-i), i % 2 === 0 ? null : at(600)));
      }

      await rules.save(Rule.allow('2001:db8::1', at(-1)));
      const ips = (list: readonly Rule[]): string[] => [...new Set(list.map((rule) => rule.ip))].sort();
      const pushed = ips((await rules.list(null, 1000)).filter((rule) => DesiredBlocklist.pushes(rule)));
      const edge = ips([...(await rules.edgeBans(true, 1000)), ...(await rules.edgeBans(false, 1000))]);

      expect(edge).toEqual(pushed);
      expect(await rules.countEdgeBans()).toBe(pushed.length);
    });

    it.each([
      [0, 0],
      [1001, 0],
      [10, -1],
    ])('rejects a page out of bounds (%i, %i)', async (limit, offset) => {
      const { rules } = fixture();

      await expect(rules.list(null, limit, offset)).rejects.toThrow(InvalidArgumentError);
    });

    it('prunes rules expired at or before a time', async () => {
      const { rules } = fixture();
      await rules.save(Rule.temporaryDeny('192.0.2.1', Reason.MinutelyLimit, at(-100), at(-1)));
      await rules.save(Rule.temporaryDeny('192.0.2.2', Reason.MinutelyLimit, at(-100), at()));
      const active = Rule.temporaryDeny('192.0.2.3', Reason.MinutelyLimit, at(-100), at(1));
      const permanent = Rule.deny('192.0.2.4', Reason.ManualBan, at(-100));
      await rules.save(active);
      await rules.save(permanent);

      expect(await rules.prune(at())).toBe(2);
      expect(await rules.prune(at())).toBe(0);
      expect(await rules.list()).toEqual([active, permanent]);
    });
  });
}

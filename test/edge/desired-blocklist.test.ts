import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { RuleRepository } from '../../src/contracts/rule-repository.js';
import { DesiredBlocklist } from '../../src/edge/desired-blocklist.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeSafety } from '../../src/edge/edge-safety.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { EdgeExclusion } from '../../src/enums/edge-exclusion.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { RuntimeError } from '../../src/errors.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { FakeEdge } from '../fakes/fake-edge.js';
import { ReadCountingRules } from '../fakes/read-counting-rules.js';

let clock: FrozenClock;
let rules: InMemoryRuleRepository;

/** PHP long2ip(). */
function long2ip(n: number): string {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function secondsFromNow(seconds: number): Date {
  return new Date(clock.now().getTime() + seconds * 1000);
}

async function ban(ip: string, secondsAgo: number, type: RuleType = RuleType.Deny, expiresIn: number | null = null) {
  await rules.save(
    new Rule(
      ip,
      type,
      type === RuleType.Allow ? Reason.IpAllowed : Reason.ManualBan,
      secondsFromNow(-secondsAgo),
      expiresIn === null ? null : secondsFromNow(expiresIn),
    ),
  );
}

function cidrs(entries: readonly EdgeEntry[]): string[] {
  return entries.map((entry) => entry.cidr);
}

beforeEach(() => {
  clock = new FrozenClock(1_765_000_000);
  rules = new InMemoryRuleRepository(clock);
});

describe('DesiredBlocklist', () => {
  it('takes the active permanent bans, most recent first, and never the temporary ones or allows', async () => {
    await ban('1.1.1.1', 30);
    await ban('2.2.2.2', 10);
    await ban('3.3.3.3', 20, RuleType.TemporaryDeny, 600);
    await ban('4.4.4.4', 5, RuleType.Allow);
    await ban('5.5.5.5', 1, RuleType.Deny, 600);
    await ban('6.6.6.6', 40, RuleType.Deny, 600);

    const desired = await new DesiredBlocklist(rules).for(new FakeEdge());

    expect(cidrs(desired.entries)).toEqual(['5.5.5.5/32', '2.2.2.2/32', '1.1.1.1/32', '6.6.6.6/32']);
    expect(desired.entries[0]?.reason).toBe(Reason.ManualBan);
    expect(desired.excluded).toEqual({});
    expect(desired.overCap).toBe(0);
  });

  it('leaves out reserved, never-block, allowed and trusted bot addresses, and counts them', async () => {
    const ips = [
      '10.0.0.1',
      '192.168.1.1',
      '127.0.0.1',
      '::1',
      'fe80::1',
      '2001:db8::1',
      '8.8.8.8',
      '66.249.66.1',
      '9.9.9.9',
      '1.1.1.1',
      '2606:4700::1111',
    ];

    for (const [i, ip] of ips.entries()) {
      await ban(ip, i + 1);
    }

    const safety = new EdgeSafety({
      neverBlock: ['8.8.8.8', '2606:4700::/32'],
      allowed: ['9.9.9.0/24'],
      isTrustedBot: (ip) => Promise.resolve(ip === '66.249.66.1'),
    });
    const desired = await new DesiredBlocklist(rules, { safety }).for(new FakeEdge());

    expect(cidrs(desired.entries)).toEqual(['1.1.1.1/32']);
    expect(Object.entries(desired.excluded)).toEqual([
      [EdgeExclusion.Reserved, 6],
      [EdgeExclusion.NeverBlock, 2],
      [EdgeExclusion.TrustedBot, 1],
      [EdgeExclusion.Allowed, 1],
    ]);
  });

  it('keeps the most recent bans up to the cap and counts the rest', async () => {
    for (let i = 1; i <= 7; i++) {
      await ban(`1.1.1.${String(i)}`, 100 - i);
    }

    const desired = await new DesiredBlocklist(rules, { maxEntries: 3 }).for(new FakeEdge());

    expect(cidrs(desired.entries)).toEqual(['1.1.1.7/32', '1.1.1.6/32', '1.1.1.5/32']);
    expect(desired.overCap).toBe(4);
  });

  it('leaves out bans a stage asked for with an expiry, and puts the manual bans first', async () => {
    const automatic = (ip: string, secondsAgo: number, expiresIn: number | null, reason: Reason = Reason.Honeypot) =>
      rules.save(
        Rule.deny(ip, reason, secondsFromNow(-secondsAgo), expiresIn === null ? null : secondsFromNow(expiresIn)),
      );
    await ban('1.1.1.1', 50);
    await ban('1.1.1.2', 40, RuleType.Deny, 600);
    await automatic('2.2.2.1', 1, 86400);
    await automatic('2.2.2.2', 2, null);
    await automatic('2.2.2.3', 3, null, Reason.SecondlyLimit);
    await automatic('2.2.2.4', 4, 600, Reason.SecondlyLimit);

    const all = await new DesiredBlocklist(rules).for(new FakeEdge());
    const capped = await new DesiredBlocklist(rules, { maxEntries: 3 }).for(new FakeEdge());
    const now = clock.now();
    const tomorrow = secondsFromNow(86400);

    // Newer automatic bans never push the manual ones out.
    expect(cidrs(all.entries)).toEqual(['1.1.1.2/32', '1.1.1.1/32', '2.2.2.2/32', '2.2.2.3/32']);
    expect(cidrs(capped.entries)).toEqual(['1.1.1.2/32', '1.1.1.1/32', '2.2.2.2/32']);
    // Of the bans pushed: the expiring automatic ones are never counted.
    expect(capped.overCap).toBe(1);
    expect(DesiredBlocklist.pushes(Rule.deny('2.2.2.1', Reason.Honeypot, now, tomorrow))).toBe(false);
    expect(DesiredBlocklist.pushes(Rule.deny('2.2.2.1', Reason.Honeypot, now))).toBe(true);
    expect(DesiredBlocklist.pushes(Rule.deny('2.2.2.1', Reason.ManualBan, now, tomorrow))).toBe(true);
    expect(DesiredBlocklist.pushes(Rule.temporaryDeny('2.2.2.1', Reason.SecondlyLimit, now, tomorrow))).toBe(false);
  });

  it('reads only the bans it pushes, however many expiring automatic bans there are', async () => {
    for (let i = 1; i <= 3 * DesiredBlocklist.PAGE; i++) {
      await rules.save(Rule.deny(long2ip(0x0a000000 + i), Reason.Honeypot, clock.now(), secondsFromNow(86400)));
    }

    await ban('1.1.1.1', 5);
    const reads = new ReadCountingRules(rules);
    const desired = await new DesiredBlocklist(reads).for(new FakeEdge());

    expect(cidrs(desired.entries)).toEqual(['1.1.1.1/32']);
    expect(reads.read).toBe(1);
    expect(reads.listed).toBe(0);
  });

  it('stops at the cap among the manual bans', async () => {
    for (let i = 1; i <= 4; i++) {
      await ban(`1.1.1.${String(i)}`, 100 - i);
    }

    await rules.save(Rule.deny('2.2.2.2', Reason.Honeypot, clock.now()));
    const desired = await new DesiredBlocklist(rules, { maxEntries: 2 }).for(new FakeEdge());

    expect(cidrs(desired.entries)).toEqual(['1.1.1.4/32', '1.1.1.3/32']);
    expect(desired.overCap).toBe(3);
  });

  it('reads every page of rules', async () => {
    for (let i = 1; i <= DesiredBlocklist.PAGE + 20; i++) {
      await ban(long2ip(0x01020000 + i), i);
    }

    const desired = await new DesiredBlocklist(rules, { maxEntries: 10_000 }).for(new FakeEdge());

    expect(desired.entries).toHaveLength(DesiredBlocklist.PAGE + 20);
    expect(desired.entries[0]?.cidr).toBe('1.2.0.1/32');
    expect(desired.overCap).toBe(0);
  });

  it("takes the bans in the provider's form, merging them and checking the widened range again", async () => {
    await ban('2606:4700:10::1', 1);
    await ban('2606:4700:10::2', 2);
    await ban('2a00:1450:4001::5', 3);
    await ban('1.1.1.1', 4);
    await ban('1.1.1.2', 5);

    // A provider that holds IPv6 bans as /64 and refuses IPv4 1.1.1.2.
    const edge = new FakeEdge(100, (entry) => {
      if (entry.cidr === '1.1.1.2/32') {
        return null;
      }

      return entry.family === 'ipv6' ? new EdgeEntry(`${entry.notation()}/64`, entry.reason, entry.since) : entry;
    });
    const safety = new EdgeSafety({ neverBlock: ['2a00:1450:4001::10'] });
    const desired = await new DesiredBlocklist(rules, { safety }).for(edge);

    expect(cidrs(desired.entries)).toEqual(['2606:4700:10::/64', '1.1.1.1/32']);
    expect(Object.entries(desired.excluded)).toEqual([
      [EdgeExclusion.NeverBlock, 1],
      [EdgeExclusion.Unsupported, 1],
    ]);
  });

  it('lets a failing repository or safety check through, so nothing is pushed', async () => {
    await ban('1.1.1.1', 1);
    const safety = new EdgeSafety({
      isTrustedBot: () => {
        throw new RuntimeError('store down');
      },
    });

    await expect(new DesiredBlocklist(rules, { safety }).for(new FakeEdge())).rejects.toThrow('store down');
  });

  it('refuses a cap below one', () => {
    try {
      new DesiredBlocklist({} as RuleRepository, { maxEntries: 0 });
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe('max_entries');
      expect((error as Error).message).toBe('max_entries must be at least 1, 0 given.');

      return;
    }

    throw new Error('Not refused.');
  });

  it('refuses a cap that is not an integer', () => {
    expect(() => new DesiredBlocklist({} as RuleRepository, { maxEntries: 1.5 })).toThrow(TypeError);
  });

  it.each<[string, unknown[], unknown[], string, string]>([
    [
      'typo',
      ['1.2.3'],
      [],
      'never_block',
      'Every entry of never_block must be an IP address or CIDR range, "1.2.3" given.',
    ],
    ['not a string', [], [42], 'allowed', 'Every entry of allowed must be an IP address or CIDR range, int given.'],
  ])(
    'refuses never-block and allowed entries that are not addresses (%s)',
    (_name, neverBlock, allowed, key, message) => {
      try {
        new EdgeSafety({ neverBlock, allowed });
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidEdgeSettingError);
        expect((error as InvalidEdgeSettingError).key).toBe(key);
        expect((error as Error).message).toBe(message);

        return;
      }

      throw new Error('Not refused.');
    },
  );

  it('asks about trusted bots only for single addresses', async () => {
    const asked: string[] = [];
    const safety = new EdgeSafety({
      isTrustedBot: (ip) => {
        asked.push(ip);

        return false;
      },
    });

    expect(await safety.exclusion(new EdgeEntry('8.8.8.0/24'))).toBeNull();
    expect(await safety.exclusion(new EdgeEntry('8.8.8.8'))).toBeNull();
    expect(await safety.exclusion(new EdgeEntry('100.64.0.0/9'))).toBe(EdgeExclusion.Reserved);
    expect(asked).toEqual(['8.8.8.8']);
    expect(EdgeSafety.RESERVED).toContain('2001:db8::/32');
  });
});

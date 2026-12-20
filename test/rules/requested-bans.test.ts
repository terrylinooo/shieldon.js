import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { LogicError } from '../../src/errors.js';
import { Trap } from '../../src/honeypot/trap.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';
import { BanRequest, MAX_BAN_SECONDS } from '../../src/inspection/ban-request.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { HoneypotRule } from '../../src/inspection/rules/honeypot-rule.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { TrustedBot } from '../../src/inspection/rules/trusted-bot.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { RequestedBans } from '../../src/rules/requested-bans.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';
import { SettlingFirewall, type SettledEvent } from '../fakes/settling-firewall.js';

function later(now: Date, seconds: number): Date {
  return new Date(now.getTime() + seconds * 1000);
}

let clock: FrozenClock;
let rules: InMemoryRuleRepository;
let bans: RequestedBans;
let visitor: Visitor;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  rules = new InMemoryRuleRepository(clock);
  bans = new RequestedBans(rules, clock);
  visitor = new Visitor('192.0.2.1');
});

describe('RequestedBans', () => {
  it('bans a visitor for as long as the verdict asks', async () => {
    const verdict = Verdict.deny(Reason.Honeypot, { detail: '/a/b', context: { limit: 3 }, ban: BanRequest.for(600) });
    const ban = await bans.ban(visitor, verdict);

    if (ban === null) {
      throw new Error('No ban stored.');
    }

    const announced = bans.announce(verdict, ban);

    expect(ban).toEqual(Rule.deny('192.0.2.1', Reason.Honeypot, clock.now(), later(clock.now(), 600)));
    expect(await rules.find('192.0.2.1')).toEqual(ban);
    expect(announced.context).toStrictEqual({ retry_after: 600, limit: 3 });
    expect(Object.keys(announced.context)).toEqual(['retry_after', 'limit']);
    expect(announced.ban).toBe(verdict.ban);
  });

  it('bans for good when the verdict asks for no time', async () => {
    const ban = await bans.ban(visitor, Verdict.deny(Reason.Honeypot, { ban: BanRequest.forGood() }));

    if (ban === null) {
      throw new Error('No ban stored.');
    }

    expect(ban.type).toBe(RuleType.Deny);
    expect(ban.expiresAt).toBeNull();
    // No retry_after for a ban that never ends.
    expect(bans.announce(Verdict.deny(Reason.Honeypot), ban).context).toStrictEqual({});
  });

  it('bans for a hundred years at most', async () => {
    const ban = await bans.ban(visitor, Verdict.deny(Reason.Honeypot, { ban: BanRequest.for(MAX_BAN_SECONDS) }));

    expect(Timestamp.of(ban?.expiresAt ?? new Date(0))).toBe(1_700_000_000 + MAX_BAN_SECONDS);
  });

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.5',
    '192.168.1.1',
    '100.64.0.9',
    '169.254.1.1',
    '::1',
    'fd00::5',
    'fe80::1',
  ])('denies but never bans an internal address, where a proxy sits (%s)', async (ip) => {
    expect(await bans.ban(new Visitor(ip), Verdict.deny(Reason.Honeypot, { ban: BanRequest.forGood() }))).toBeNull();
    expect(await rules.count()).toBe(0);
    expect(bans.isInternal(ip)).toBe(true);
  });

  it.each(['8.8.8.8', '172.32.0.1', '2001:4860::1', '203.0.113.7'])('bans a public address (%s)', async (ip) => {
    expect(bans.isInternal(ip)).toBe(false);
    expect(await bans.ban(new Visitor(ip), Verdict.deny(Reason.Honeypot, { ban: BanRequest.for(60) }))).not.toBeNull();
  });

  it.each<[string, () => Verdict]>([
    ['a plain deny', () => Verdict.deny(Reason.IpDenied)],
    ['a challenge', () => Verdict.challenge(Reason.Honeypot, { context: { ban_seconds: 60 } })],
    ['an allow', () => Verdict.allow(Reason.IpAllowed)],
    // A context key is information, never a request.
    ['ban_seconds in the context', () => Verdict.deny(Reason.Honeypot, { context: { ban_seconds: 60 } })],
    [
      'a stored rule',
      () =>
        Verdict.deny(Reason.ManualBan, { context: { [RuleListRule.STORED_RULE]: 'deny' }, ban: BanRequest.for(60) }),
    ],
    // Only an administrator bans manually: a stage giving that reason would be pushed to the edge first.
    ["a stage giving the manual ban's reason", () => Verdict.deny(Reason.ManualBan, { ban: BanRequest.for(60) })],
  ])('bans nobody for a verdict that does not ask (%s)', async (_name, make) => {
    expect(await bans.ban(visitor, make())).toBeNull();
    expect(await rules.count()).toBe(0);
  });

  it('says whether it would store the ban, for the dry run', async () => {
    const verdict = Verdict.deny(Reason.Honeypot, { ban: BanRequest.for(60) });

    expect(bans.asks(visitor, verdict)).toBe(true);
    expect(bans.asks(new Visitor('10.0.0.7'), verdict)).toBe(false);
    expect(bans.asks(visitor, Verdict.deny(Reason.Honeypot))).toBe(false);
    expect(await rules.count()).toBe(0);
  });

  it('refuses to attach a ban to a verdict other than a deny', () => {
    // The constructor is private: reach it as the PHP test does through reflection.
    const construct = Verdict as unknown as new (...args: unknown[]) => Verdict;

    expect(() => new construct(Action.Challenge, Reason.Honeypot, null, {}, BanRequest.for(60))).toThrow(
      new LogicError('Only a deny verdict asks for a ban, not challenge.'),
    );
  });

  it.each<[string, () => Rule]>([
    ['an allow', () => Rule.allow('192.0.2.1', clock.now())],
    ['a ban for good', () => Rule.deny('192.0.2.1', Reason.ManualBan, clock.now())],
    ['a longer ban', () => Rule.deny('192.0.2.1', Reason.ManualBan, clock.now(), later(clock.now(), 601))],
    ['as long a ban', () => Rule.deny('192.0.2.1', Reason.ManualBan, clock.now(), later(clock.now(), 600))],
    // Its reason, the audit trail and its place at the edge stay.
    ['a shorter manual ban', () => Rule.deny('192.0.2.1', Reason.ManualBan, clock.now(), later(clock.now(), 60))],
  ])('keeps an allow, or a ban that lasts at least as long (%s)', async (_name, make) => {
    const existing = make();
    await rules.save(existing);

    expect(await bans.ban(visitor, Verdict.deny(Reason.Honeypot, { ban: BanRequest.for(600) }))).toBeNull();
    expect(await rules.find('192.0.2.1')).toEqual(existing);
  });

  it.each<[string, () => Rule, number]>([
    [
      'a temporary ban, which a CAPTCHA lifts',
      () => Rule.temporaryDeny('192.0.2.1', Reason.HourlyLimit, clock.now(), later(clock.now(), 7200)),
      600,
    ],
    [
      'a shorter automatic ban',
      () => Rule.deny('192.0.2.1', Reason.Honeypot, clock.now(), later(clock.now(), 60)),
      600,
    ],
    [
      'an expiring automatic ban by one for good',
      () => Rule.deny('192.0.2.1', Reason.SecondlyLimit, clock.now(), later(clock.now(), 9999)),
      0,
    ],
  ])('replaces a temporary ban, or a shorter one (%s)', async (_name, make, seconds) => {
    await rules.save(make());
    const ban = await bans.ban(
      visitor,
      Verdict.deny(Reason.Honeypot, { ban: seconds === 0 ? BanRequest.forGood() : BanRequest.for(seconds) }),
    );

    expect(ban?.reason).toBe(Reason.Honeypot);
    expect(await rules.find('192.0.2.1')).toEqual(ban);
  });

  describe('a ban that waits for several requests', () => {
    let counters: InMemoryCounterStore;
    let waiting: Verdict;

    beforeEach(() => {
      counters = new InMemoryCounterStore(clock);
      bans = new RequestedBans(rules, clock, { counters });
      waiting = Verdict.deny(Reason.ScanProbe, { detail: '/.env', ban: BanRequest.for(3600).waitingFor(3, 600) });
    });

    it('is stored at the third request of a window, each denied all the same', async () => {
      expect(await bans.ban(visitor, waiting)).toBeNull();
      expect(await bans.ban(visitor, waiting)).toBeNull();
      expect(await rules.count()).toBe(0);
      expect((await bans.ban(visitor, waiting))?.reason).toBe(Reason.ScanProbe);
      expect(Timestamp.of((await rules.find('192.0.2.1'))?.expiresAt ?? new Date(0))).toBe(1_700_000_000 + 3600);
    });

    it('counts each address and each reason apart', async () => {
      const other = new Visitor('192.0.2.2');
      const honeypot = Verdict.deny(Reason.Honeypot, { ban: BanRequest.for(3600).waitingFor(3, 600) });

      await bans.ban(visitor, waiting);
      await bans.ban(visitor, waiting);
      await bans.ban(visitor, honeypot);
      await bans.ban(other, waiting);
      await bans.ban(other, honeypot);

      expect(await rules.count()).toBe(0);
      expect(await bans.ban(visitor, waiting)).not.toBeNull();
      expect(await rules.find('192.0.2.2')).toBeNull();
    });

    it('adds up the window before, and starts again two windows on', async () => {
      // The windows are aligned to the epoch: 1_700_000_000 is 200 seconds into one of 600.
      await bans.ban(visitor, waiting);
      await bans.ban(visitor, waiting);
      clock.advance(400);

      expect((await bans.ban(visitor, waiting))?.reason).toBe(Reason.ScanProbe);
      expect(await counters.get('shieldon:ban_after:scan_probe:600:2833334:192.0.2.1')).toBe(1);

      const other = new Visitor('192.0.2.9');
      await bans.ban(other, waiting);
      await bans.ban(other, waiting);
      clock.advance(1200);

      expect(await bans.ban(other, waiting)).toBeNull();
    });

    it('asks each address once a window, so requests arriving together store one ban', async () => {
      for (let i = 1; i <= 3; i++) {
        await bans.ban(visitor, waiting);
      }

      // Lifted by hand: the address is not banned again in this window.
      await rules.delete('192.0.2.1');

      expect(await bans.ban(visitor, waiting)).toBeNull();
      expect(await rules.count()).toBe(0);
    });

    it('counts an IPv6 network as one client, banning each address of it past the count', async () => {
      const address = (n: number): Visitor => new Visitor(`2001:db8:1:2::${String(n)}`);

      expect(await bans.ban(address(1), waiting)).toBeNull();
      expect(await bans.ban(address(2), waiting)).toBeNull();
      expect((await bans.ban(address(3), waiting))?.ip).toBe('2001:db8:1:2::3');
      expect((await bans.ban(address(4), waiting))?.ip).toBe('2001:db8:1:2::4');
      // Another /64 counts apart.
      expect(await bans.ban(new Visitor('2001:db8:1:3::1'), waiting)).toBeNull();

      const narrow = new RequestedBans(rules, clock, { counters: new InMemoryCounterStore(clock), ipv6Prefix: 128 });

      for (let n = 5; n <= 7; n++) {
        expect(await narrow.ban(address(n), waiting)).toBeNull();
      }
    });

    it('counts nothing for an internal address, or a verdict that asks for no ban', async () => {
      await bans.ban(new Visitor('10.0.0.7'), waiting);
      await bans.ban(visitor, Verdict.deny(Reason.ScanProbe));

      expect(await counters.get('shieldon:ban_after:scan_probe:600:2833333:10.0.0.7')).toBe(0);
      expect(await counters.get('shieldon:ban_after:scan_probe:600:2833333:192.0.2.1')).toBe(0);
    });

    it('is stored at the first request without a counter store', async () => {
      const plain = new RequestedBans(rules, clock);

      expect((await plain.ban(visitor, waiting))?.reason).toBe(Reason.ScanProbe);
    });

    it('counts nothing for a ban at the first request', async () => {
      expect(await bans.ban(visitor, Verdict.deny(Reason.ScanProbe, { ban: BanRequest.for(60) }))).not.toBeNull();
      expect(await counters.get('shieldon:ban_after:scan_probe:600:2833333:192.0.2.1')).toBe(0);
    });
  });

  // Through the Firewall's settle(): a stand-in until stage 4 ports
  // Firewall and the IpBanned / VisitorBlocked events, whose names the
  // stand-in records. The alert kind (AlertKind::fromEvent) comes in stage 6.
  describe('through the firewall', () => {
    let events: RecordingDispatcher;
    let traps: TrapSet;

    function firewall(requested: RequestedBans | null): SettlingFirewall {
      return new SettlingFirewall(
        new InspectionPipeline([
          new IpRule({ allow: ['198.51.100.0/24'] }),
          new RuleListRule(rules, clock),
          new HoneypotRule(traps, { banSeconds: 3600, crawlers: TrustedBot.defaults() }),
        ]),
        { events, requestedBans: requested },
      );
    }

    function trap(ip: string, userAgent = 'curl/8.5'): Visitor {
      return new Visitor(ip, { userAgent, path: '/checkout/paypal/capture/b81d04f6a2' });
    }

    function names(): string[] {
      return (events.events as SettledEvent[]).map((event) => event.event);
    }

    beforeEach(() => {
      events = new RecordingDispatcher();
      traps = new TrapSet(
        [new Trap('/checkout/paypal/capture/b81d04f6a2', 'paypal', 'checkoutPaypalCapture')],
        new Date('2026-12-13T08:00:00Z'),
      );
    });

    it('bans a client that requests a trap, announces it and denies it from then on', async () => {
      const wall = firewall(bans);
      const verdict = await wall.inspect(trap('203.0.113.7'));

      expect(verdict).toMatchObject({ action: Action.Deny, reason: Reason.Honeypot });
      expect(verdict.visibleContext()).toStrictEqual({ retry_after: 3600 });
      expect((await rules.find('203.0.113.7'))?.reason).toBe(Reason.Honeypot);
      expect(names()).toEqual(['IpBanned', 'VisitorBlocked']);
      expect(events.events[0]).toMatchObject({ manual: false });

      // Any page now: the stored ban denies it, and stores nothing more.
      clock.advance(60);
      const next = await wall.inspect(new Visitor('203.0.113.7', { path: '/' }));

      expect(next).toMatchObject({ action: Action.Deny, reason: Reason.Honeypot });
      expect(next.visibleContext()).toStrictEqual({ retry_after: 3540 });
      expect(names()).toEqual(['IpBanned', 'VisitorBlocked', 'VisitorBlocked']);
    });

    it('lets an allowed address through a trap, banning nothing', async () => {
      const wall = firewall(bans);
      await rules.save(Rule.allow('203.0.113.8', clock.now()));

      expect((await wall.inspect(trap('198.51.100.20'))).isAllowed()).toBe(true);
      expect((await wall.inspect(trap('203.0.113.8'))).isAllowed()).toBe(true);
      expect(await rules.count()).toBe(1);
      expect(events.events).toEqual([]);
    });

    it('bans a claimed crawler on a trap for 10 minutes', async () => {
      const verdict = await firewall(bans).inspect(trap('66.249.66.1', 'Mozilla/5.0 (compatible; Googlebot/2.1)'));

      expect(verdict.action).toBe(Action.Deny);
      expect(verdict.visibleContext()).toStrictEqual({ retry_after: 600 });
      expect(Timestamp.of((await rules.find('66.249.66.1'))?.expiresAt ?? new Date(0))).toBe(1_700_000_600);
    });

    it('denies an image another site embeds without banning its visitor', async () => {
      const embedded = new Visitor('203.0.113.7', {
        userAgent: 'Mozilla/5.0',
        headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' },
        path: '/checkout/paypal/capture/b81d04f6a2',
      });

      expect((await firewall(bans).inspect(embedded)).action).toBe(Action.Deny);
      expect(await rules.count()).toBe(0);
      expect(names()).toEqual(['VisitorBlocked']);
    });

    it('challenges a visitor with a temporary ban on a trap, as its stored rule says, without a new ban', async () => {
      // The stored rules run first: the visitor sees the CAPTCHA, and the trap does not escalate it.
      const wall = firewall(bans);
      await rules.save(Rule.temporaryDeny('203.0.113.9', Reason.MinutelyLimit, clock.now(), later(clock.now(), 600)));

      expect((await wall.inspect(trap('203.0.113.9'))).action).toBe(Action.Challenge);
      expect((await rules.find('203.0.113.9'))?.type).toBe(RuleType.TemporaryDeny);
    });

    it('only denies without RequestedBans', async () => {
      const verdict = await firewall(null).inspect(trap('203.0.113.7'));

      expect(verdict.action).toBe(Action.Deny);
      expect(verdict.visibleContext()).toStrictEqual({});
      expect(await rules.count()).toBe(0);
    });
  });
});

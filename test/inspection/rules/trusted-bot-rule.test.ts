import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { TrustedBot } from '../../../src/inspection/rules/trusted-bot.js';
import { TrustedBotRule, type TrustedBotRuleOptions } from '../../../src/inspection/rules/trusted-bot-rule.js';
import type { Verdict } from '../../../src/inspection/verdict.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../../src/storage/in-memory-counter-store.js';
import { FakeResolver } from '../../fakes/fake-resolver.js';

const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

function googleResolver(): FakeResolver {
  return new FakeResolver(
    {
      '66.249.66.1': 'crawl-66-249-66-1.googlebot.com',
      '2001:4860:4801:1::1': 'crawl-v6.googlebot.com',
      '203.0.113.5': 'crawl-66-249-66-1.googlebot.com',
      '203.0.113.6': 'crawl.evilgooglebot.com',
    },
    {
      'crawl-66-249-66-1.googlebot.com': ['66.249.66.1'],
      'crawl-v6.googlebot.com': ['2001:4860:4801:1:0:0:0:1'],
      'crawl.evilgooglebot.com': ['203.0.113.6'],
    },
  );
}

/** A rule with a fresh in-memory store. */
function botRule(
  resolver: FakeResolver,
  clock: FrozenClock | null = null,
  options: TrustedBotRuleOptions = {},
): TrustedBotRule {
  const time = clock ?? new FrozenClock(1_728_000_000);

  return new TrustedBotRule(resolver, new InMemoryCounterStore(time), time, options);
}

function v6(prefix: string, n: number): string {
  return `${prefix}${n.toString(16)}`;
}

let clock: FrozenClock;

beforeEach(() => {
  clock = new FrozenClock(1_728_000_000);
});

describe('TrustedBotRule', () => {
  it.each(['66.249.66.1', '2001:4860:4801:1::1'])(
    'allows a crawler verified by reverse and forward DNS (%s)',
    async (ip) => {
      const verdict = await botRule(googleResolver()).inspect(new Visitor(ip, { userAgent: GOOGLEBOT }));

      expect(verdict?.action).toBe(Action.Allow);
      expect(verdict?.reason).toBe(Reason.TrustedBot);
      expect(verdict?.detail).toBe('google');
    },
  );

  it('denies an impostor whose PTR record is forged', async () => {
    // 203.0.113.5 claims a googlebot.com PTR, but that name does not resolve back.
    const verdict = await botRule(googleResolver()).inspect(new Visitor('203.0.113.5', { userAgent: GOOGLEBOT }));

    expect(verdict?.action).toBe(Action.Deny);
    expect(verdict?.reason).toBe(Reason.FakeTrustedBot);
    expect(verdict?.detail).toBe('claims google, rDNS crawl-66-249-66-1.googlebot.com');
  });

  it.each(['203.0.113.6', '203.0.113.7'])(
    'denies an impostor under a look-alike domain or without PTR (%s)',
    async (ip) => {
      expect((await botRule(googleResolver()).inspect(new Visitor(ip, { userAgent: GOOGLEBOT })))?.reason).toBe(
        Reason.FakeTrustedBot,
      );
    },
  );

  it('lets impostors continue when asked not to deny them', async () => {
    expect(
      await botRule(googleResolver(), null, { denyImpostors: false }).inspect(
        new Visitor('203.0.113.7', { userAgent: GOOGLEBOT }),
      ),
    ).toBeNull();
  });

  it('does no DNS lookup for visitors that do not claim to be a bot', async () => {
    const resolver = googleResolver();

    expect(
      await botRule(resolver).inspect(new Visitor('66.249.66.1', { userAgent: 'Mozilla/5.0 Firefox/133.0' })),
    ).toBeNull();
    expect(resolver.lookups).toEqual([]);
  });

  it('only accepts the domains of the bot the user agent claims', async () => {
    const resolver = new FakeResolver(
      { '192.0.2.1': 'msnbot-1.search.msn.com' },
      { 'msnbot-1.search.msn.com': ['192.0.2.1'] },
    );

    expect((await botRule(resolver).inspect(new Visitor('192.0.2.1', { userAgent: GOOGLEBOT })))?.reason).toBe(
      Reason.FakeTrustedBot,
    );
    expect(
      (
        await botRule(resolver).inspect(
          new Visitor('192.0.2.1', { userAgent: 'Mozilla/5.0 (compatible; bingbot/2.0)' }),
        )
      )?.detail,
    ).toBe('bing');
  });

  it('accepts custom bots', async () => {
    const resolver = new FakeResolver(
      { '192.0.2.9': 'a.crawler.example.org' },
      { 'a.crawler.example.org': ['192.0.2.9'] },
    );
    const rule = botRule(resolver, null, {
      bots: [new TrustedBot('example', ['ExampleBot'], ['crawler.example.org'])],
    });

    expect((await rule.inspect(new Visitor('192.0.2.9', { userAgent: 'ExampleBot/1.0' })))?.detail).toBe('example');
    expect(await rule.inspect(new Visitor('192.0.2.9', { userAgent: GOOGLEBOT }))).toBeNull();
  });

  it('ships defaults for the search engines and social networks 2.x trusted', () => {
    expect(TrustedBot.defaults().map((bot) => bot.name)).toEqual([
      'google',
      'bing',
      'yahoo',
      'yandex',
      'facebook',
      'twitter',
    ]);
  });

  it.each<[string, () => unknown]>([
    ['blank name', () => new TrustedBot(' ', ['x'], ['x.com'])],
    ['no user agents', () => new TrustedBot('x', [], ['x.com'])],
    ['no domains', () => new TrustedBot('x', ['x'], [])],
    ['a blank user agent', () => new TrustedBot('x', [' '], ['x.com'])],
    ['not a bot', () => botRule(new FakeResolver(), null, { bots: [{ name: 'x' }] as unknown as TrustedBot[] })],
    ['zero lookups per client', () => botRule(new FakeResolver(), null, { lookupsPerClient: 0 })],
    ['zero lookups in total', () => botRule(new FakeResolver(), null, { lookupsTotal: 0 })],
    ['zero memory', () => botRule(new FakeResolver(), null, { rememberImpostors: 0 })],
    ['IPv6 prefix', () => botRule(new FakeResolver(), null, { ipv6Prefix: 129 })],
  ])('validates bot definitions (%s)', (_name, make) => {
    expect(make).toThrow(InvalidArgumentError);
  });

  it('remembers a verified crawler instead of looking it up again', async () => {
    const resolver = googleResolver();
    const rule = botRule(resolver, clock, { lookupsPerClient: 1 });

    for (let i = 0; i < 20; i++) {
      expect((await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT })))?.action).toBe(Action.Allow);
    }

    expect(resolver.lookups).toEqual(['ptr 66.249.66.1', 'addr crawl-66-249-66-1.googlebot.com']);

    // The memory expires, and the crawler is verified afresh.
    clock.advance(3601);
    await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT }));

    expect(resolver.lookups).toHaveLength(4);
  });

  it('remembers an impostor for a shorter time', async () => {
    const resolver = googleResolver();
    const rule = botRule(resolver, clock, { rememberImpostors: 60 });

    for (let i = 0; i < 20; i++) {
      expect((await rule.inspect(new Visitor('203.0.113.7', { userAgent: GOOGLEBOT })))?.reason).toBe(
        Reason.FakeTrustedBot,
      );
    }

    expect(resolver.lookups).toEqual(['ptr 203.0.113.7']);

    clock.advance(61);
    await rule.inspect(new Visitor('203.0.113.7', { userAgent: GOOGLEBOT }));

    expect(resolver.lookups).toHaveLength(2);
  });

  it('remembers each spelling of an address as one', async () => {
    const resolver = googleResolver();
    const rule = botRule(resolver);

    await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT }));

    expect((await rule.inspect(new Visitor('::ffff:66.249.66.1', { userAgent: GOOGLEBOT })))?.action).toBe(
      Action.Allow,
    );
    expect(resolver.lookups).toHaveLength(2);
  });

  it('does not let a verification for one bot vouch for another', async () => {
    const resolver = googleResolver();
    const rule = botRule(resolver);

    await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT }));

    expect(
      (await rule.inspect(new Visitor('66.249.66.1', { userAgent: 'Mozilla/5.0 (compatible; bingbot/2.0)' })))?.reason,
    ).toBe(Reason.FakeTrustedBot);
  });

  it('caps fresh lookups per IPv6 network, so rotating addresses cannot tie up workers', async () => {
    const resolver = new FakeResolver();
    const rule = botRule(resolver, clock, { lookupsPerClient: 3, lookupsTotal: null });
    const verdicts: (Verdict | null)[] = [];

    // Every request comes from a new address in the same /64.
    for (let i = 1; i <= 50; i++) {
      verdicts.push(await rule.inspect(new Visitor(v6('2001:db8:1:2::', i), { userAgent: GOOGLEBOT })));
    }

    expect(resolver.lookups).toHaveLength(3);
    // Over budget, a claim is neither verified nor denied: it goes on to the filters.
    expect(verdicts.slice(3).every((verdict) => verdict === null)).toBe(true);
    expect(verdicts[0]?.reason).toBe(Reason.FakeTrustedBot);

    // Another network has its own budget.
    await rule.inspect(new Visitor('2001:db8:1:3::1', { userAgent: GOOGLEBOT }));
    expect(resolver.lookups).toHaveLength(4);

    // The budget is per minute.
    clock.advance(60);
    await rule.inspect(new Visitor('2001:db8:1:2::ffff', { userAgent: GOOGLEBOT }));
    expect(resolver.lookups).toHaveLength(5);
  });

  it('keeps the budget in the store, so rules built per request share it', async () => {
    const resolver = new FakeResolver();
    const store = new InMemoryCounterStore(clock);

    // A rule built anew for each request; only the store is shared.
    for (let i = 1; i <= 10; i++) {
      const rule = new TrustedBotRule(resolver, store, clock, { lookupsPerClient: 3, lookupsTotal: null });
      await rule.inspect(new Visitor(v6('2001:db8:1:2::', i), { userAgent: GOOGLEBOT }));
    }

    expect(resolver.lookups).toHaveLength(3);
  });

  it('caps fresh lookups across all clients', async () => {
    const resolver = new FakeResolver();
    const rule = botRule(resolver, null, { lookupsPerClient: 10, lookupsTotal: 5 });

    // A /48 holds 65536 /64 networks; the total cap still holds.
    for (let i = 1; i <= 50; i++) {
      await rule.inspect(new Visitor(`2001:db8:1:${i.toString(16)}::1`, { userAgent: GOOGLEBOT }));
    }

    expect(resolver.lookups).toHaveLength(5);
  });

  it('still serves remembered crawlers when the budget is spent', async () => {
    const resolver = googleResolver();
    const rule = botRule(resolver, null, { lookupsTotal: 1 });

    await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT }));
    await rule.inspect(new Visitor('203.0.113.9', { userAgent: GOOGLEBOT }));

    expect((await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT })))?.action).toBe(Action.Allow);
    expect(resolver.lookups).toHaveLength(2);
  });

  it('says which addresses it verified recently, without a lookup', async () => {
    const resolver = googleResolver();
    const rule = botRule(resolver, clock, { rememberVerified: 60 });

    expect(await rule.isVerified('66.249.66.1')).toBe(false);

    await rule.inspect(new Visitor('66.249.66.1', { userAgent: GOOGLEBOT }));
    await rule.inspect(new Visitor('2001:4860:4801:1::1', { userAgent: GOOGLEBOT }));
    await rule.inspect(new Visitor('203.0.113.6', { userAgent: GOOGLEBOT }));
    const lookups = [...resolver.lookups];

    expect(await rule.isVerified('66.249.66.1')).toBe(true);
    expect(await rule.isVerified('2001:4860:4801:0001:0:0:0:1')).toBe(true);
    expect(await rule.isVerified('203.0.113.6')).toBe(false);
    expect(await rule.isVerified('not an ip')).toBe(false);
    expect(resolver.lookups).toEqual(lookups);

    clock.advance(61);

    expect(await rule.isVerified('66.249.66.1')).toBe(false);
  });
});

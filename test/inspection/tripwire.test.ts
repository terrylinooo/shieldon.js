import { describe, expect, it } from 'vitest';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { BanRequest } from '../../src/inspection/ban-request.js';
import { TrustedBot } from '../../src/inspection/rules/trusted-bot.js';
import { Tripwire } from '../../src/inspection/tripwire.js';
import { Visitor } from '../../src/inspection/visitor.js';

function wireVisitor(headers: Readonly<Record<string, string>> = {}, userAgent = 'Mozilla/5.0'): Visitor {
  return new Visitor('203.0.113.7', { userAgent, headers, path: '/.env' });
}

/** What a browser sends for each way a page on another site can make it request a URL. */
const CROSS_SITE_REQUESTS: readonly [string, Record<string, string>][] = [
  [
    'an <img> on another site',
    { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' },
  ],
  [
    'a link followed from another site',
    { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' },
  ],
  [
    'a prefetch from another site',
    {
      'sec-fetch-site': 'cross-site',
      'sec-fetch-dest': 'empty',
      'sec-fetch-mode': 'no-cors',
      'sec-purpose': 'prefetch',
    },
  ],
  [
    'fetch() from a sibling subdomain',
    { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' },
  ],
  ['a scanner forging cross-site alone', { 'sec-fetch-site': 'cross-site' }],
  ['in another letter case', { 'sec-fetch-site': ' Cross-Site ' }],
];

describe('Tripwire', () => {
  it.each(CROSS_SITE_REQUESTS)(
    'denies, without a ban, a request a browser made for another site while the toggle is off (%s)',
    (_name, headers) => {
      const verdict = new Tripwire(BanRequest.for(3600)).trip(wireVisitor(headers), Reason.ScanProbe, '/.env');

      expect(verdict.action).toBe(Action.Deny);
      expect(verdict.reason).toBe(Reason.ScanProbe);
      expect(verdict.ban).toBeNull();
      expect(verdict.detail?.endsWith(": a browser's request, not banned")).toBe(true);
      expect(Tripwire.bannable(wireVisitor(headers))).toBe(false);
    },
  );

  it.each(CROSS_SITE_REQUESTS)(
    'bans a request made for another site, whatever its other headers, while the toggle is on (%s)',
    (_name, headers) => {
      const verdict = new Tripwire(BanRequest.for(3600), { banCrossSite: true }).trip(
        wireVisitor(headers),
        Reason.ScanProbe,
        '/.env',
      );

      expect(verdict.detail).toBe('/.env');
      expect(verdict.ban).toEqual(BanRequest.for(3600));
      expect(Tripwire.bannable(wireVisitor(headers), true)).toBe(true);
    },
  );

  it.each<[string, Record<string, string>]>([
    [
      'an <img> in a comment on the site',
      { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' },
    ],
    [
      'a link opened from a mail',
      { 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' },
    ],
    ['a prefetch without Sec-Fetch headers', { 'sec-purpose': 'prefetch' }],
    ['a destination alone', { 'sec-fetch-dest': 'script' }],
  ])(
    "changes nothing else with the toggle on: what the site's own pages make stays unbanned (%s)",
    (_name, headers) => {
      expect(Tripwire.bannable(wireVisitor(headers), true)).toBe(false);
    },
  );

  it.each([
    ['off', false],
    ['on', true],
  ])("bans a scanner and the site's own script either way (%s)", (_name, toggle) => {
    expect(Tripwire.bannable(wireVisitor(), toggle)).toBe(true);
    expect(
      Tripwire.bannable(
        wireVisitor({ 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }),
        toggle,
      ),
    ).toBe(true);
  });

  it('keeps the wait of the ban for a claimed crawler, shortening only its length', () => {
    const wire = new Tripwire(BanRequest.forGood().waitingFor(3, 600), { crawlers: TrustedBot.defaults() });
    const verdict = wire.trip(
      wireVisitor({}, 'Mozilla/5.0 (compatible; Googlebot/2.1)'),
      Reason.ScanProbe,
      '/.env (dotfiles: **/.env)',
    );

    expect(verdict.detail).toBe('/.env (dotfiles: **/.env), claims google unverified');
    expect(verdict.ban).toEqual(new BanRequest(Tripwire.CLAIMED_CRAWLER_SECONDS, 3, 600));
    expect(wire.crawlers).toHaveLength(TrustedBot.defaults().length);
  });

  it('refuses a crawler that is not a TrustedBot', () => {
    expect(() => new Tripwire(BanRequest.for(60), { crawlers: ['google'] as unknown as TrustedBot[] })).toThrow(
      new InvalidArgumentError('Trusted crawlers must be TrustedBot instances.'),
    );
  });

  it('shows the Sec-Fetch headers of a request it does not ban, "-" for one not sent', () => {
    const verdict = new Tripwire(BanRequest.for(60)).trip(
      wireVisitor({ 'sec-fetch-site': 'cross-site', 'sec-purpose': 'prefetch' }),
      Reason.Honeypot,
      '/a/b',
    );

    expect(verdict.detail).toBe(
      "/a/b, Sec-Fetch-Site cross-site, Sec-Fetch-Dest -, Sec-Fetch-Mode -, Sec-Purpose prefetch: a browser's request, not banned",
    );
  });
});

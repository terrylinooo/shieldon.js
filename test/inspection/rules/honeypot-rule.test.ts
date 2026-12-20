import { randomBytes } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { StageCost } from '../../../src/enums/stage-cost.js';
import { StageKind } from '../../../src/enums/stage-kind.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { Trap } from '../../../src/honeypot/trap.js';
import { TrapFile } from '../../../src/honeypot/trap-file.js';
import { TrapSet } from '../../../src/honeypot/trap-set.js';
import { BanRequest } from '../../../src/inspection/ban-request.js';
import { HoneypotRule, type HoneypotRuleOptions } from '../../../src/inspection/rules/honeypot-rule.js';
import { TrustedBot } from '../../../src/inspection/rules/trusted-bot.js';
import { Visitor } from '../../../src/inspection/visitor.js';

const HONEYPOT_RULE_TRAP = '/checkout/paypal/capture/b81d04f6a2';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

let traps: TrapSet;

beforeEach(() => {
  traps = new TrapSet(
    [
      new Trap(
        '/api/v2/payments/apple-pay/validate-merchant/7f3a9c2e',
        'apple-pay',
        'paymentsApplePayValidateMerchant',
      ),
      new Trap(HONEYPOT_RULE_TRAP, 'paypal', 'checkoutPaypalCapture'),
    ],
    new Date('2026-12-13T08:00:00Z'),
  );
});

function trapVisitor(
  userAgent = 'curl/8.5',
  headers: Readonly<Record<string, string>> = {},
  path = HONEYPOT_RULE_TRAP,
): Visitor {
  return new Visitor('203.0.113.7', { userAgent, headers, path });
}

describe('HoneypotRule', () => {
  it('describes itself as a rule that denies and asks for bans, checked in memory', () => {
    const stage = HoneypotRule.describe();

    expect(stage.id).toBe('honeypot');
    expect(stage.kind).toBe(StageKind.Rule);
    expect(stage.verdicts).toEqual([Action.Deny]);
    expect(stage.cost).toBe(StageCost.Memory);
    expect(stage.bans).toBe(true);
    expect(stage.settings).toEqual(['honeypot.']);
  });

  it('denies a request for a trap and asks for a ban of a day', () => {
    const verdict = new HoneypotRule(traps).inspect(
      new Visitor('203.0.113.7', {
        userAgent: 'curl/8.5',
        method: 'POST',
        path: '/Checkout/PayPal/capture/b81d04f6a2/?x=1',
      }),
    );

    expect(verdict).toMatchObject({
      action: Action.Deny,
      reason: Reason.Honeypot,
      detail: HONEYPOT_RULE_TRAP,
      context: {},
    });
    expect(verdict).toHaveProperty('ban', new BanRequest(86400));
    expect((verdict as { visibleContext(): object }).visibleContext()).toStrictEqual({});
  });

  it.each([
    ['an hour', 3600],
    ['for good', null],
  ])('asks for the ban it is set to, or one for good (%s)', (_name, seconds) => {
    expect(new HoneypotRule(traps, { banSeconds: seconds }).inspect(trapVisitor())).toHaveProperty(
      'ban',
      new BanRequest(seconds),
    );
  });

  it.each([
    '/',
    '/checkout/paypal/capture',
    '/api/v2/payments/apple-pay/validate-merchant',
    `${HONEYPOT_RULE_TRAP}/more`,
  ])('lets every other request through (%s)', (path) => {
    expect(new HoneypotRule(traps).inspect(trapVisitor('curl/8.5', {}, path))).toBeNull();
  });

  it.each<[string, Record<string, string>]>([
    ['no Sec-Fetch headers, as scanners send', {}],
    ['fetch() from the site', { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }],
    [
      'fetch() with mode same-origin',
      { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'same-origin' },
    ],
    [
      'fetch() typed in the console of a new tab',
      { 'sec-fetch-site': 'none', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' },
    ],
    [
      'any letter case and spaces',
      { 'sec-fetch-site': ' Same-Origin ', 'sec-fetch-dest': 'EMPTY', 'sec-fetch-mode': 'CORS' },
    ],
  ])('bans a request a script of the site made, or one without Sec-Fetch headers (%s)', (_name, headers) => {
    expect(new HoneypotRule(traps).inspect(trapVisitor('Mozilla/5.0', headers))).toHaveProperty(
      'ban',
      new BanRequest(86400),
    );
  });

  it.each<[string, Record<string, string>, string]>([
    [
      'an <img> on another site',
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' },
      'Sec-Fetch-Site cross-site, Sec-Fetch-Dest image, Sec-Fetch-Mode no-cors',
    ],
    [
      'a link followed from another site',
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' },
      'Sec-Fetch-Site cross-site, Sec-Fetch-Dest document, Sec-Fetch-Mode navigate',
    ],
    [
      'fetch() from a sibling subdomain',
      { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' },
      'Sec-Fetch-Site same-site, Sec-Fetch-Dest empty, Sec-Fetch-Mode cors',
    ],
    [
      'an <img> in a comment on the site',
      { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' },
      'Sec-Fetch-Site same-origin, Sec-Fetch-Dest image, Sec-Fetch-Mode no-cors',
    ],
    [
      'an <a ping> in a comment on the site',
      { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'no-cors' },
      'Sec-Fetch-Site same-origin, Sec-Fetch-Dest empty, Sec-Fetch-Mode no-cors',
    ],
    [
      'a <link rel=prefetch> on the site',
      {
        'sec-fetch-site': 'same-origin',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-purpose': 'prefetch',
      },
      'Sec-Fetch-Site same-origin, Sec-Fetch-Dest empty, Sec-Fetch-Mode cors, Sec-Purpose prefetch',
    ],
    [
      'a prefetch without Sec-Fetch headers',
      { 'sec-purpose': 'prefetch' },
      'Sec-Fetch-Site -, Sec-Fetch-Dest -, Sec-Fetch-Mode -, Sec-Purpose prefetch',
    ],
    [
      'a link opened from a mail',
      { 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' },
      'Sec-Fetch-Site none, Sec-Fetch-Dest document, Sec-Fetch-Mode navigate',
    ],
    [
      'no mode',
      { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' },
      'Sec-Fetch-Site same-origin, Sec-Fetch-Dest empty, Sec-Fetch-Mode -',
    ],
    [
      'a destination alone',
      { 'sec-fetch-dest': 'script' },
      'Sec-Fetch-Site -, Sec-Fetch-Dest script, Sec-Fetch-Mode -',
    ],
    [
      'a site alone',
      { 'sec-fetch-site': 'cross-site' },
      'Sec-Fetch-Site cross-site, Sec-Fetch-Dest -, Sec-Fetch-Mode -',
    ],
    ['a mode alone', { 'sec-fetch-mode': 'cors' }, 'Sec-Fetch-Site -, Sec-Fetch-Dest -, Sec-Fetch-Mode cors'],
    // The trade-off: a scanner saying so escapes the ban, not the denial.
    [
      'a scanner forging cross-site',
      { 'sec-fetch-site': 'cross-site' },
      'Sec-Fetch-Site cross-site, Sec-Fetch-Dest -, Sec-Fetch-Mode -',
    ],
  ])(
    'denies without a ban what a browser fetched for another site, as a page part, a ping or a prefetch (%s)',
    (_name, headers, says) => {
      expect(new HoneypotRule(traps).inspect(trapVisitor('Mozilla/5.0', headers))).toMatchObject({
        action: Action.Deny,
        reason: Reason.Honeypot,
        ban: null,
        detail: `${HONEYPOT_RULE_TRAP}, ${says}: a browser's request, not banned`,
      });
    },
  );

  it('bans what a browser fetched for another site once set to', () => {
    const embedded = trapVisitor('Mozilla/5.0', {
      'sec-fetch-site': 'cross-site',
      'sec-fetch-dest': 'image',
      'sec-fetch-mode': 'no-cors',
    });
    const sibling = trapVisitor('Mozilla/5.0', {
      'sec-fetch-site': 'same-site',
      'sec-fetch-dest': 'empty',
      'sec-fetch-mode': 'cors',
    });
    const comment = trapVisitor('Mozilla/5.0', {
      'sec-fetch-site': 'same-origin',
      'sec-fetch-dest': 'image',
      'sec-fetch-mode': 'no-cors',
    });
    const on = new HoneypotRule(traps, { banCrossSite: true });

    expect(new HoneypotRule(traps).inspect(embedded)).toHaveProperty('ban', null);
    expect(on.inspect(embedded)).toMatchObject({ detail: HONEYPOT_RULE_TRAP, ban: new BanRequest(86400) });
    expect(on.inspect(sibling)).toHaveProperty('ban', new BanRequest(86400));
    // A page of the site itself is not another site's.
    expect(on.inspect(comment)).toHaveProperty('ban', null);
  });

  it.each([
    ['a day set', 86400, HoneypotRule.CLAIMED_CRAWLER_SECONDS],
    ['for good set', null, HoneypotRule.CLAIMED_CRAWLER_SECONDS],
    ['less set', 60, 60],
  ])('bans a client claiming to be a trusted crawler for 10 minutes at most (%s)', (_name, seconds, asked) => {
    const verdict = new HoneypotRule(traps, { banSeconds: seconds, crawlers: TrustedBot.defaults() }).inspect(
      trapVisitor(GOOGLEBOT),
    );

    expect(verdict).toMatchObject({
      action: Action.Deny,
      reason: Reason.Honeypot,
      detail: `${HONEYPOT_RULE_TRAP}, claims google unverified`,
      ban: new BanRequest(asked),
    });
  });

  it('exempts no crawler unless given: a claimed Googlebot is banned a full day', () => {
    expect(new HoneypotRule(traps).inspect(trapVisitor(GOOGLEBOT))).toMatchObject({
      detail: HONEYPOT_RULE_TRAP,
      ban: new BanRequest(86400),
    });
  });

  it('takes the crawlers it is given, and none spares no one', () => {
    const stage = new HoneypotRule(traps, { crawlers: [new TrustedBot('uptime', ['UptimeBot'], ['uptime.example'])] });

    expect(stage.inspect(trapVisitor('UptimeBot/1.0'))).toHaveProperty('ban', new BanRequest(600));
    expect(stage.inspect(trapVisitor('Googlebot/2.1'))).toHaveProperty('ban', new BanRequest(86400));
    expect(new HoneypotRule(traps, { crawlers: [] }).inspect(trapVisitor('Googlebot/2.1'))).toHaveProperty(
      'ban',
      new BanRequest(86400),
    );
  });

  it('reads the trap file when a request reaches it, and does nothing without one', async () => {
    const path = join(tmpdir(), `shieldon-honeypot-${randomBytes(6).toString('hex')}.json`);
    const file = new TrapFile(path);
    const stage = new HoneypotRule(file);

    expect(await stage.inspect(trapVisitor())).toBeNull();

    await file.write(traps);

    expect((await stage.inspect(trapVisitor()))?.reason).toBe(Reason.Honeypot);

    await writeFile(path, '{"version": 1');

    expect(await stage.inspect(trapVisitor())).toBeNull();

    await unlink(path);
  });

  it.each<[string, HoneypotRuleOptions, string]>([
    ['no time', { banSeconds: 0 }, 'between 1 and 3153600000 seconds (null for good), 0 given'],
    ['over a hundred years', { banSeconds: 3_153_600_001 }, 'between 1 and 3153600000'],
    [
      'a crawler name',
      { banSeconds: 86400, crawlers: ['google'] as unknown as TrustedBot[] },
      'must be TrustedBot instances',
    ],
  ])('refuses a ban out of range or a crawler that is not one (%s)', (_name, options, message) => {
    expect(() => new HoneypotRule(traps, options)).toThrow(InvalidArgumentError);
    expect(() => new HoneypotRule(traps, options)).toThrow(message);
  });

  it.each([0, -5, 3_153_600_001])('refuses a ban request out of range (%i)', (seconds) => {
    expect(() => BanRequest.for(seconds)).toThrow(
      new InvalidArgumentError(
        `A ban must last between 1 and 3153600000 seconds (null for good), ${String(seconds)} given.`,
      ),
    );
  });

  it('makes ban requests for a while and for good', () => {
    expect(BanRequest.for(60).seconds).toBe(60);
    expect(BanRequest.forGood().seconds).toBeNull();
    expect(BanRequest.for(60)).toMatchObject({ after: 1, within: null });
  });

  it('makes a ban request that waits for several requests within a window', () => {
    expect(BanRequest.for(60).waitingFor(3, 600)).toMatchObject({ seconds: 60, after: 3, within: 600 });
    // A ban at the first request has no window to count in.
    expect(new BanRequest(60, 1, 600).within).toBeNull();
    expect(BanRequest.forGood().waitingFor(BanRequest.MAX_AFTER, BanRequest.MAX_WITHIN)).toMatchObject({
      after: 100,
      within: 86400,
    });
  });

  it.each<[string, number, number | null, string]>([
    ['no request', 0, 600, 'A ban may wait for between 1 and 100 requests, 0 given.'],
    ['too many', 101, 600, 'A ban may wait for between 1 and 100 requests, 101 given.'],
    [
      'no window',
      3,
      null,
      'A ban that waits for 3 requests needs a window of between 1 and 86400 seconds, none given.',
    ],
    ['a window of nothing', 3, 0, 'needs a window of between 1 and 86400 seconds, 0 given.'],
    ['a window over a day', 2, 86401, 'needs a window of between 1 and 86400 seconds, 86401 given.'],
  ])('refuses a wait out of range (%s)', (_name, after, within, message) => {
    expect(() => new BanRequest(60, after, within)).toThrow(InvalidArgumentError);
    expect(() => new BanRequest(60, after, within)).toThrow(message);
  });
});

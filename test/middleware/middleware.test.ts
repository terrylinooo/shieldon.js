import { once } from 'node:events';
import { createServer, ServerResponse, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResolveChallenge } from '../../src/actions/resolve-challenge.js';
import type { CaptchaInterface } from '../../src/captcha/captcha-interface.js';
import { ProofOfWorkCaptcha } from '../../src/captcha/proof-of-work-captcha.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Firewall } from '../../src/firewall.js';
import { VisitorFactory } from '../../src/http/visitor-factory.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import type { Stage } from '../../src/inspection/stage.js';
import type { FormOptions } from '../../src/captcha/form-options.js';
import { Verdict } from '../../src/inspection/verdict.js';
import type { Visitor } from '../../src/inspection/visitor.js';
import { shieldonMiddleware, type NextFunction } from '../../src/middleware/connect.js';
import { shieldonHandler, type ShieldonHandlerOptions } from '../../src/middleware/node-handler.js';
import { duration, textDirection, textLookup } from '../../src/middleware/pages.js';
import { returnPath } from '../../src/middleware/return-path.js';
import { Shield, verdictOf, type ShieldonOptions } from '../../src/middleware/shield.js';
import { Rule } from '../../src/rules/rule.js';
import { TemporaryBans } from '../../src/rules/temporary-bans.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { sha256Hex } from '../../src/support/crypto.js';
import { FakeCaptcha } from '../fakes/fake-captcha.js';

/** A stage that gives one verdict to every visitor, or none. */
class FixedStage implements Stage {
  constructor(private readonly verdict: Verdict | null) {}

  inspect(): Verdict | null {
    return this.verdict;
  }
}

/** A CAPTCHA with styles of its own, as the slider puzzle has. */
class StyledCaptcha extends FakeCaptcha {
  styles(): string {
    return '.puzzle { color: red; } </style><script>';
  }
}

interface Answer {
  status: number;
  headers: Headers;
  body: string;
}

const servers: Server[] = [];

/** Starts a server on a free local port and returns its base URL. */
async function serve(listener: (req: IncomingMessage, res: ServerResponse) => unknown): Promise<string> {
  const server = createServer((req, res) => {
    void listener(req, res);
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

async function request(url: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(url, { redirect: 'manual', ...init });

  return { status: response.status, headers: response.headers, body: await response.text() };
}

function post(url: string, fields: Record<string, string>, headers: Record<string, string> = {}): Promise<Answer> {
  return request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields).toString(),
  });
}

/** The app behind the firewall: says hello and which verdict let it through. */
function app(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('Content-Type', 'text/plain');
  res.end(`hello ${verdictOf(req)?.action ?? 'none'}`);
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(async (server) => {
      server.close();
      await once(server, 'close');
    }),
  );
});

describe('shieldonHandler', () => {
  let clock: FrozenClock;
  let rules: InMemoryRuleRepository;
  let pipeline: InspectionPipeline;
  let firewall: Firewall;
  let captcha: FakeCaptcha;
  let options: ShieldonHandlerOptions;

  beforeEach(() => {
    clock = new FrozenClock(1_700_000_000);
    rules = new InMemoryRuleRepository(clock);
    pipeline = new InspectionPipeline([
      new RuleListRule(rules, clock),
      new FrequencyFilter(new InMemoryCounterStore(clock), clock, { perSecond: 2 }),
    ]);
    firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
    captcha = new FakeCaptcha();
    options = { firewall, captcha, resolve: new ResolveChallenge(rules, pipeline), clock };
  });

  it('lets an allowed request through to the app, with its verdict', async () => {
    const base = await serve(shieldonHandler(options, app));
    const answer = await request(`${base}/page`);

    expect(answer.status).toBe(200);
    expect(answer.body).toBe('hello allow');
  });

  it('answers a banned request with the rejection page, and never calls the app', async () => {
    const listener = vi.fn(app);
    await rules.save(Rule.deny('127.0.0.1', Reason.ManualBan, clock.now()));
    const base = await serve(
      shieldonHandler({ ...options, showReason: true, contactUrl: 'mailto:ops@example.com' }, listener),
    );

    const answer = await request(`${base}/page`);

    expect(answer.status).toBe(403);
    expect(answer.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(answer.headers.get('cache-control')).toBe('no-store, private');
    expect(answer.headers.get('retry-after')).toBeNull();
    expect(answer.body).toContain('<h1>Access denied</h1>');
    expect(answer.body).toContain('<code dir="ltr">manual_ban</code>');
    expect(answer.body).toContain('<a href="mailto:ops@example.com">Contact the site owner</a>');
    expect(listener).not.toHaveBeenCalled();
  });

  it('challenges a visitor over the limit, and lets them back in once they solve the CAPTCHA', async () => {
    const base = await serve(shieldonHandler(options, app));

    for (let i = 0; i < 2; i++) {
      expect((await request(`${base}/shop?item=1`)).status).toBe(200);
    }

    const challenge = await request(`${base}/shop?item=1`);

    expect(challenge.status).toBe(403);
    expect(challenge.headers.get('retry-after')).toBe('3600');
    expect(challenge.body).toContain('<form method="post" action="/shieldon/challenge">');
    expect(challenge.body).toContain('<input type="hidden" name="return" value="/shop?item=1">');
    expect(challenge.body).toContain('<input name="answer" aria-label="Answer">');
    expect(challenge.body).toContain('This ends in about 60 minutes.');
    expect(challenge.body).not.toContain('frequency');

    // A wrong answer: the page again, saying so, still sending the visitor back.
    const failed = await post(`${base}/shieldon/challenge`, { return: '/shop?item=1', answer: 'robot' });

    expect(failed.status).toBe(422);
    expect(failed.body).toContain('That did not work');
    expect(failed.body).toContain('value="/shop?item=1"');
    expect((await request(`${base}/shop?item=1`)).status).toBe(403);

    const passed = await post(`${base}/shieldon/challenge`, { return: '/shop?item=1', answer: 'human' });

    expect(passed.status).toBe(303);
    expect(passed.headers.get('location')).toBe('/shop?item=1');
    expect(await rules.find('127.0.0.1')).toBeNull();
    expect((await request(`${base}/shop?item=1`)).body).toBe('hello allow');
  });

  it('never sends a solved visitor off the site', async () => {
    const base = await serve(shieldonHandler(options, app));

    for (const target of ['//evil.example/x', 'https://evil.example/', '/\\evil.example', '/a b']) {
      const passed = await post(`${base}/shieldon/challenge`, { return: target, answer: 'human' });

      expect(passed.headers.get('location')).toBe('/');
    }

    expect(returnPath(`/${'a'.repeat(2048)}`)).toBe('/');
    expect(returnPath(5)).toBe('/');
    expect(returnPath('/ok?q=1')).toBe('/ok?q=1');
  });

  it('sends a solved visitor back to a path beyond ASCII, percent-encoded, after the ban is lifted', async () => {
    await rules.save(
      Rule.temporaryDeny('127.0.0.1', Reason.MinutelyLimit, clock.now(), new Date(clock.now().getTime() + 60_000)),
    );
    const base = await serve(shieldonHandler(options, app));

    // A hand-written form: a browser would have encoded the path itself.
    const passed = await post(`${base}/shieldon/challenge`, { return: '/中/頁?q=é', answer: 'human' });

    expect(passed.status).toBe(303);
    expect(passed.headers.get('location')).toBe('/%E4%B8%AD/%E9%A0%81?q=%C3%A9');
    expect(await rules.find('127.0.0.1')).toBeNull();

    expect(returnPath('/a\u0080b')).toBe('/a%C2%80b');
    expect(returnPath('/\ud83d\ude00')).toBe('/%F0%9F%98%80');
    expect(returnPath('/\ud83d')).toBe('/%EF%BF%BD');
    expect(returnPath('/%E4%B8%AD')).toBe('/%E4%B8%AD');
    // Short enough as typed, too long once encoded.
    expect(returnPath(`/${'中'.repeat(228)}`)).toBe('/');
    expect(returnPath(`/${'中'.repeat(227)}`)).toHaveLength(1 + 227 * 9);
  });

  it('limits the challenge posts of a client to 10 a minute by default, as throttle:10,1 does', async () => {
    const base = await serve(shieldonHandler(options, app));

    for (let i = 0; i < 10; i++) {
      expect((await post(`${base}/shieldon/challenge`, { answer: 'robot' })).status).toBe(422);
    }

    const throttled = await post(`${base}/shieldon/challenge`, { answer: 'human' });

    // 1_700_000_000 is 20 s into its minute.
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('retry-after')).toBe('40');
    expect(throttled.headers.get('cache-control')).toBe('no-store, private');
    expect(throttled.body).toBe('Too Many Attempts.');

    const json = await post(`${base}/shieldon/challenge`, { answer: 'human' }, { accept: 'application/json' });

    expect(json.status).toBe(429);
    expect(JSON.parse(json.body)).toEqual({ message: 'Too Many Attempts.' });
    // The posts over the limit were neither read nor checked.
    expect(captcha.verified).toBe(10);

    // Another client has a count of its own.
    const proxied = await serve(
      shieldonHandler({ ...options, visitors: new VisitorFactory({ trustedProxies: ['127.0.0.1'] }) }, app),
    );

    expect(
      (await post(`${proxied}/shieldon/challenge`, { answer: 'robot' }, { 'x-forwarded-for': '203.0.113.9' })).status,
    ).toBe(422);

    clock.advance(40);

    expect((await post(`${base}/shieldon/challenge`, { answer: 'robot' })).status).toBe(422);
  });

  it('takes a challenge limit of its own, a shared store, or none', async () => {
    const counters = new InMemoryCounterStore(clock);
    const strict = await serve(
      shieldonHandler({ ...options, challengeLimit: { attempts: 2, seconds: 10 }, counters }, app),
    );

    expect((await post(`${strict}/shieldon/challenge`, { answer: 'robot' })).status).toBe(422);
    expect((await post(`${strict}/shieldon/challenge`, { answer: 'robot' })).status).toBe(422);

    const throttled = await post(`${strict}/shieldon/challenge`, { answer: 'robot' });

    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('retry-after')).toBe('10');
    expect(await counters.get('shieldon:challenge:10:170000000:127.0.0.1')).toBe(3);

    const open = await serve(shieldonHandler({ ...options, challengeLimit: null }, app));

    for (let i = 0; i < 12; i++) {
      expect((await post(`${open}/shieldon/challenge`, { answer: 'robot' })).status).toBe(422);
    }

    // Without a clock of its own, the limit is counted on the system clock.
    const system = new Shield({ firewall, challengeLimit: { attempts: 1, seconds: 60 } });
    const base = await serve(async (req, res) => {
      if (!(await system.handle(req, res))) {
        app(req, res);
      }
    });

    expect((await post(`${base}/shieldon/challenge`, { answer: 'human' })).status).toBe(403);
    expect((await post(`${base}/shieldon/challenge`, { answer: 'human' })).status).toBe(429);
  });

  it('counts the challenge posts of an IPv6 client by its /64, or the prefix it is given', async () => {
    const counters = new InMemoryCounterStore(clock);
    const visitors = new VisitorFactory({ trustedProxies: ['127.0.0.1'] });
    const limited = await serve(
      shieldonHandler({ ...options, visitors, counters, challengeLimit: { attempts: 2, seconds: 60 } }, app),
    );
    const from = (ip: string) => post(`${limited}/shieldon/challenge`, { answer: 'robot' }, { 'x-forwarded-for': ip });

    // Two addresses of one /64 share an allowance; another /64 has its own.
    expect((await from('2001:db8:1:1::1')).status).toBe(422);
    expect((await from('2001:db8:1:1::2')).status).toBe(422);
    expect((await from('2001:db8:1:1:ffff::3')).status).toBe(429);
    expect((await from('2001:db8:1:2::1')).status).toBe(422);
    expect(await counters.get('shieldon:challenge:60:28333333:2001:db8:1:1::/64')).toBe(3);

    const whole = await serve(
      shieldonHandler(
        { ...options, visitors, counters, challengeLimit: { attempts: 1, seconds: 60, ipv6Prefix: 128 } },
        app,
      ),
    );

    expect(
      (await post(`${whole}/shieldon/challenge`, { answer: 'robot' }, { 'x-forwarded-for': '2001:db8:9::1' })).status,
    ).toBe(422);
    expect(
      (await post(`${whole}/shieldon/challenge`, { answer: 'robot' }, { 'x-forwarded-for': '2001:db8:9::2' })).status,
    ).toBe(422);

    for (const ipv6Prefix of [0, 129, 1.5]) {
      expect(() => new Shield({ firewall, challengeLimit: { attempts: 1, seconds: 60, ipv6Prefix } })).toThrow(
        new InvalidArgumentError('The challenge limit takes an IPv6 prefix of 1 to 128 bits.'),
      );
    }
  });

  it('lets a visitor solve the proof-of-work CAPTCHA through the middleware, bound to their IP address', async () => {
    const counters = new InMemoryCounterStore(clock);
    const pow = new ProofOfWorkCaptcha('a proof-of-work secret of 32 b..', counters, clock, { maxNumber: 1_000 });
    const base = await serve(shieldonHandler({ ...options, captcha: pow }, app));

    for (let i = 0; i < 2; i++) {
      await request(`${base}/shop`);
    }

    const challenge = await request(`${base}/shop`);

    expect(challenge.status).toBe(403);

    const salt = /data-salt="([a-f0-9]{32})"/.exec(challenge.body)?.[1] ?? '';
    const hash = /data-challenge="([a-f0-9]{64})"/.exec(challenge.body)?.[1] ?? '';
    const token = /name="shieldon_pow_token" value="([^"]+)"/.exec(challenge.body)?.[1] ?? '';
    let answer = -1;

    for (let n = 0; n <= 1_000 && answer === -1; n++) {
      if (sha256Hex(`${salt}${String(n)}`) === hash) {
        answer = n;
      }
    }

    expect(answer).toBeGreaterThanOrEqual(0);

    // The same answer from another address: the token is bound to the visitor's.
    const proxied = await serve(
      shieldonHandler(
        { ...options, captcha: pow, visitors: new VisitorFactory({ trustedProxies: ['127.0.0.1'] }) },
        app,
      ),
    );
    const elsewhere = await post(
      `${proxied}/shieldon/challenge`,
      { shieldon_pow: String(answer), shieldon_pow_token: token, return: '/shop' },
      { 'x-forwarded-for': '203.0.113.9' },
    );

    expect(elsewhere.status).toBe(422);

    const passed = await post(`${base}/shieldon/challenge`, {
      shieldon_pow: String(answer),
      shieldon_pow_token: token,
      return: '/shop',
    });

    expect(passed.status).toBe(303);
    expect(passed.headers.get('location')).toBe('/shop');
    expect((await request(`${base}/shop`)).body).toBe('hello allow');
  });

  it('refuses the challenge of a visitor banned for good', async () => {
    await rules.save(Rule.deny('127.0.0.1', Reason.ManualBan, clock.now()));
    const base = await serve(shieldonHandler(options, app));

    const answer = await post(`${base}/shieldon/challenge`, { answer: 'human' });

    expect(answer.status).toBe(403);
    expect(answer.body).toContain('Access denied');
    expect(answer.body).not.toContain('Reference:');
    expect(captcha.verified).toBe(0);
  });

  it('answers a client that asks for JSON with JSON', async () => {
    const base = await serve(shieldonHandler({ ...options, showReason: true }, app));
    const json = { accept: 'application/json' };

    for (let i = 0; i < 2; i++) {
      await request(`${base}/api`, { headers: json });
    }

    const challenge = await request(`${base}/api`, { headers: json });

    expect(challenge.status).toBe(403);
    expect(challenge.headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(challenge.body)).toEqual({
      message: 'Please confirm you are human.',
      action: 'challenge',
      retry_after: 3600,
      reason: 'secondly_limit',
    });

    const failed = await post(`${base}/shieldon/challenge`, { answer: 'no' }, json);

    expect(failed.status).toBe(422);
    expect(JSON.parse(failed.body)).toEqual({ message: 'The check failed. Please try again.', action: 'challenge' });

    const passed = await post(`${base}/shieldon/challenge`, { answer: 'human', return: '/api' }, json);

    expect(passed.status).toBe(200);
    expect(JSON.parse(passed.body)).toEqual({ passed: true, redirect: '/api' });

    await rules.save(Rule.deny('127.0.0.1', Reason.ManualBan, clock.now()));

    const denied = await request(`${base}/api`, { headers: { accept: 'application/problem+json, */*' } });

    expect(denied.status).toBe(403);
    expect(JSON.parse(denied.body)).toEqual({ message: 'Access denied.', action: 'deny', reason: 'manual_ban' });
  });

  it('answers a queued visitor with the queue page', async () => {
    const queued = new Firewall(
      new InspectionPipeline([
        new FixedStage(Verdict.queue(Reason.OnlineLimitReached, { position: 4, retry_after: 30 })),
      ]),
    );
    const base = await serve(shieldonHandler({ firewall: queued }, app));

    const page = await request(`${base}/`);

    expect(page.status).toBe(503);
    expect(page.headers.get('retry-after')).toBe('30');
    expect(page.body).toContain('This site is busy');
    expect(page.body).toContain('Visitors ahead of you: 4');
    expect(page.body).toContain('This ends in about 30 seconds.');

    const json = await request(`${base}/`, { headers: { accept: 'application/json' } });

    expect(JSON.parse(json.body)).toEqual({
      message: 'This site is busy. Please try again later.',
      action: 'queue',
      position: 4,
      retry_after: 30,
    });

    const plain = new Firewall(new InspectionPipeline([new FixedStage(Verdict.queue())]));
    const without = await request(`${await serve(shieldonHandler({ firewall: plain }, app))}/`);

    expect(without.body).not.toContain('Visitors ahead of you');
    expect(without.headers.get('retry-after')).toBeNull();
  });

  it('shows the rejection page to a challenged visitor when there is no CAPTCHA', async () => {
    const challenged = new Firewall(new InspectionPipeline([new FixedStage(Verdict.challenge(Reason.MinutelyLimit))]));
    const base = await serve(shieldonHandler({ firewall: challenged }, app));

    expect((await request(`${base}/`)).body).toContain('Access denied');
    expect((await post(`${base}/shieldon/challenge`, { answer: 'human' })).status).toBe(403);
    expect(captcha.verified).toBe(0);
  });

  it('translates the pages, puts the nonce and the CAPTCHA styles in, and writes right to left', async () => {
    const styled = new StyledCaptcha();
    const texts = vi.fn(() => ({ 'challenge.heading': 'تحقق', 'challenge.submit': 'متابعة' }));
    const forms = vi.spyOn(styled, 'form');
    const challenged = new Firewall(new InspectionPipeline([new FixedStage(Verdict.challenge(Reason.MinutelyLimit))]));
    const base = await serve(
      shieldonHandler(
        {
          firewall: challenged,
          captcha: styled,
          resolve: new ResolveChallenge(rules, pipeline),
          locale: () => 'ar_SA',
          nonce: 'n0nce"',
          texts,
          captchaTexts: { 'image.label': 'اكتب' },
          challengePath: '/verify',
        },
        app,
      ),
    );

    const page = await request(`${base}/`);

    expect(page.body).toContain('<html lang="ar-SA" dir="rtl">');
    expect(page.body).toContain('<style nonce="n0nce&quot;">');
    expect(page.body).toContain('.puzzle { color: red; } <\\/style><script>');
    expect(page.body).toContain('<h1>تحقق</h1>');
    expect(page.body).toContain('action="/verify"');
    expect(page.body).toContain('We noticed unusual activity');
    expect(texts).toHaveBeenCalled();

    const options = (forms.mock.calls[0] as unknown[] | undefined)?.[1] as FormOptions | undefined;

    expect(options?.locale).toBe('ar-SA');
    expect(options?.nonce).toBe('n0nce"');
    expect(options?.text('image.label', 'x')).toBe('اكتب');
    expect(options?.retry).toBe(false);
  });

  it('reads the language of the pages from a tag, its script deciding', () => {
    expect(textDirection('he-IL')).toBe('rtl');
    expect(textDirection('az-Arab')).toBe('rtl');
    expect(textDirection('ug-Latn')).toBe('ltr');
    expect(textDirection('ar-u-nu-latn')).toBe('rtl');
    expect(textDirection('en')).toBe('ltr');

    const text = textLookup({});

    expect(duration(1, text)).toBe('1 second');
    expect(duration(119, text)).toBe('119 seconds');
    expect(duration(120, text)).toBe('2 minutes');
    expect(duration(61 * 60 + 1, text)).toBe('62 minutes');
    expect(duration(7199, text)).toBe('120 minutes');
    expect(duration(7200, text)).toBe('2 hours');
    expect(duration(3600 * 24 + 1, text)).toBe('25 hours');
    expect(duration(1, textLookup({ 'seconds.one': 'one second' }))).toBe('one second');
    expect(textLookup({ 'minutes.other': ':count min.' })('minutes.other', { count: 3 })).toBe('3 min.');
  });

  it('refuses a form larger than its limit, and reads no form of another type', async () => {
    const base = await serve(shieldonHandler({ ...options, maxBodyBytes: 64 }, app));

    const large = await post(`${base}/shieldon/challenge`, { answer: 'human', pad: 'x'.repeat(100) });

    expect(large.status).toBe(413);

    const chunked = await request(`${base}/shieldon/challenge`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new Blob([`answer=human&pad=${'x'.repeat(100)}`]).stream(),
      duplex: 'half',
    });

    expect(chunked.status).toBe(413);

    const json = await request(`${base}/shieldon/challenge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answer: 'human' }),
    });

    expect(json.status).toBe(422);
    expect(captcha.verified).toBe(1);
  });

  it('leaves alone the requests it is told to skip, and inspects a request once', async () => {
    const shield = new Shield({
      firewall: new Firewall(new InspectionPipeline([new IpRule({ denyAll: true })])),
      skip: (req) => req.url === '/health',
    });
    const base = await serve(async (req, res) => {
      // Two layers of the same firewall: the second finds the request inspected.
      if ((await shield.handle(req, res)) || (await shield.handle(req, res))) {
        return;
      }

      app(req, res);
    });

    expect((await request(`${base}/health`)).body).toBe('hello none');
    expect((await request(`${base}/`)).status).toBe(403);
  });

  it('reports a failure of the firewall as a 500, or to its error handler', async () => {
    const broken = new Firewall(
      new InspectionPipeline([
        {
          inspect: () => Promise.reject(new Error('the store is down')),
        },
      ]),
    );
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    try {
      const answer = await request(`${await serve(shieldonHandler({ firewall: broken }, app))}/`);

      expect(answer.status).toBe(500);
      expect(answer.body).toBe('Internal Server Error');
      expect(stderr).toHaveBeenCalledWith('Shieldon could not inspect a request: Error: the store is down\n');

      const odd = new Firewall(
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test: a stage that rejects with a value that is not an Error
        new InspectionPipeline([{ inspect: () => Promise.reject(new Map()) }]),
      );
      await request(`${await serve(shieldonHandler({ firewall: odd }, app))}/`);

      expect(stderr).toHaveBeenCalledWith(
        'Shieldon could not inspect a request: a value that is not an Error was thrown\n',
      );

      // Headers already sent by a layer before: only the end of the response is left.
      const started = await request(
        `${await serve((req, res) => {
          res.writeHead(200, { 'content-type': 'text/plain' });
          res.write('partial ');
          shieldonHandler({ firewall: broken }, app)(req, res);
        })}/`,
      );

      expect(started.body).toBe('partial Internal Server Error');
    } finally {
      stderr.mockRestore();
    }

    const onError = vi.fn((_error: unknown, _req: IncomingMessage, res: ServerResponse) => {
      res.statusCode = 503;
      res.end('later');
    });
    const handled = await request(`${await serve(shieldonHandler({ firewall: broken, onError }, app))}/`);

    expect(handled.status).toBe(503);
    expect(onError.mock.calls[0]?.[0]).toEqual(new Error('the store is down'));
  });

  it('falls back to the bare 500 when its error handler throws or rejects', async () => {
    const broken = new Firewall(
      new InspectionPipeline([{ inspect: () => Promise.reject(new Error('the store is down')) }]),
    );
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    try {
      const throwing = () => {
        throw new Error('the handler broke');
      };
      const thrown = await request(`${await serve(shieldonHandler({ firewall: broken, onError: throwing }, app))}/`);

      expect(thrown.status).toBe(500);
      expect(thrown.body).toBe('Internal Server Error');
      expect(stderr).toHaveBeenCalledWith('Shieldon could not inspect a request: Error: the handler broke\n');

      const rejecting = () => Promise.reject(new Error('the handler rejected'));
      const rejected = await request(`${await serve(shieldonHandler({ firewall: broken, onError: rejecting }, app))}/`);

      expect(rejected.status).toBe(500);
      expect(stderr).toHaveBeenCalledWith('Shieldon could not inspect a request: Error: the handler rejected\n');
    } finally {
      stderr.mockRestore();
    }
  });

  it('refuses malformed options', () => {
    expect(() => new Shield({ firewall, challengePath: 'verify' })).toThrow(InvalidArgumentError);
    expect(() => new Shield({ firewall, challengePath: '/verify?x=1' })).toThrow('The challenge path must be a path');
    expect(() => new Shield({ firewall, contactUrl: 'javascript:alert(1)' })).toThrow(
      'The contact URL must be an http(s) or mailto URL, or a path.',
    );
    expect(() => new Shield({ firewall, maxBodyBytes: 0 })).toThrow('at least 1');
    expect(() => new Shield({ firewall, maxBodyBytes: 1.5 })).toThrow('at least 1');
    expect(() => new Shield({ firewall, captcha })).toThrow(
      'Give both the CAPTCHA and the challenge resolver, or neither.',
    );
    expect(() => new Shield({ firewall, resolve: new ResolveChallenge(rules, pipeline), captcha: null })).toThrow(
      InvalidArgumentError,
    );

    for (const challengeLimit of [
      { attempts: 0, seconds: 60 },
      { attempts: 10, seconds: 0 },
      { attempts: 1.5, seconds: 60 },
      { attempts: 10, seconds: Number.NaN },
    ]) {
      expect(() => new Shield({ firewall, challengeLimit })).toThrow(
        'The challenge limit takes whole numbers of attempts and seconds, each at least 1.',
      );
    }
    expect(new Shield({ firewall, contactUrl: '/contact', challengePath: '/verify' })).toBeInstanceOf(Shield);
  });

  it('reads the client from the visitor factory and the session from the app', async () => {
    const seen: Visitor[] = [];
    const recording = new Firewall(
      new InspectionPipeline([
        {
          inspect: (visitor: Visitor) => {
            seen.push(visitor);

            return null;
          },
        },
      ]),
    );
    const base = await serve(
      shieldonHandler(
        {
          firewall: recording,
          visitors: new VisitorFactory({ trustedProxies: ['127.0.0.1'] }),
          sessionId: () => 'session-1',
        },
        app,
      ),
    );

    expect((await request(`${base}/x?y=1`, { headers: { 'x-forwarded-for': '203.0.113.9' } })).body).toBe(
      'hello allow',
    );
    expect(seen[0]?.ip).toBe('203.0.113.9');
    expect(seen[0]?.sessionId).toBe('session-1');
    expect(seen[0]?.path).toBe('/x');
  });
});

describe('shieldonMiddleware', () => {
  let clock: FrozenClock;
  let rules: InMemoryRuleRepository;
  let pipeline: InspectionPipeline;
  let options: ShieldonOptions;

  /** A connect-like app: the middleware, then an optional body parser's result, then the routes. */
  const connectApp = (
    middleware: (req: IncomingMessage, res: ServerResponse, next: NextFunction) => void,
    prepare: (req: IncomingMessage) => void = () => undefined,
  ): ((req: IncomingMessage, res: ServerResponse) => void) => {
    return (req, res) => {
      prepare(req);
      middleware(req, res, (error?: unknown) => {
        if (error !== undefined) {
          res.statusCode = 500;
          res.end(`error: ${(error as Error).message}`);

          return;
        }

        app(req, res);
      });
    };
  };

  beforeEach(() => {
    clock = new FrozenClock(1_700_000_000);
    rules = new InMemoryRuleRepository(clock);
    pipeline = new InspectionPipeline([new RuleListRule(rules, clock)]);
    options = {
      firewall: new Firewall(pipeline, { clock }),
      captcha: new FakeCaptcha(),
      resolve: new ResolveChallenge(rules, pipeline),
    };
  });

  it('calls next() for an allowed request and answers a banned one', async () => {
    const base = await serve(connectApp(shieldonMiddleware(options)));

    expect((await request(`${base}/`)).body).toBe('hello allow');

    await rules.save(Rule.deny('127.0.0.1', Reason.ManualBan, clock.now()));

    expect((await request(`${base}/`)).status).toBe(403);
  });

  it('passes a failure to next(error)', async () => {
    const broken = new Firewall(new InspectionPipeline([{ inspect: () => Promise.reject(new Error('down')) }]));
    const base = await serve(connectApp(shieldonMiddleware({ firewall: broken })));

    expect((await request(`${base}/`)).body).toBe('error: down');
  });

  it.each<[string, (req: IncomingMessage) => void]>([
    ['an object', (req) => Object.assign(req, { body: { answer: 'human', return: '/after' } })],
    ['a string', (req) => Object.assign(req, { body: 'answer=human&return=%2Fafter' })],
    ['a buffer', (req) => Object.assign(req, { body: Buffer.from('answer=human&return=%2Fafter') })],
  ])('reads the challenge form a body parser read as %s', async (_name, parse) => {
    await rules.save(
      Rule.temporaryDeny('127.0.0.1', Reason.MinutelyLimit, clock.now(), new Date(clock.now().getTime() + 60_000)),
    );
    const base = await serve(
      connectApp(shieldonMiddleware(options), (req) => {
        req.resume();
        parse(req);
      }),
    );

    const passed = await post(`${base}/shieldon/challenge`, { ignored: 'x' });

    expect(passed.status).toBe(303);
    expect(passed.headers.get('location')).toBe('/after');
    expect(await rules.find('127.0.0.1')).toBeNull();
  });

  it('reads the URL the client sent, before a mount point took its prefix', async () => {
    const base = await serve(
      connectApp(
        shieldonMiddleware({
          ...options,
          firewall: new Firewall(new InspectionPipeline([new FixedStage(Verdict.challenge(Reason.MinutelyLimit))])),
        }),
        (req) => Object.assign(req, { originalUrl: '/shop/cart?x=1', url: '/cart?x=1' }),
      ),
    );

    expect((await request(`${base}/cart?x=1`)).body).toContain('name="return" value="/shop/cart?x=1"');
  });

  it('is the Action the page reports', () => {
    expect(Action.Challenge).toBe('challenge');
  });
});

describe('a challenge form that cannot be read', () => {
  it('passes on the failure of the stream', async () => {
    const rules = new InMemoryRuleRepository(new FrozenClock(1_700_000_000));
    const shield = new Shield({
      firewall: new Firewall(new InspectionPipeline()),
      captcha: new FakeCaptcha(),
      resolve: new ResolveChallenge(rules, new InspectionPipeline()),
    });
    const body = new Readable({
      read() {
        this.destroy(new Error('connection reset'));
      },
    });
    const req = Object.assign(body, {
      method: 'POST',
      url: '/shieldon/challenge',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      socket: { remoteAddress: '192.0.2.1' },
    }) as unknown as IncomingMessage;

    await expect(shield.handle(req, new ServerResponse(req))).rejects.toThrow('connection reset');
  });
});

describe('a CAPTCHA that renders asynchronously', () => {
  it('waits for the form', async () => {
    const captcha: CaptchaInterface = {
      form: () => Promise.resolve('<input name="token">'),
      verify: () => Promise.resolve(false),
    };
    const firewall = new Firewall(new InspectionPipeline([new FixedStage(Verdict.challenge(Reason.MinutelyLimit))]));
    const rules = new InMemoryRuleRepository(new FrozenClock(1_700_000_000));
    const base = await serve(
      shieldonHandler({ firewall, captcha, resolve: new ResolveChallenge(rules, new InspectionPipeline()) }, app),
    );

    expect((await request(`${base}/`)).body).toContain('<input name="token">');
  });
});

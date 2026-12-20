import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { FormOptions } from '../../src/captcha/form-options.js';
import { ProofOfWorkCaptcha, type ProofOfWorkCaptchaOptions } from '../../src/captcha/proof-of-work-captcha.js';
import { signature } from '../../src/captcha/signed-token.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { sha256Hex } from '../../src/support/crypto.js';

const POW_CAPTCHA_SECRET = 'a proof-of-work secret of 32 b..';

/** The form the browser script is tested against (resources/panel/test/fixtures in the PHP repository). */
const POW_FIXTURE = new URL('../fixtures/captcha/proof-of-work-form.html', import.meta.url);

interface Challenge {
  salt: string;
  challenge: string;
  max: number;
  token: string;
}

/** The challenge's public values, read from the form as the browser does. */
function powChallenge(html: string): Challenge {
  const data = /data-salt="([^"]*)" data-challenge="([^"]*)" data-max="([^"]*)"/.exec(html);
  const token = /name="shieldon_pow_token" value="([^"]*)"/.exec(html);

  return { salt: data?.[1] ?? '', challenge: data?.[2] ?? '', max: Number(data?.[3] ?? 0), token: token?.[1] ?? '' };
}

/** Do the browser's work: the number whose hash is the challenge. */
function powSolve(html: string): string {
  const { salt, challenge, max } = powChallenge(html);

  for (let n = 0; n <= max; n++) {
    if (sha256Hex(`${salt}${String(n)}`) === challenge) {
      return String(n);
    }
  }

  throw new Error('The challenge has no solution.');
}

function powInput(html: string, answer?: string): Record<string, unknown> {
  return { shieldon_pow: answer ?? powSolve(html), shieldon_pow_token: powChallenge(html).token };
}

/** The token with one of its five parts replaced. */
function powTamper(token: string, part: number, value: string): string {
  const parts = token.split('.');

  parts[part] = value;

  return parts.join('.');
}

/** The MAC form() puts in a token, made the way it makes it. */
function powMac(...values: string[]): string {
  return signature(new TextEncoder().encode(POW_CAPTCHA_SECRET), 'shieldon-pow-captcha-v1', values);
}

describe('ProofOfWorkCaptcha', () => {
  let clock: FrozenClock;
  let counters: InMemoryCounterStore;
  let captcha: ProofOfWorkCaptcha;
  let visitor: Visitor;

  beforeEach(() => {
    clock = new FrozenClock(1_728_000_000);
    counters = new InMemoryCounterStore(clock);
    // The lowest difficulty keeps the search in these tests short.
    captcha = new ProofOfWorkCaptcha(POW_CAPTCHA_SECRET, counters, clock, { maxNumber: 1_000, ttl: 300 });
    visitor = new Visitor('192.0.2.1');
  });

  it('renders the challenge, a status line, the fields, the script and a fallback', () => {
    const html = captcha.form(visitor, new FormOptions());
    const challenge = powChallenge(html);

    expect(html.startsWith('<div class="shieldon-pow-captcha" data-salt="')).toBe(true);
    expect(html).toContain(
      'data-max="1000" data-submit="auto" data-working="Checking your browser…" data-done="Done. Continuing…"',
    );
    expect(html).toContain('data-ready="Done. Press the button to continue."');
    expect(html).toContain('data-failed="Your browser could not finish the check. Send the form to try a new one."');
    // Until the script replaces it, the status says a script should run
    // here and what to do when it does not: no <noscript> besides.
    expect(html).toContain(
      '<p class="shieldon-pow-status" role="status" aria-live="polite">This check runs a script in your browser. If this message stays, JavaScript is off or blocked: turn it on and reload the page, or, if it is on, the site&apos;s security settings are blocking the check; please contact the site.</p>',
    );
    expect(html).toContain('<input type="hidden" name="shieldon_pow" value="">');
    expect(html).toContain('</div><script>(function (shieldonElement) {');
    expect(html).toContain('function challengeForm(container, go)');
    expect(html).toContain('function solve(salt, challenge, max)');
    expect(html.endsWith('})(document.currentScript.previousElementSibling);\n</script>')).toBe(true);
    expect(html).not.toContain('<noscript>');
    expect(challenge.salt).toMatch(/^[a-f0-9]{32}$/);
    expect(challenge.challenge).toMatch(/^[a-f0-9]{64}$/);
    expect(challenge.max).toBe(1_000);
    expect(challenge.token).toMatch(
      new RegExp(`^${challenge.salt}\\.1728000300\\.1000\\.${challenge.challenge}\\.[\\w-]{43}$`),
    );
  });

  it('waits for the visitor after a failed try', () => {
    expect(captcha.form(visitor, new FormOptions({ retry: true }))).toContain('data-max="1000" data-submit="manual"');
  });

  it('draws a new salt and number for every form', () => {
    const first = powChallenge(captcha.form(visitor, new FormOptions()));
    const second = powChallenge(captcha.form(visitor, new FormOptions()));

    expect(second.salt).not.toBe(first.salt);
    expect(second.challenge).not.toBe(first.challenge);
  });

  it('adds the CSP nonce to the script and escapes the translated texts', () => {
    const html = captcha.form(
      visitor,
      new FormOptions({
        locale: 'ja',
        nonce: '"n0nce"',
        text: {
          'pow.blocked': '<script>',
          'pow.working': '<b>確認中</b>',
          'pow.done': 'a&b',
          'pow.ready': "it's",
          'pow.failed': '"failed"',
        },
      }),
    );

    expect(html).toContain('<script nonce="&quot;n0nce&quot;">(function (shieldonElement) {');
    expect(html).toContain(
      'data-working="&lt;b&gt;確認中&lt;/b&gt;" data-done="a&amp;b" data-ready="it&apos;s" data-failed="&quot;failed&quot;"',
    );
    expect(html).toContain('aria-live="polite">&lt;script&gt;</p>');
  });

  it('renders what the browser script is tested against', async () => {
    // The fixture is a form rendered by the PHP class, with the script
    // left out. Comparing the markup around the random values keeps the
    // two in step, and the PHP fixture's token verifies here.
    const shape = (html: string): string =>
      html
        .replace(/<script>[\s\S]*<\/script>/, '<script></script>')
        .replace(/"[a-f0-9]{32}"/g, '"SALT"')
        .replace(/"[a-f0-9]{64}"/g, '"CHALLENGE"')
        .replace(/value="[a-f0-9]{32}\.[^"]+"/g, 'value="TOKEN"');
    const fixture = readFileSync(POW_FIXTURE, 'utf8').trim();

    expect(shape(fixture)).toBe(shape(captcha.form(visitor, new FormOptions())));
    // The script's tests find 301 for it, and this driver takes 301.
    expect(powSolve(fixture)).toBe('301');
    expect(await captcha.verify(visitor, powInput(fixture, '301'))).toBe(true);
  });

  it('accepts the number that hashes to the challenge, once', async () => {
    const input = powInput(captcha.form(visitor, new FormOptions()));

    expect(await captcha.verify(visitor, input)).toBe(true);
    expect(await captcha.verify(visitor, input)).toBe(false);
  });

  it.each([0, 1_000])('accepts a solution at either end of the range (%s)', async (n) => {
    // A form whose secret number is known: the challenge is rebuilt and
    // re-signed the way form() does it.
    const { salt } = powChallenge(captcha.form(visitor, new FormOptions()));
    const challenge = sha256Hex(`${salt}${String(n)}`);
    const token = [salt, '1728000300', '1000', challenge, powMac(salt, '1728000300', '1000', challenge, '192.0.2.1')];

    expect(await captcha.verify(visitor, { shieldon_pow: String(n), shieldon_pow_token: token.join('.') })).toBe(true);
  });

  it('spends the token on a wrong number', async () => {
    const html = captcha.form(visitor, new FormOptions());
    const wrong = String((Number(powSolve(html)) + 1) % 1_001);

    expect(await captcha.verify(visitor, powInput(html, wrong))).toBe(false);
    expect(await captcha.verify(visitor, powInput(html))).toBe(false);
  });

  it('refuses a number above the maximum even when it hashes right', async () => {
    // Found by searching past the maximum: a token whose challenge is the
    // hash of 1001 is refused although the hash matches.
    const { salt } = powChallenge(captcha.form(visitor, new FormOptions()));
    const challenge = sha256Hex(`${salt}1001`);
    const mac = powMac(salt, '1728000300', '1000', challenge, '192.0.2.1');

    expect(
      await captcha.verify(visitor, {
        shieldon_pow: '1001',
        shieldon_pow_token: [salt, '1728000300', '1000', challenge, mac].join('.'),
      }),
    ).toBe(false);
  });

  it('refuses a token issued to another IP address without spending it', async () => {
    const input = powInput(captcha.form(visitor, new FormOptions()));

    expect(await captcha.verify(new Visitor('192.0.2.2'), input)).toBe(false);
    expect(await captcha.verify(visitor, input)).toBe(true);
  });

  it('refuses an expired token', async () => {
    const input = powInput(captcha.form(visitor, new FormOptions()));
    clock.advance(300);

    expect(await captcha.verify(visitor, input)).toBe(false);
  });

  it('accepts a token until its last second', async () => {
    const input = powInput(captcha.form(visitor, new FormOptions()));
    clock.advance(299);

    expect(await captcha.verify(visitor, input)).toBe(true);
  });

  it.each([
    ['in step', 0, true],
    ['the most skew allowed', ProofOfWorkCaptcha.CLOCK_SKEW, true],
    ['one second more', ProofOfWorkCaptcha.CLOCK_SKEW + 1, false],
  ])('allows a few seconds of clock skew between servers, no more (%s)', async (_name, ahead, passes) => {
    // Issued by a server whose clock runs ahead of this one.
    const other = new ProofOfWorkCaptcha(POW_CAPTCHA_SECRET, counters, new FrozenClock(1_728_000_000 + ahead), {
      maxNumber: 1_000,
      ttl: 300,
    });

    expect(await captcha.verify(visitor, powInput(other.form(visitor, new FormOptions())))).toBe(passes);
  });

  it('refuses a token that expires later than the lifetime allows', async () => {
    // A secret shared with a driver configured with a longer lifetime
    // signs tokens this one must not honour.
    const longer = new ProofOfWorkCaptcha(POW_CAPTCHA_SECRET, counters, clock, { maxNumber: 1_000, ttl: 3_600 });
    const input = powInput(longer.form(visitor, new FormOptions()));

    expect(await captcha.verify(visitor, input)).toBe(false);
    expect(await longer.verify(visitor, input)).toBe(true);
  });

  it.each<[string, number, (value: string) => string]>([
    ['another salt', 0, () => 'a'.repeat(32)],
    ['a later expiry', 1, (expires) => String(Number(expires) + 60)],
    ['another maximum', 2, () => '999'],
    ['an easier challenge', 3, () => sha256Hex('a known input')],
    ['another MAC', 4, () => 'A'.repeat(43)],
  ])(
    'refuses a token signed with another secret or tampered with, without spending it (%s)',
    async (_name, part, value) => {
      const html = captcha.form(visitor, new FormOptions());
      const input = powInput(html);
      const token = String(input['shieldon_pow_token']);
      const tampered = powTamper(token, part, value(token.split('.')[part] ?? ''));

      expect(tampered).not.toBe(token);
      expect(await captcha.verify(visitor, { ...input, shieldon_pow_token: tampered })).toBe(false);
      expect(await counters.get(`shieldon:captcha:pow:${powChallenge(html).salt}`)).toBe(0);
      expect(await captcha.verify(visitor, input)).toBe(true);
    },
  );

  it('refuses a token from a driver with another secret', async () => {
    const other = new ProofOfWorkCaptcha('x'.repeat(32), counters, clock, { maxNumber: 1_000 });
    const html = other.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, powInput(html))).toBe(false);
    expect(await counters.get(`shieldon:captcha:pow:${powChallenge(html).salt}`)).toBe(0);
  });

  it.each<[string, (input: Record<string, unknown>) => Record<string, unknown>]>([
    ['nothing', () => ({})],
    ['no token', (input) => ({ shieldon_pow: input['shieldon_pow'] })],
    ['no answer', (input) => ({ shieldon_pow_token: input['shieldon_pow_token'] })],
    ['array answer', (input) => ({ ...input, shieldon_pow: [input['shieldon_pow']] })],
    ['array token', (input) => ({ ...input, shieldon_pow_token: [input['shieldon_pow_token']] })],
    ['empty answer', (input) => ({ ...input, shieldon_pow: '' })],
    ['negative answer', (input) => ({ ...input, shieldon_pow: '-1' })],
    ['leading zero', (input) => ({ ...input, shieldon_pow: `0${String(input['shieldon_pow'])}` })],
    ['spaces', (input) => ({ ...input, shieldon_pow: ` ${String(input['shieldon_pow'])}` })],
    ['trailing newline', (input) => ({ ...input, shieldon_pow: `${String(input['shieldon_pow'])}\n` })],
    ['decimal', (input) => ({ ...input, shieldon_pow: `${String(input['shieldon_pow'])}.0` })],
    ['oversized answer', (input) => ({ ...input, shieldon_pow: '9'.repeat(100_000) })],
    ['malformed token', (input) => ({ ...input, shieldon_pow_token: 'not a token' })],
    ['token with a newline', (input) => ({ ...input, shieldon_pow_token: `${String(input['shieldon_pow_token'])}\n` })],
    [
      'oversized token',
      (input) => ({ ...input, shieldon_pow_token: `${String(input['shieldon_pow_token'])}${'a'.repeat(100_000)}` }),
    ],
    [
      'upper-case challenge',
      (input) => {
        const token = String(input['shieldon_pow_token']);

        return { ...input, shieldon_pow_token: powTamper(token, 3, (token.split('.')[3] ?? '').toUpperCase()) };
      },
    ],
  ])('refuses missing, malformed or oversized fields without spending the token (%s)', async (_name, change) => {
    const html = captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, change(powInput(html)))).toBe(false);
    expect(await captcha.verify(visitor, powInput(html))).toBe(true);
  });

  it('uses the default difficulty when none is given', () => {
    const plain = new ProofOfWorkCaptcha(POW_CAPTCHA_SECRET, counters, clock);

    expect(powChallenge(plain.form(visitor, new FormOptions())).max).toBe(ProofOfWorkCaptcha.DEFAULT_MAX_NUMBER);
    expect(ProofOfWorkCaptcha.DEFAULT_MAX_NUMBER).toBe(250_000);
  });

  it.each([ProofOfWorkCaptcha.MIN_MAX_NUMBER, ProofOfWorkCaptcha.MAX_MAX_NUMBER])(
    'accepts the extreme difficulties (%s)',
    (max) => {
      const extreme = new ProofOfWorkCaptcha(POW_CAPTCHA_SECRET, counters, clock, { maxNumber: max });

      expect(powChallenge(extreme.form(visitor, new FormOptions())).max).toBe(max);
    },
  );

  it.each<[string, ProofOfWorkCaptchaOptions & { secret?: string }, string]>([
    ['short secret', { secret: 's'.repeat(15) }, 'The proof-of-work CAPTCHA secret must be at least 16 bytes long.'],
    [
      'too easy',
      { maxNumber: 999 },
      'The proof-of-work CAPTCHA difficulty must be between 1000 and 10000000, 999 given.',
    ],
    [
      'too hard',
      { maxNumber: 10_000_001 },
      'The proof-of-work CAPTCHA difficulty must be between 1000 and 10000000, 10000001 given.',
    ],
    ['no lifetime', { ttl: 0 }, 'The proof-of-work CAPTCHA lifetime must be at least one second, 0 given.'],
  ])('rejects unsafe options (%s)', (_name, { secret, ...options }, message) => {
    const make = (): ProofOfWorkCaptcha =>
      new ProofOfWorkCaptcha(secret ?? POW_CAPTCHA_SECRET, counters, clock, options);

    expect(make).toThrow(InvalidArgumentError);
    expect(make).toThrow(message);
  });
});

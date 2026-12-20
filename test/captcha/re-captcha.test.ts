import { beforeEach, describe, expect, it } from 'vitest';
import { FormOptions } from '../../src/captcha/form-options.js';
import { ReCaptcha } from '../../src/captcha/re-captcha.js';
import { ReCaptchaV3 } from '../../src/captcha/re-captcha-v3.js';
import { Turnstile } from '../../src/captcha/turnstile.js';
import type { FormPoster } from '../../src/contracts/form-poster.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { FakeFormPoster } from '../fakes/fake-form-poster.js';

describe('ReCaptcha, ReCaptchaV3 and Turnstile', () => {
  let poster: FakeFormPoster;
  let visitor: Visitor;

  beforeEach(() => {
    poster = new FakeFormPoster();
    visitor = new Visitor('2001:DB8::1');
  });

  it('renders the reCAPTCHA v2 widget in the visitor language', () => {
    const html = new ReCaptcha(poster, 'site"key', 'secret').form(
      visitor,
      new FormOptions({ locale: 'zh_TW', nonce: 'n0nce' }),
    );

    expect(html).toContain('<div class="g-recaptcha" data-sitekey="site&quot;key"></div>');
    expect(html).toContain('src="https://www.google.com/recaptcha/api.js?hl=zh-TW" async defer nonce="n0nce"');
    expect(html).toContain('<noscript>');
  });

  it('renders the reCAPTCHA v3 token script with safe literals', () => {
    const html = new ReCaptchaV3(poster, '</script>', 'secret', { action: 'login/check' }).form(
      visitor,
      new FormOptions({ locale: 'ja' }),
    );

    expect(html).toContain('name="g-recaptcha-response"');
    expect(html).toContain('api.js?render=%3C%2Fscript%3E&amp;hl=ja"');
    expect(html).toContain('grecaptcha.execute("\\u003C\\/script\\u003E", { action: "login\\/check" })');
    expect(html).toContain("typeof grecaptcha === 'undefined'");
    expect(html).not.toContain('nonce=');
  });

  it('adds the CSP nonce to both reCAPTCHA v3 scripts', () => {
    const html = new ReCaptchaV3(poster, 'key', 'secret').form(visitor, new FormOptions({ nonce: 'abc' }));

    expect(html.match(/<script[^>]* nonce="abc">/g)).toHaveLength(2);
  });

  it('waits for the visitor on every page, so a failed try cannot loop', () => {
    // The reCAPTCHA v3 script only asks Google for a token when the
    // visitor sends the form; it never sends the form by itself, so the
    // page after a failed try (retry) needs nothing different.
    const captcha = new ReCaptchaV3(poster, 'key', 'secret');
    const html = captcha.form(visitor, new FormOptions({ locale: 'en' }));

    expect(captcha.form(visitor, new FormOptions({ locale: 'en', retry: true }))).toBe(html);
    expect(html.split('form.submit()')).toHaveLength(2);
    expect(html.indexOf("form.addEventListener('submit'")).toBeLessThan(html.indexOf('form.submit()'));
  });

  it('renders the Turnstile widget', () => {
    const html = new Turnstile(poster, 'key', 'secret').form(
      visitor,
      new FormOptions({ locale: 'zh-TW', nonce: 'abc' }),
    );

    expect(html).toContain('<div class="cf-turnstile" data-sitekey="key" data-language="zh-tw"></div>');
    expect(html).toContain('src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer nonce="abc"');
  });

  it('falls back to English for a malformed locale', () => {
    expect(new FormOptions({ locale: '"><script>' }).locale).toBe('en');
    expect(new FormOptions({ locale: 'zh_Hant_TW' }).locale).toBe('zh-Hant-TW');
    expect(new FormOptions().locale).toBe('en');
    expect(new FormOptions({ locale: 'en\n' }).locale).toBe('en');
  });

  it('reads the texts from an object or a map, and falls back to the default', () => {
    expect(new FormOptions({ text: new Map([['a', 'b']]) }).text('a', 'x')).toBe('b');
    expect(new FormOptions({ text: { a: 'b' } }).text('c', 'x')).toBe('x');
    expect(new FormOptions({ text: { a: 'b' } }).text('constructor', 'x')).toBe('x');
  });

  it.each([
    ['reCAPTCHA v2', ReCaptcha, 'g-recaptcha-response', 'https://www.google.com/recaptcha/api/siteverify'],
    ['Turnstile', Turnstile, 'cf-turnstile-response', 'https://challenges.cloudflare.com/turnstile/v0/siteverify'],
  ] as const)('verifies the token with the provider (%s)', async (_name, Driver, field, url) => {
    const captcha = new Driver(poster, 'key', 'secret');

    expect(await captcha.verify(visitor, { [field]: 'token' })).toBe(true);
    expect(poster.posts).toEqual([[url, { secret: 'secret', response: 'token', remoteip: '2001:db8::1' }]]);
  });

  it.each([
    ['refused', { success: false, 'error-codes': ['invalid-input-response'] }],
    ['truthy but not true', { success: 'true' }],
    ['unreachable', null],
  ])('fails when the provider refuses the token or cannot be reached (%s)', async (_name, reply) => {
    poster.reply = reply;

    expect(await new ReCaptcha(poster, 'key', 'secret').verify(visitor, { 'g-recaptcha-response': 'token' })).toBe(
      false,
    );
    expect(await new Turnstile(poster, 'key', 'secret').verify(visitor, { 'cf-turnstile-response': 'token' })).toBe(
      false,
    );
  });

  it.each([
    ['empty', ''],
    ['array', ['token']],
    ['oversized', 'a'.repeat(4097)],
    ['oversized in UTF-8 bytes', 'é'.repeat(2049)],
    ['missing', null],
  ])('fails without asking the provider when the token is missing or oversized (%s)', async (_name, token) => {
    const captcha = new ReCaptcha(poster, 'key', 'secret');

    expect(await captcha.verify(visitor, token === null ? {} : { 'g-recaptcha-response': token })).toBe(false);
    expect(poster.posts).toEqual([]);
  });

  it('takes a token of the longest length the provider is asked about', async () => {
    expect(
      await new ReCaptcha(poster, 'key', 'secret').verify(visitor, { 'g-recaptcha-response': 'a'.repeat(4096) }),
    ).toBe(true);
  });

  it.each([
    ['person', { success: true, score: 0.9, action: 'shieldon_challenge' }, true],
    ['at the threshold', { success: true, score: 0.5, action: 'shieldon_challenge' }, true],
    ['whole score', { success: true, score: 1, action: 'shieldon_challenge' }, true],
    ['bot', { success: true, score: 0.1, action: 'shieldon_challenge' }, false],
    ['other action', { success: true, score: 0.9, action: 'login' }, false],
    ['no score', { success: true, action: 'shieldon_challenge' }, false],
    ['text score', { success: true, score: '0.9', action: 'shieldon_challenge' }, false],
    ['refused', { success: false, score: 0.9, action: 'shieldon_challenge' }, false],
  ])('passes a reCAPTCHA v3 token only with the action and a high enough score (%s)', async (_name, reply, passes) => {
    poster.reply = reply;
    const captcha = new ReCaptchaV3(poster, 'key', 'secret', { minScore: 0.5 });

    expect(await captcha.verify(visitor, { 'g-recaptcha-response': 'token' })).toBe(passes);
  });

  it.each<[string, (poster: FormPoster) => unknown]>([
    ['v2 site key', (p) => new ReCaptcha(p, ' ', 'secret')],
    ['v2 secret', (p) => new ReCaptcha(p, 'key', '')],
    ['Turnstile site key', (p) => new Turnstile(p, '', 'secret')],
    ['Turnstile secret', (p) => new Turnstile(p, 'key', ' ')],
    ['v3 score', (p) => new ReCaptchaV3(p, 'key', 'secret', { minScore: 1.5 })],
    ['v3 negative score', (p) => new ReCaptchaV3(p, 'key', 'secret', { minScore: -0.1 })],
    ['v3 action', (p) => new ReCaptchaV3(p, 'key', 'secret', { action: 'a-b' })],
  ])('rejects empty keys and bad reCAPTCHA v3 options (%s)', (_name, make) => {
    expect(() => make(poster)).toThrow(InvalidArgumentError);
  });

  it('says which reCAPTCHA v3 option is wrong, and never shows the secret', () => {
    expect(() => new ReCaptchaV3(poster, 'key', 'top-secret', { minScore: 1.5 })).toThrow(
      'The reCAPTCHA v3 score must be between 0 and 1, 1.5 given.',
    );
    expect(() => new ReCaptchaV3(poster, 'key', 'top-secret', { action: 'a-b' })).toThrow(
      'The reCAPTCHA v3 action may only contain letters, digits, "_" and "/".',
    );
    expect(() => new ReCaptcha(poster, ' ', 'top-secret')).toThrow('The CAPTCHA site key must not be empty.');
    expect(() => new ReCaptcha(poster, 'key', ' ')).toThrow('The CAPTCHA secret key must not be empty.');
  });
});

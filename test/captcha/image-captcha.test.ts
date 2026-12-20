import { beforeEach, describe, expect, it } from 'vitest';
import { FormOptions } from '../../src/captcha/form-options.js';
import { ImageCaptcha, type ImageCaptchaOptions } from '../../src/captcha/image-captcha.js';
import { decodePng } from '../../src/captcha/raster/png.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';

const IMAGE_CAPTCHA_SECRET = 'an image captcha secret of 32 b.';

function imageToken(html: string): string {
  return /name="shieldon_captcha_token" value="([^"]+)"/.exec(html)?.[1] ?? '';
}

describe('ImageCaptcha', () => {
  let clock: FrozenClock;
  let counters: InMemoryCounterStore;
  let captcha: ImageCaptcha;
  let visitor: Visitor;

  beforeEach(() => {
    clock = new FrozenClock(1_728_000_000);
    counters = new InMemoryCounterStore(clock);
    // A one-letter alphabet makes the answer known: AAAA.
    captcha = new ImageCaptcha(IMAGE_CAPTCHA_SECRET, counters, clock, { length: 4, ttl: 600, alphabet: 'A' });
    visitor = new Visitor('192.0.2.1');
  });

  it('renders a labelled image and a signed token', () => {
    const html = captcha.form(visitor, new FormOptions());

    expect(html).toContain('<label for="shieldon-captcha-answer">Type the characters shown in the image</label>');
    expect(html).toContain('id="shieldon-captcha-answer" name="shieldon_captcha" type="text" dir="ltr"');
    expect(html).toContain('alt="Distorted characters to type into the field below"');
    expect(html).toContain('width="200" height="64"');
    expect(imageToken(html)).toMatch(/^[a-f0-9]{32}\.1728000600\.[\w-]{43}\.[\w-]{43}$/);
    expect(html.replace(/src="[^"]*"/, '')).not.toContain('AAAA');

    const data = /src="data:image\/png;base64,([^"]+)"/.exec(html)?.[1] ?? '';
    const image = decodePng(Buffer.from(data, 'base64'));

    expect(image?.width).toBe(200);
    expect(image?.height).toBe(64);
  });

  it('draws the characters dark on light, crossed with noise', () => {
    const data = /src="data:image\/png;base64,([^"]+)"/.exec(captcha.form(visitor, new FormOptions()))?.[1] ?? '';
    const image = decodePng(Buffer.from(data, 'base64'));
    const greys = Array.from(image?.pixels ?? [], (pixel) => pixel & 0xff);

    // Mostly the light background, with ink and noise on it.
    expect(greys.filter((blue) => blue > 200).length).toBeGreaterThan(greys.length / 2);
    expect(greys.filter((blue) => blue < 120).length).toBeGreaterThan(200);
  });

  it('escapes the translated texts', () => {
    const html = captcha.form(
      visitor,
      new FormOptions({ locale: 'ja', text: { 'image.label': '<b>"x"</b>', 'image.alt': 'a&b' } }),
    );

    expect(html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(html).toContain('alt="a&amp;b"');
  });

  it('accepts the right answer once, in any case and with spaces', async () => {
    const token = imageToken(captcha.form(visitor, new FormOptions()));
    const input = { shieldon_captcha: ' aa\tAA\n', shieldon_captcha_token: token };

    expect(await captcha.verify(visitor, input)).toBe(true);
    expect(await captcha.verify(visitor, input)).toBe(false);
  });

  it('spends the token on a wrong answer', async () => {
    const token = imageToken(captcha.form(visitor, new FormOptions()));

    expect(await captcha.verify(visitor, { shieldon_captcha: 'AAAB', shieldon_captcha_token: token })).toBe(false);
    expect(await captcha.verify(visitor, { shieldon_captcha: 'AAAA', shieldon_captcha_token: token })).toBe(false);
  });

  it('refuses an answer of the wrong length or with letters outside ASCII', async () => {
    for (const answer of ['AAA', 'AAAAA', 'AAAá']) {
      const token = imageToken(captcha.form(visitor, new FormOptions()));

      expect(await captcha.verify(visitor, { shieldon_captcha: answer, shieldon_captcha_token: token })).toBe(false);
    }
  });

  it('refuses a token issued to another IP address without spending it', async () => {
    const token = imageToken(captcha.form(visitor, new FormOptions()));
    const input = { shieldon_captcha: 'AAAA', shieldon_captcha_token: token };

    expect(await captcha.verify(new Visitor('192.0.2.2'), input)).toBe(false);
    expect(await captcha.verify(visitor, input)).toBe(true);
  });

  it('refuses an expired token', async () => {
    const token = imageToken(captcha.form(visitor, new FormOptions()));
    clock.advance(600);

    expect(await captcha.verify(visitor, { shieldon_captcha: 'AAAA', shieldon_captcha_token: token })).toBe(false);
  });

  it.each([
    ['the most skew allowed', ImageCaptcha.CLOCK_SKEW, true],
    ['one second more', ImageCaptcha.CLOCK_SKEW + 1, false],
  ])('allows a few seconds of clock skew between servers, no more (%s)', async (_name, ahead, passes) => {
    // Issued by a server whose clock runs ahead of this one.
    const other = new ImageCaptcha(IMAGE_CAPTCHA_SECRET, counters, new FrozenClock(1_728_000_000 + ahead), {
      length: 4,
      ttl: 600,
      alphabet: 'A',
    });
    const token = imageToken(other.form(visitor, new FormOptions()));

    expect(await captcha.verify(visitor, { shieldon_captcha: 'AAAA', shieldon_captcha_token: token })).toBe(passes);
  });

  it('refuses a token signed with another secret or tampered with', async () => {
    const other = new ImageCaptcha('x'.repeat(32), counters, clock, { length: 4, alphabet: 'A' });
    const forged = imageToken(other.form(visitor, new FormOptions()));
    const token = imageToken(captcha.form(visitor, new FormOptions()));
    const [nonce = '', expires = '', tokenMac = '', answerMac = ''] = token.split('.');
    const extended = [nonce, String(Number(expires) + 60), tokenMac, answerMac].join('.');

    expect(await captcha.verify(visitor, { shieldon_captcha: 'AAAA', shieldon_captcha_token: forged })).toBe(false);
    expect(await captcha.verify(visitor, { shieldon_captcha: 'AAAA', shieldon_captcha_token: extended })).toBe(false);
    expect(await counters.get(`shieldon:captcha:${nonce}`)).toBe(0);
  });

  it.each([
    ['nothing', {}],
    ['no token', { shieldon_captcha: 'AAAA' }],
    ['no answer', { shieldon_captcha_token: `${'a'.repeat(32)}.1728000600.${'a'.repeat(43)}.${'a'.repeat(43)}` }],
    ['array answer', { shieldon_captcha: ['AAAA'], shieldon_captcha_token: 'x' }],
    ['malformed token', { shieldon_captcha: 'AAAA', shieldon_captcha_token: 'not a token' }],
  ])('refuses missing or malformed fields (%s)', async (_name, input) => {
    expect(await captcha.verify(visitor, input)).toBe(false);
  });

  it('draws from the whole alphabet', async () => {
    const whole = new ImageCaptcha(new TextEncoder().encode(IMAGE_CAPTCHA_SECRET), counters, clock);
    const html = whole.form(visitor, new FormOptions());

    expect(html).toContain('maxlength="12"');
    expect(await whole.verify(visitor, { shieldon_captcha: 'ABCDEF', shieldon_captcha_token: imageToken(html) })).toBe(
      false,
    );
  });

  it.each<[string, ImageCaptchaOptions & { secret?: string }, string]>([
    ['short secret', { secret: 'too short' }, 'The image CAPTCHA secret must be at least 16 bytes long.'],
    ['short code', { length: 3 }, 'The image CAPTCHA length must be between 4 and 12, 3 given.'],
    ['long code', { length: 13 }, 'The image CAPTCHA length must be between 4 and 12, 13 given.'],
    ['fractional code', { length: 4.5 }, 'The image CAPTCHA length must be between 4 and 12, 4.5 given.'],
    ['no lifetime', { ttl: 0 }, 'The image CAPTCHA lifetime must be at least one second, 0 given.'],
    ['too narrow', { width: 79 }, 'The image CAPTCHA must be 80 to 600 pixels wide and 30 to 200 high.'],
    ['too wide', { width: 601 }, 'The image CAPTCHA must be 80 to 600 pixels wide and 30 to 200 high.'],
    ['too low', { height: 29 }, 'The image CAPTCHA must be 80 to 600 pixels wide and 30 to 200 high.'],
    ['too high', { height: 201 }, 'The image CAPTCHA must be 80 to 600 pixels wide and 30 to 200 high.'],
    ['not a number', { height: Number.NaN }, 'The image CAPTCHA must be 80 to 600 pixels wide and 30 to 200 high.'],
    [
      'lower-case alphabet',
      { alphabet: 'abc' },
      'The image CAPTCHA alphabet may only contain upper-case letters and digits.',
    ],
    ['empty alphabet', { alphabet: '' }, 'The image CAPTCHA alphabet may only contain upper-case letters and digits.'],
  ])('rejects unsafe options (%s)', (_name, { secret, ...options }, message) => {
    const make = (): ImageCaptcha => new ImageCaptcha(secret ?? IMAGE_CAPTCHA_SECRET, counters, clock, options);

    expect(make).toThrow(InvalidArgumentError);
    expect(make).toThrow(message);
  });

  it('keeps the secret out of its errors and its fields', () => {
    expect(() => new ImageCaptcha('short secret', counters, clock)).not.toThrow(/short secret/);
    expect(JSON.stringify(captcha)).not.toContain('secret of 32');
  });

  it('draws the extreme sizes', () => {
    for (const [width, height] of [
      [80, 30],
      [600, 200],
    ] as const) {
      const html = new ImageCaptcha(IMAGE_CAPTCHA_SECRET, counters, clock, { width, height, length: 12 }).form(
        visitor,
        new FormOptions(),
      );
      const data = /src="data:image\/png;base64,([^"]+)"/.exec(html)?.[1] ?? '';

      expect(decodePng(Buffer.from(data, 'base64'))?.width).toBe(width);
    }
  });
});

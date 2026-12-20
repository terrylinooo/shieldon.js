import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import { InvalidArgumentError } from '../errors.js';
import { Timestamp } from '../clock/timestamp.js';
import type { Visitor } from '../inspection/visitor.js';
import { safeEqual } from '../support/crypto.js';
import { asciiUpper, byteLength } from '../support/php.js';
import type { CaptchaInput, CaptchaInterface } from './captcha-interface.js';
import type { FormOptions } from './form-options.js';
import { Html } from './html.js';
import { Bitmap, rgba } from './raster/bitmap.js';
import { FONT_HEIGHT, FONT_WIDTH, drawCharacter } from './raster/font.js';
import { encodePng } from './raster/png.js';
import { between, postedString, randomHex, secretBytes, signature } from './signed-token.js';

/** The settings of an ImageCaptcha (PHP named arguments). */
export interface ImageCaptchaOptions {
  /** How many characters to type, 4 to 12; 6 by default. */
  length?: number;
  /** Seconds a visitor has to answer; 600 by default. */
  ttl?: number;
  /** The image's width, 80 to 600 pixels; 200 by default. */
  width?: number;
  /** The image's height, 30 to 200 pixels; 64 by default. */
  height?: number;
  /** Upper-case letters and digits to draw from; by default all but the look-alikes (0/O, 1/I). */
  alphabet?: string;
}

/**
 * A CAPTCHA drawn in pure TypeScript: the visitor types the characters in
 * an image. It needs no third-party service and no session.
 *
 * The form carries a signed token instead of server-side state: a random
 * nonce, an expiry, an HMAC that proves Shieldon issued them to this IP,
 * and an HMAC over the same values and the answer. The answer itself is
 * never sent. Each token is good for one try: the first answer posted
 * with it spends it in the CounterStore, right or wrong, so an image
 * cannot be guessed at repeatedly or replayed. Forged tokens are refused
 * before the store is written. The store must be shared by every
 * process, as for the filters. A token dated up to CLOCK_SKEW seconds
 * beyond the lifetime passes, for servers whose clocks differ a little;
 * the expiry is signed, so this cannot lengthen a token.
 *
 * Answers are case-insensitive and ignore spaces. The default alphabet
 * leaves out look-alikes (0/O, 1/I). An image is no use to visitors who
 * cannot see it; offer them the contact link of the challenge page, or a
 * provider with an audio fallback (reCAPTCHA v2).
 *
 * Every form() call draws a new image, a few milliseconds of CPU: every
 * challenged request and every wrong answer pays it.
 */
export class ImageCaptcha implements CaptchaInterface {
  static readonly ANSWER = 'shieldon_captcha';

  static readonly TOKEN = 'shieldon_captcha_token';

  /** Seconds a token may be dated beyond the lifetime, for servers whose clocks differ. */
  static readonly CLOCK_SKEW = 5;

  private static readonly TOKEN_PATTERN = /^([a-f0-9]{32})\.(\d{1,12})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;

  readonly #secret: Uint8Array;

  private readonly length: number;

  private readonly ttl: number;

  private readonly width: number;

  private readonly height: number;

  private readonly alphabet: string;

  /**
   * @param secret At least 16 bytes, kept on the server.
   *
   * @throws {InvalidArgumentError} when an option is out of range.
   */
  constructor(
    secret: string | Uint8Array,
    private readonly counters: CounterStore,
    private readonly clock: Clock,
    options: ImageCaptchaOptions = {},
  ) {
    const length = options.length ?? 6;
    const ttl = options.ttl ?? 600;
    const width = options.width ?? 200;
    const height = options.height ?? 64;
    const alphabet = options.alphabet ?? 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    this.#secret = secretBytes(secret, 'The image CAPTCHA secret must be at least 16 bytes long.');

    if (!Number.isSafeInteger(length) || length < 4 || length > 12) {
      throw new InvalidArgumentError(`The image CAPTCHA length must be between 4 and 12, ${String(length)} given.`);
    }

    if (!Number.isSafeInteger(ttl) || ttl < 1) {
      throw new InvalidArgumentError(`The image CAPTCHA lifetime must be at least one second, ${String(ttl)} given.`);
    }

    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width < 80 ||
      width > 600 ||
      height < 30 ||
      height > 200
    ) {
      throw new InvalidArgumentError('The image CAPTCHA must be 80 to 600 pixels wide and 30 to 200 high.');
    }

    if (!/^[A-Z0-9]+$/.test(alphabet)) {
      throw new InvalidArgumentError('The image CAPTCHA alphabet may only contain upper-case letters and digits.');
    }

    this.length = length;
    this.ttl = ttl;
    this.width = width;
    this.height = height;
    this.alphabet = alphabet;
    Object.freeze(this);
  }

  form(visitor: Visitor, options: FormOptions): string {
    const code = Array.from({ length: this.length }, () =>
      this.alphabet.charAt(between(0, this.alphabet.length - 1)),
    ).join('');

    const nonce = randomHex(16);
    const expires = String(Timestamp.of(this.clock.now()) + this.ttl);
    const token = [
      nonce,
      expires,
      this.mac('token', nonce, expires, visitor.ip),
      this.mac('answer', nonce, expires, visitor.ip, code),
    ].join('.');

    return (
      '<div class="shieldon-image-captcha">' +
      `<img src="data:image/png;base64,${Buffer.from(this.draw(code)).toString('base64')}" alt="${Html.escape(
        options.text('image.alt', 'Distorted characters to type into the field below'),
      )}" width="${String(this.width)}" height="${String(this.height)}">` +
      `<label for="shieldon-captcha-answer">${Html.escape(
        options.text('image.label', 'Type the characters shown in the image'),
      )}</label>` +
      `<input id="shieldon-captcha-answer" name="${ImageCaptcha.ANSWER}" type="text" dir="ltr" required autofocus` +
      ` autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="${String(this.length * 2)}">` +
      `<input type="hidden" name="${ImageCaptcha.TOKEN}" value="${token}">` +
      '</div>'
    );
  }

  async verify(visitor: Visitor, input: CaptchaInput): Promise<boolean> {
    const answer = postedString(input, ImageCaptcha.ANSWER);
    const token = postedString(input, ImageCaptcha.TOKEN);
    const parts = token === null ? null : ImageCaptcha.TOKEN_PATTERN.exec(token);

    if (answer === null || parts === null) {
      return false;
    }

    const [, nonce = '', expires = '', tokenMac = '', answerMac = ''] = parts;
    const left = Number(expires) - Timestamp.of(this.clock.now());

    if (
      left <= 0 ||
      left > this.ttl + ImageCaptcha.CLOCK_SKEW ||
      !safeEqual(this.mac('token', nonce, expires, visitor.ip), tokenMac)
    ) {
      return false;
    }

    // Spend the token before comparing, so a wrong answer costs the image too.
    if ((await this.counters.increment(`shieldon:captcha:${nonce}`, left)) !== 1) {
      return false;
    }

    const typed = asciiUpper(answer.replace(/[ \t\n\v\f\r]+/g, ''));

    return (
      byteLength(typed) === this.length && safeEqual(this.mac('answer', nonce, expires, visitor.ip, typed), answerMac)
    );
  }

  private mac(purpose: string, ...values: string[]): string {
    return signature(this.#secret, 'shieldon-image-captcha-v1', [purpose, ...values]);
  }

  /**
   * Draw the code in the bitmap font on a small canvas, scale it up so
   * the glyphs blur and stretch, then cross it with noise.
   */
  private draw(code: string): Uint8Array {
    const step = FONT_WIDTH + 5;
    const text = new Bitmap(this.length * step + 8, FONT_HEIGHT + 10);
    const ink = rgba(15, 23, 42);

    text.fillRect(0, 0, text.width, text.height, rgba(248, 250, 252));

    code.split('').forEach((character, i) => {
      drawCharacter(text, 4 + i * step + between(-1, 2), between(1, 9), character, ink);
    });

    const image = new Bitmap(this.width, this.height);
    const noise = rgba(71, 85, 105);

    image.copyResampled(text, 0, 0, 0, 0, this.width, this.height, text.width, text.height);

    for (let i = 0; i < 5; i++) {
      image.line(0, between(0, this.height - 1), this.width - 1, between(0, this.height - 1), noise, 2);
    }

    for (let i = 0; i < Math.trunc((this.width * this.height) / 40); i++) {
      image.set(between(0, this.width - 1), between(0, this.height - 1), noise);
    }

    return encodePng(image, false);
  }
}

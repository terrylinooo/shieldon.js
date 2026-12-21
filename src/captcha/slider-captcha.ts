import { createHmac } from 'node:crypto';
import { chmod, mkdir, open, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, sep } from 'node:path';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import { InvalidArgumentError, RuntimeError } from '../errors.js';
import type { Visitor } from '../inspection/visitor.js';
import { IpAddress } from '../net/ip-address.js';
import { safeEqual } from '../support/crypto.js';
import { rtrim } from '../support/php.js';
import type { CaptchaInput, CaptchaInterface } from './captcha-interface.js';
import type { FormOptions } from './form-options.js';
import type { HasStyles } from './has-styles.js';
import { Html } from './html.js';
import { Bitmap, rgba } from './raster/bitmap.js';
import { decodePng, encodePalettePng, encodePng, readPngHeader, type PngHeader } from './raster/png.js';
import { SLIDER_SCRIPT } from './scripts/slider.js';
import { between, postedString, randomHex, secretBytes, signature } from './signed-token.js';
import { SLIDER_STYLES } from './styles/slider.js';

/** A picture as RGBA bytes: four a pixel (red, green, blue, alpha 255 opaque), row by row from the top left. */
export interface SliderImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/**
 * Reads, and optionally writes, the picture formats the built-in PNG code
 * does not: PHP's GD reads JPEG, GIF and WebP backgrounds and sends a
 * photo as JPEG. An adapter over the image library a site already uses
 * (sharp, jimp, ...):
 *
 * ```ts
 * const codec: SliderImageCodec = {
 *   decode: async (bytes) => {
 *     const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
 *     return { width: info.width, height: info.height, data };
 *   },
 *   encode: async ({ width, height, data }) => ({
 *     type: 'image/jpeg',
 *     bytes: await sharp(data, { raw: { width, height, channels: 4 } }).jpeg({ quality: 70 }).toBuffer(),
 *   }),
 * };
 * ```
 */
export interface SliderImageCodec {
  /**
   * The picture in a background file, or null (or a throw) when the
   * codec does not read it. Called for each background the built-in PNG
   * decoder does not take (not a PNG, or an interlaced one): once in
   * create(), to check it, and once per process when it is first drawn.
   */
  decode(bytes: Uint8Array): SliderImage | null | Promise<SliderImage | null>;
  /**
   * The picture to send, cut from a background, with its MIME type
   * ("image/jpeg"); without it a 256-colour PNG is sent. A drawn picture
   * (no backgrounds) is always sent as PNG, as in PHP.
   */
  encode?(image: SliderImage): EncodedSliderImage | Promise<EncodedSliderImage>;
}

/** A picture encoded by a SliderImageCodec: its MIME type and bytes. */
export interface EncodedSliderImage {
  readonly type: string;
  readonly bytes: Uint8Array;
}

/** The settings of a SliderCaptcha (PHP named arguments). */
export interface SliderCaptchaOptions {
  /** The picture's width in pixels, 200 to 640; 320 by default. */
  width?: number;
  /** The picture's height in pixels, 100 to 400; 160 by default. */
  height?: number;
  /** The side of the piece's square body, 30 to 80 pixels; its tabs add a fifth. 50 by default. */
  pieceSize?: number;
  /** How many pixels the piece may be off, 1 to 10, within MAX_BLIND_RATE; 4 by default. */
  tolerance?: number;
  /** Seconds a visitor has to solve it; 300 by default. */
  ttl?: number;
  /** The shortest drag accepted, in milliseconds, 0 to 5000; 300 by default. */
  minDuration?: number;
  /**
   * PNG files to cut the puzzle from (of at most MAX_BACKGROUND_PIXELS,
   * not interlaced), or files `codec` reads, cropped to fit; none draws
   * a picture. Each is
   * decoded and scaled on the first form() that picks it, synchronously:
   * a large photo holds up the event loop for a moment then. Keep the
   * files near twice the puzzle's size, or set `cacheDirectory`, so the
   * full picture is decoded once per server.
   */
  backgrounds?: readonly string[];
  /** Wrong answers a client may give within `missWindow`, 1 to 100; 0 turns the limit off. 3 by default. */
  maxMisses?: number;
  /** Seconds from a client's first try until its count starts over, 60 to 86400; 600 by default. */
  missWindow?: number;
  /** The bits of an IPv6 address that make one client, 1 to 128, as for the filters; 64 by default. */
  ipv6Prefix?: number;
  /**
   * A directory the site's user can write, made when missing, to keep
   * each background's scaled copy in across processes; null (the
   * default) keeps it in this process only.
   */
  cacheDirectory?: string | null;
  /**
   * Reads backgrounds that are not PNG files the package decodes (JPEG,
   * GIF, WebP, interlaced PNG), and may encode the picture sent (as JPEG);
   * null (the default) takes non-interlaced PNG files only. A background
   * read by the codec is decoded once per process, and not kept in
   * `cacheDirectory`.
   */
  codec?: SliderImageCodec | null;
}

/** A pixel of the piece's column outside its shape: i, j and how far outside. */
type Outside = readonly [number, number, number];

/** A pixel inside the shape: i, j, the distance (negative inside) and how much of it the shape covers. */
type Inside = readonly [number, number, number, number];

/** The pixels of a shape, worked out once per piece size and process. */
const SHAPES = new Map<string, readonly [readonly Outside[], readonly Inside[]]>();

/**
 * The scaled backgrounds, by file and puzzle size, with the stamp of the
 * version they were made from. The promise is kept, not the picture, so
 * visitors who ask at once share one decode.
 */
const PICTURES = new Map<string, { stamp: string; image: Promise<Bitmap> }>();

/**
 * Forget the backgrounds kept in this process, as a new process starts
 * without them. For tests.
 *
 * @internal
 */
export function forgetSliderBackgrounds(): void {
  PICTURES.clear();
}

/** Blank pixels around the piece, wide enough for its outline, which would be cut off at the picture's left edge otherwise. */
const PADDING = 4;

/** A refresh arrow, drawn here rather than taken from a font, where the glyph varies. */
const REFRESH_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
  '<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** "t,x,y" points (milliseconds since the start, the piece's x, the pointer's vertical drift), ";" between them. */
const TRAIL_PATTERN = /^\d{1,7},\d{1,4},-?\d{1,4}(?:;\d{1,7},\d{1,4},-?\d{1,4}){0,299}$/;

const TOKEN_PATTERN = /^([a-f0-9]{32})\.(\d{1,12})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;

/** The longest trail the pattern can match: 300 points of at most 7 + 4 + 5 digits and signs, and separators. */
const MAX_TRAIL_LENGTH = 300 * 19;

function isInt(value: number): boolean {
  return Number.isSafeInteger(value);
}

/** PHP round(): halves away from zero. */
function phpRound(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/** A number from `min` to `max` in steps of a thousandth of the range. */
function fraction(min: number, max: number): number {
  return min + ((max - min) * between(0, 1000)) / 1000;
}

/** A random colour, neither too dark nor too pale. */
function hue(): [number, number, number] {
  return [between(40, 220), between(40, 220), between(40, 220)];
}

/** GD's alpha (0 opaque, 127 transparent) for an opacity from 0 to 1. */
function alpha(opacity: number): number {
  return clamp(127 - phpRound(127 * opacity), 0, 127);
}

function mix(from: number, to: number, amount: number): number {
  return clamp(phpRound(from + (to - from) * amount), 0, 255);
}

/** What `promise` resolves to, or `fallback` when it rejects: a failed file operation that only costs a decode. */
function quietly<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch(() => fallback);
}

/** The first `length` bytes of a file (fewer when it is shorter). */
async function readStart(file: string, length: number): Promise<Uint8Array> {
  const handle = await open(file, 'r');

  try {
    const { buffer, bytesRead } = await handle.read(new Uint8Array(length), 0, length, 0);

    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** The header of a PNG file, or null when the file cannot be read or is not a PNG. */
async function pngHeader(file: string): Promise<PngHeader | null> {
  try {
    return readPngHeader(await readStart(file, 33));
  } catch {
    return null;
  }
}

/**
 * A slider puzzle drawn in pure TypeScript: the visitor drags a jigsaw
 * piece into the gap cut out of a picture, or moves it with the arrow
 * keys. No third party, no session, no typing. Its upside is usability on
 * touch screens, nothing more.
 *
 * What it does not stop. A script that never looks at the picture and
 * posts any x within reach passes (2 x tolerance + 1) / positions of its
 * tries, about 5% at the defaults; the settings may not go above
 * MAX_BLIND_RATE, and the miss limit below caps the tries. A script that
 * looks finds the gap: the shading of the gap changes with every render,
 * which defeats a fixed-multiple comparison, but normalized template
 * matching, edge detection or a vision model still find it. A decoy gap
 * may be cut to its right, always fainter: it is there for people, to
 * make them look at the shape, and adds nothing against machines. The
 * drag checks are made by the visitor's browser, so a bot can send any
 * duration and trail it likes; they raise the cost of a script, nothing
 * more. What holds a scripted client back is the challenge route's
 * throttle and the miss limit.
 *
 * The miss limit: answers are counted per client (an IPv4 address or an
 * IPv6 network of `ipv6Prefix` bits, as the filters count) in the
 * CounterStore. Each answer with an authentic token reserves one try
 * with an atomic increment before it is checked, so answers posted at
 * once count as they arrive, not after their verdicts; a pass clears the
 * count, a miss keeps its try. Once a client has used `maxMisses` tries
 * within `missWindow` seconds of its first, verify() refuses without
 * looking and form() says how long to wait. A forged token is refused
 * before the count, so nobody can lock out another address. A
 * `maxMisses` of 0 turns the limit off.
 *
 * Who the limit locks out: everyone challenged behind the same address.
 * A carrier's NAT (CGNAT), an office or a school /64 is one client here;
 * one person there who misses `maxMisses` times makes every challenged
 * visitor there wait up to `missWindow` seconds.
 *
 * The answer stays on the server's side without server-side state. The
 * token is nonce.expires.tokenmac.answermac: the answer HMAC covers the
 * nonce, expiry, visitor's IP and the gap's x, and the token HMAC covers
 * all of those but x, the answer HMAC included, so a forged or altered
 * token is refused before the store is written, as is a malformed answer.
 * The first answer posted with a token spends it in the CounterStore,
 * right or wrong; then the answer HMAC is recomputed for each x within
 * the tolerance of the posted one, so x cannot be found offline without
 * the secret. A token dated up to CLOCK_SKEW seconds beyond the lifetime
 * passes, for servers whose clocks differ a little.
 *
 * The behaviour checks, lenient so as not to turn people away: the drag
 * lasted at least `minDuration` milliseconds and no longer than the
 * token; a pointer drag has a trail of at least MIN_TRAIL_POINTS points
 * with times that never go back, ends where the answer says, and is not a
 * perfectly straight line at a perfectly even speed. Keyboard users
 * (arrow keys) leave no trail: their answer says "keyboard" and only the
 * duration is checked.
 *
 * Every form() call draws two PNG images, inlined as data: URIs: the
 * picture (256 colours) and the piece (with alpha). The browser script
 * (scripts/slider.js) is inlined with the page's CSP nonce; the styles
 * come from styles() (HasStyles), for the page's <head>.
 *
 * Built with `SliderCaptcha.create()`, which reads the backgrounds'
 * headers.
 */
export class SliderCaptcha implements CaptchaInterface, HasStyles {
  static readonly ANSWER = 'shieldon_slider';

  static readonly TOKEN = 'shieldon_slider_token';

  static readonly DURATION = 'shieldon_slider_duration';

  static readonly TRAIL = 'shieldon_slider_trail';

  /** The trail of an answer given with the keyboard. */
  static readonly KEYBOARD = 'keyboard';

  /** Seconds a token may be dated beyond the lifetime, for servers whose clocks differ. */
  static readonly CLOCK_SKEW = 5;

  /** The fewest points a pointer trail may have. The script records one every 16 ms or so. */
  static readonly MIN_TRAIL_POINTS = 5;

  /** The most points a trail may have; the script keeps fewer. */
  static readonly MAX_TRAIL_POINTS = 300;

  /**
   * The largest share of blind guesses the settings may let through:
   * (2 x tolerance + 1) / positions. The defaults give 5.3%.
   */
  static readonly MAX_BLIND_RATE = 0.06;

  /** The largest background picture taken, in pixels: about 4 bytes a pixel to decode. */
  static readonly MAX_BACKGROUND_PIXELS = 12_000_000;

  readonly #secret: Uint8Array;

  private readonly width: number;

  private readonly height: number;

  private readonly pieceSize: number;

  private readonly tolerance: number;

  private readonly ttl: number;

  private readonly minDuration: number;

  private readonly backgrounds: readonly string[];

  private readonly maxMisses: number;

  private readonly missWindow: number;

  private readonly ipv6Prefix: number;

  private readonly cacheDirectory: string | null;

  private readonly codec: SliderImageCodec | null;

  /** The piece's tab radius. */
  private readonly tab: number;

  /** The width (and height) of the piece's image column. */
  private readonly span: number;

  private constructor(
    secret: Uint8Array,
    private readonly counters: CounterStore,
    private readonly clock: Clock,
    options: Required<SliderCaptchaOptions>,
  ) {
    this.#secret = secret;
    this.width = options.width;
    this.height = options.height;
    this.pieceSize = options.pieceSize;
    this.tolerance = options.tolerance;
    this.ttl = options.ttl;
    this.minDuration = options.minDuration;
    this.backgrounds = Object.freeze([...options.backgrounds]);
    this.maxMisses = options.maxMisses;
    this.missWindow = options.missWindow;
    this.ipv6Prefix = options.ipv6Prefix;
    this.cacheDirectory = options.cacheDirectory;
    this.codec = options.codec;
    this.tab = Math.trunc(options.pieceSize / 5);
    this.span = options.pieceSize + this.tab + 2 * PADDING;
    Object.freeze(this);
  }

  /**
   * A slider puzzle; the backgrounds' headers are read here, so a
   * picture too large to decode is refused now and not on a visitor's
   * page.
   *
   * @param secret At least 16 bytes, kept on the server.
   *
   * @throws {InvalidArgumentError} (the promise rejects) when an option
   *   is out of range or a picture cannot be used.
   */
  static async create(
    secret: string | Uint8Array,
    counters: CounterStore,
    clock: Clock,
    options: SliderCaptchaOptions = {},
  ): Promise<SliderCaptcha> {
    const settings: Required<SliderCaptchaOptions> = {
      width: options.width ?? 320,
      height: options.height ?? 160,
      pieceSize: options.pieceSize ?? 50,
      tolerance: options.tolerance ?? 4,
      ttl: options.ttl ?? 300,
      minDuration: options.minDuration ?? 300,
      backgrounds: options.backgrounds ?? [],
      maxMisses: options.maxMisses ?? 3,
      missWindow: options.missWindow ?? 600,
      ipv6Prefix: options.ipv6Prefix ?? 64,
      cacheDirectory: options.cacheDirectory ?? null,
      codec: options.codec ?? null,
    };
    const bytes = secretBytes(secret, 'The slider CAPTCHA secret must be at least 16 bytes long.');

    SliderCaptcha.assertOptions(settings);

    for (const file of settings.backgrounds) {
      await SliderCaptcha.assertPicture(file, settings.codec);
    }

    return new SliderCaptcha(bytes, counters, clock, settings);
  }

  /**
   * The slider's styles, for a <style> element in the page's <head>.
   * A page that renders this driver must include them, or the puzzle is
   * not laid out.
   */
  styles(): string {
    return SLIDER_STYLES;
  }

  /**
   * The picture with its gap, the piece (a column as high as the picture,
   * transparent but for the piece at the gap's height, so only x moves),
   * the track, a refresh button, the status line, the answer fields and
   * the inlined script. The track and refresh button stay hidden until
   * the script runs; until then the status line says what to do when it
   * does not. A client over the miss limit gets only the status line,
   * saying how long to wait at most: the window counts from its first
   * try, and the store cannot say how much of it is left, so :minutes in
   * the text is the whole window, rounded up.
   *
   * The picture and the track are left to right on a right-to-left page
   * too: the answer is the gap's x from the picture's left edge.
   */
  async form(visitor: Visitor, options: FormOptions): Promise<string> {
    const text = (key: string, defaultText: string): string => Html.escape(options.text(`slider.${key}`, defaultText));

    if (this.maxMisses > 0 && (await this.counters.get(this.missKey(visitor))) >= this.maxMisses) {
      return (
        '<div class="shieldon-slider-captcha" data-locked="true"><p class="shieldon-slider-status" role="status" aria-live="polite">' +
        text('locked', 'Too many wrong tries. Please wait up to :minutes min, then reload the page.').replaceAll(
          ':minutes',
          String(Math.ceil(this.missWindow / 60)),
        ) +
        '</p></div>'
      );
    }

    const x = between(this.firstX(), this.lastX());
    const y = between(4, this.height - this.span - 4);
    const [picture, type, piece] = await this.draw(x, y, this.decoy(x));

    const nonce = randomHex(16);
    const expires = String(Timestamp.of(this.clock.now()) + this.ttl);
    const answerMac = this.mac('answer', nonce, expires, visitor.ip, String(x));
    const token = [nonce, expires, this.mac('token', nonce, expires, visitor.ip, answerMac), answerMac].join('.');
    const max = String(this.width - this.span);
    const refresh = text('refresh', 'Get a new puzzle');

    return (
      `<div class="shieldon-slider-captcha" data-max="${max}" data-submit="${options.retry ? 'manual' : 'auto'}" data-hint="${text(
        'hint',
        'Drag the slider, or move it with the arrow keys and press Enter, to fit the piece into the gap.',
      )}" data-done="${text('done', 'Sending your answer…')}" data-ready="${text('ready', 'Press the button to send your answer.')}">` +
      '<div class="shieldon-slider-panel" dir="ltr">' +
      `<img class="shieldon-slider-picture" src="data:${type};base64,${Buffer.from(picture).toString('base64')}" alt="${text(
        'alt',
        'A picture with a piece cut out',
      )}" width="${String(this.width)}" height="${String(this.height)}">` +
      `<img class="shieldon-slider-piece" src="data:image/png;base64,${Buffer.from(piece).toString('base64')}" alt="" width="${String(
        this.span,
      )}" height="${String(this.height)}">` +
      `<button type="button" class="shieldon-slider-refresh" aria-label="${refresh}" title="${refresh}" hidden>${REFRESH_ICON}</button>` +
      '</div>' +
      '<div class="shieldon-slider-track" dir="ltr" hidden>' +
      `<span class="shieldon-slider-label" dir="auto" aria-hidden="true">${text('track', 'Drag to fit the piece')}</span>` +
      '<div class="shieldon-slider-rail"><div class="shieldon-slider-fill"></div>' +
      `<div class="shieldon-slider-handle" role="slider" tabindex="0" aria-label="${text(
        'handle',
        'Position of the piece',
      )}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="0"></div>` +
      '</div></div>' +
      `<p class="shieldon-slider-status" role="status" aria-live="polite">${text(
        'blocked',
        "This check runs a script in your browser. If this message stays, JavaScript is off or blocked: turn it on and reload the page, or, if it is on, the site's security settings are blocking the check; please contact the site.",
      )}</p>` +
      `<input type="hidden" name="${SliderCaptcha.ANSWER}" value="">` +
      `<input type="hidden" name="${SliderCaptcha.DURATION}" value="">` +
      `<input type="hidden" name="${SliderCaptcha.TRAIL}" value="">` +
      `<input type="hidden" name="${SliderCaptcha.TOKEN}" value="${token}">` +
      `</div>${Html.script(SLIDER_SCRIPT, options.nonce)}`
    );
  }

  async verify(visitor: Visitor, input: CaptchaInput): Promise<boolean> {
    const x = postedString(input, SliderCaptcha.ANSWER);
    const token = postedString(input, SliderCaptcha.TOKEN);
    const duration = postedString(input, SliderCaptcha.DURATION);
    const trail = postedString(input, SliderCaptcha.TRAIL);
    const parts = token === null ? null : TOKEN_PATTERN.exec(token);

    if (
      x === null ||
      duration === null ||
      trail === null ||
      trail.length > MAX_TRAIL_LENGTH ||
      !/^(?:0|[1-9][0-9]{0,3})$/.test(x) ||
      Number(x) > this.width - this.span ||
      !/^(?:0|[1-9][0-9]{0,6})$/.test(duration) ||
      (trail !== SliderCaptcha.KEYBOARD && !TRAIL_PATTERN.test(trail)) ||
      parts === null
    ) {
      return false;
    }

    const [, nonce = '', expires = '', tokenMac = '', answerMac = ''] = parts;
    const left = Number(expires) - Timestamp.of(this.clock.now());

    if (
      left <= 0 ||
      left > this.ttl + SliderCaptcha.CLOCK_SKEW ||
      !safeEqual(this.mac('token', nonce, expires, visitor.ip, answerMac), tokenMac)
    ) {
      return false;
    }

    // Spend the token before looking at the answer, so a wrong answer or
    // a failed drag check costs the puzzle too. A token sent again (a
    // reload that re-posts the form) stops here, before the miss count:
    // it is not a new try.
    if ((await this.counters.increment(`shieldon:captcha:slider:${nonce}`, left)) !== 1) {
      return false;
    }

    const misses = this.missKey(visitor);

    // Then reserve a try, with one atomic increment, before the answer is
    // looked at, so answers posted at once each take a try as they
    // arrive. The count lives `missWindow` seconds from the first try.
    if (this.maxMisses > 0 && (await this.counters.increment(misses, this.missWindow)) > this.maxMisses) {
      return false;
    }

    let match = false;

    for (let candidate = Number(x) - this.tolerance; candidate <= Number(x) + this.tolerance; candidate++) {
      // No early exit: every candidate costs one HMAC, found or not.
      match = safeEqual(this.mac('answer', nonce, expires, visitor.ip, String(candidate)), answerMac) || match;
    }

    if (match && this.moved(Number(x), Number(duration), trail)) {
      if (this.maxMisses > 0) {
        await this.counters.forget(misses);
      }

      return true;
    }

    // A miss keeps the try it reserved.
    return false;
  }

  private firstX(): number {
    return this.span + 10;
  }

  private lastX(): number {
    return this.width - this.span - 4;
  }

  private missKey(visitor: Visitor): string {
    return `shieldon:captcha:slider:misses:${IpAddress.clientKey(visitor.ip, this.ipv6Prefix)}`;
  }

  /** The drag checks: how long it took, and for a pointer, its trail. */
  private moved(x: number, duration: number, trail: string): boolean {
    if (duration < this.minDuration || duration > this.ttl * 1000) {
      return false;
    }

    if (trail === SliderCaptcha.KEYBOARD) {
      return true;
    }

    const points = trail.split(';').map((point) => point.split(',').map(Number) as [number, number, number]);

    if (points.length < SliderCaptcha.MIN_TRAIL_POINTS) {
      return false;
    }

    const [firstTime, , firstOffset] = points[0] ?? [0, 0, 0];
    const [lastTime, lastX] = points[points.length - 1] ?? [0, 0, 0];

    if (lastTime <= firstTime || lastTime > duration || Math.abs(lastX - x) > this.tolerance) {
      return false;
    }

    const drift = new Set<number>([firstOffset]);
    const speeds: number[] = [];

    for (let i = 1; i < points.length; i++) {
      const [time, position, offset] = points[i] ?? [0, 0, 0];
      const [before, from] = points[i - 1] ?? [0, 0, 0];

      if (time < before) {
        return false;
      }

      if (time > before) {
        speeds.push((position - from) / (time - before));
      }

      drift.add(offset);
    }

    // A hand drifts up or down, or changes speed; a scripted line at an
    // even speed does neither.
    return drift.size > 1 || (speeds.length > 0 && Math.max(...speeds) - Math.min(...speeds) >= 0.01);
  }

  private mac(purpose: string, ...values: string[]): string {
    return signature(this.#secret, 'shieldon-slider-captcha-v1', [purpose, ...values]);
  }

  /**
   * @throws {InvalidArgumentError} when an option is out of range.
   */
  private static assertOptions(options: Required<SliderCaptchaOptions>): void {
    const { width, height, pieceSize, tolerance, ttl, minDuration, maxMisses, missWindow, ipv6Prefix } = options;

    if (!isInt(width) || !isInt(height) || width < 200 || width > 640 || height < 100 || height > 400) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA must be 200 to 640 pixels wide and 100 to 400 high, ${String(width)}x${String(height)} given.`,
      );
    }

    if (!isInt(pieceSize) || pieceSize < 30 || pieceSize > 80) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA piece size must be between 30 and 80 pixels, ${String(pieceSize)} given.`,
      );
    }

    const span = pieceSize + Math.trunc(pieceSize / 5) + 2 * PADDING;

    // Room for the piece at the start, a gap clear of it and of the right
    // edge, and a gap that fits the height.
    if (width < 3 * span + 20 || height < span + 8) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA piece of ${String(pieceSize)} pixels needs a picture at least ${String(3 * span + 20)}x${String(span + 8)}.`,
      );
    }

    if (!isInt(tolerance) || tolerance < 1 || tolerance > 10) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA tolerance must be between 1 and 10 pixels, ${String(tolerance)} given.`,
      );
    }

    // From firstX() to lastX().
    const positions = width - span - 4 - (span + 10) + 1;
    const blind = (2 * tolerance + 1) / positions;

    if (blind > SliderCaptcha.MAX_BLIND_RATE) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA would let a blind guess pass ${(blind * 100).toFixed(1)}% of the time (a tolerance of ${String(tolerance)} pixels over ${String(positions)} positions); at most ${String(Math.trunc(SliderCaptcha.MAX_BLIND_RATE * 100))}% is allowed: lower the tolerance, or widen the picture or shrink the piece.`,
      );
    }

    if (!isInt(ttl) || ttl < 1) {
      throw new InvalidArgumentError(`The slider CAPTCHA lifetime must be at least one second, ${String(ttl)} given.`);
    }

    if (!isInt(minDuration) || minDuration < 0 || minDuration > 5000 || minDuration >= ttl * 1000) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA minimum duration must be between 0 and 5000 milliseconds and shorter than the lifetime, ${String(minDuration)} given.`,
      );
    }

    if (!isInt(maxMisses) || maxMisses < 0 || maxMisses > 100) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA miss limit must be between 0 (off) and 100, ${String(maxMisses)} given.`,
      );
    }

    if (!isInt(missWindow) || missWindow < 60 || missWindow > 86400) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA miss window must be between 60 and 86400 seconds, ${String(missWindow)} given.`,
      );
    }

    if (!isInt(ipv6Prefix) || ipv6Prefix < 1 || ipv6Prefix > 128) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA IPv6 prefix must be between 1 and 128 bits, ${String(ipv6Prefix)} given.`,
      );
    }

    if (options.cacheDirectory === '') {
      throw new InvalidArgumentError('The slider CAPTCHA cache directory must be a path, or null for none.');
    }
  }

  /**
   * Checks a PNG file's header only, so a picture too large to decode is
   * refused here and not on a visitor's page; any other file is decoded
   * with the codec, when there is one.
   *
   * @throws {InvalidArgumentError} when the file is not a PNG this
   *   package decodes nor a picture the codec reads, or is too large.
   */
  private static async assertPicture(file: string, codec: SliderImageCodec | null): Promise<void> {
    const header = await pngHeader(file);
    const size =
      header !== null && !header.interlaced
        ? header
        : codec === null
          ? null
          : await SliderCaptcha.decodeWith(codec, await quietly(readFile(file), null));

    if (size === null) {
      throw new InvalidArgumentError(
        codec === null
          ? `The slider CAPTCHA background "${file}" must be a readable PNG file that is not interlaced.`
          : `The slider CAPTCHA background "${file}" must be a readable PNG file that is not interlaced, or a picture the codec reads.`,
      );
    }

    if (size.width * size.height > SliderCaptcha.MAX_BACKGROUND_PIXELS) {
      throw new InvalidArgumentError(
        `The slider CAPTCHA background "${file}" is ${String(size.width)}x${String(size.height)} pixels; at most ${String(
          Math.trunc(SliderCaptcha.MAX_BACKGROUND_PIXELS / 1_000_000),
        )} megapixels are taken, since decoding a larger picture may not fit in memory. Scale it down, to about twice the puzzle's size.`,
      );
    }
  }

  /**
   * The picture the codec reads in `bytes`, or null when it reads none
   * (returns null, throws, or gives something that is not a picture of
   * whole positive sides and four bytes a pixel).
   */
  private static async decodeWith(codec: SliderImageCodec, bytes: Uint8Array | null): Promise<SliderImage | null> {
    if (bytes === null) {
      return null;
    }

    const image: unknown = await quietly(
      Promise.resolve().then(() => codec.decode(bytes)),
      null,
    );

    if (typeof image !== 'object' || image === null) {
      return null;
    }

    const { width, height, data } = image as Partial<Record<keyof SliderImage, unknown>>;

    return typeof width === 'number' &&
      typeof height === 'number' &&
      Number.isSafeInteger(width) &&
      Number.isSafeInteger(height) &&
      width > 0 &&
      height > 0 &&
      data instanceof Uint8Array &&
      data.length === width * height * 4
      ? { width, height, data }
      : null;
  }

  /**
   * Where a decoy gap goes: right of the real one and clear of it, or
   * null when there is no room there. Never on the left: a visitor drags
   * from the left and would meet it first.
   */
  private decoy(x: number): [number, number] | null {
    const from = x + this.span + 4;

    if (from > this.lastX()) {
      return null;
    }

    return [between(from, this.lastX()), between(4, this.height - this.span - 4)];
  }

  /**
   * The picture with the gap at (x, y) and the decoy, and the piece as a
   * column with alpha.
   *
   * The gap's look changes with every render (how dark, tinted towards
   * which colour, how noisy, how bright and wide its rim), and so does
   * the piece's outline, so the gap is never the piece times a fixed
   * factor. The decoy is fainter and to the right.
   *
   * @returns The picture, its MIME type, the piece.
   */
  private async draw(x: number, y: number, decoy: [number, number] | null): Promise<[Uint8Array, string, Uint8Array]> {
    const picture = await this.picture();
    const piece = new Bitmap(this.span, this.height);

    piece.alphaBlending = false;
    piece.fillRect(0, 0, this.span - 1, this.height - 1, rgba(0, 0, 0, 127));

    const edgeLight = fraction(0.45, 0.8);
    const edgeWidth = fraction(1.2, 2.6);
    const outline = (between(0, 40) << 16) | (between(0, 40) << 8) | between(20, 60);
    const outlineStrength = fraction(0.3, 0.6);
    const [outside, inside] = this.shape(false);

    for (const [i, j, distance] of outside) {
      // An outline outside the piece, so it shows on any picture.
      piece.set(i, y + j, (alpha((outlineStrength * (3.0 - distance)) / 2.5) << 24) | outline);
    }

    for (const [i, j, distance, cover] of inside) {
      const rgb = picture.get(x + i, y + j);
      const edge = distance > -edgeWidth ? edgeLight : 0.0;
      const red = (rgb >> 16) & 0xff;
      const green = (rgb >> 8) & 0xff;
      const blue = rgb & 0xff;

      piece.set(
        i,
        y + j,
        (alpha(cover) << 24) |
          (Math.trunc(red + (255 - red) * edge) << 16) |
          (Math.trunc(green + (255 - green) * edge) << 8) |
          Math.trunc(blue + (255 - blue) * edge),
      );
    }

    const darken = fraction(0.3, 0.55);
    const rimLight = fraction(0.3, 0.6);
    const look = [hue(), fraction(0.0, 0.25), between(6, 18), fraction(1.2, 2.6)] as const;

    this.cut(picture, x, y, inside, darken, rimLight, ...look);

    if (decoy !== null) {
      // Fainter, and of another shape (the piece turned upside down), so
      // a person sees at once which gap the piece fits.
      this.cut(picture, decoy[0], decoy[1], this.shape(true)[1], darken * 0.45, rimLight * 0.4, ...look);
    }

    if (this.backgrounds.length > 0 && this.codec?.encode !== undefined) {
      const encoded: unknown = await this.codec.encode({
        width: picture.width,
        height: picture.height,
        data: picture.toRgba(),
      });
      const { type, bytes } = (encoded ?? {}) as Partial<Record<keyof EncodedSliderImage, unknown>>;

      if (typeof type !== 'string' || !/^image\/[a-z0-9][a-z0-9.+-]*$/i.test(type) || !(bytes instanceof Uint8Array)) {
        throw new RuntimeError(
          'The slider CAPTCHA codec must encode a picture as { type: "image/...", bytes: Uint8Array }.',
        );
      }

      return [bytes, type, encodePng(piece, true)];
    }

    return [encodePalettePng(picture), 'image/png', encodePng(piece, true)];
  }

  /**
   * Cut a gap into the picture at (x, y): the picture's colour darkened,
   * tinted and grained inside, lightened along the rim.
   */
  private cut(
    picture: Bitmap,
    x: number,
    y: number,
    pixels: readonly Inside[],
    darken: number,
    rimLight: number,
    tint: readonly [number, number, number],
    tintAmount: number,
    grain: number,
    rimWidth: number,
  ): void {
    // Inside: colour x keep + tint x amount, worked out once.
    const keep = (1 - darken) * (1 - tintAmount);
    const [tintRed, tintGreen, tintBlue] = tint.map((channel) => channel * tintAmount) as [number, number, number];

    for (const [i, j, distance, cover] of pixels) {
      const rgb = picture.get(x + i, y + j);
      let red = (rgb >> 16) & 0xff;
      let green = (rgb >> 8) & 0xff;
      let blue = rgb & 0xff;

      if (distance > -rimWidth) {
        const light = rimLight * cover;

        red += (255 - red) * light;
        green += (255 - green) * light;
        blue += (255 - blue) * light;
      } else {
        // Subtle pixel grain inside the cut-out.
        const noise = between(-grain, grain);

        red = red * keep + tintRed + noise;
        green = green * keep + tintGreen + noise;
        blue = blue * keep + tintBlue + noise;
      }

      picture.set(
        x + i,
        y + j,
        (clamp(Math.trunc(red), 0, 255) << 16) |
          (clamp(Math.trunc(green), 0, 255) << 8) |
          clamp(Math.trunc(blue), 0, 255),
      );
    }
  }

  /**
   * The pixels of the piece's column near its shape, worked out once per
   * piece size and process: those of the outline outside it and those
   * inside it, with how much of each pixel the shape covers. Turned is
   * the decoy's shape, the piece upside down.
   */
  private shape(turned: boolean): readonly [readonly Outside[], readonly Inside[]] {
    const key = `${String(this.pieceSize)}${turned ? 't' : ''}`;
    const known = SHAPES.get(key);

    if (known !== undefined) {
      return known;
    }

    const outside: Outside[] = [];
    const inside: Inside[] = [];

    for (let j = 0; j < this.span; j++) {
      for (let i = 0; i < this.span; i++) {
        const distance = turned ? this.distance(this.span - 1 - i, this.span - 1 - j) : this.distance(i, j);

        if (distance > 0.5 && distance < 3.0) {
          outside.push([i, j, distance]);
        } else if (distance <= 0.5) {
          inside.push([i, j, distance, clamp(0.5 - distance, 0.0, 1.0)]);
        }
      }
    }

    const shape = [outside, inside] as const;

    SHAPES.set(key, shape);

    return shape;
  }

  /**
   * How far (i, j) of the piece's column is outside the piece, in pixels;
   * negative inside. The piece is a square with a round tab on its top and
   * right sides and a round notch in its left side: the union of a box and
   * two circles, less a third circle.
   */
  private distance(i: number, j: number): number {
    const size = this.pieceSize;
    const tab = this.tab;
    // The square's corner, below the top tab and inside the padding.
    const px = i + 0.5 - PADDING;
    const py = j + 0.5 - (PADDING + tab);

    const dx = Math.max(-px, px - size, 0.0);
    const dy = Math.max(-py, py - size, 0.0);
    const within = Math.min(Math.max(-px, px - size, -py, py - size), 0.0);
    const box = Math.sqrt(dx * dx + dy * dy) + within;

    const topTab = Math.hypot(px - size / 2, py) - tab;
    const rightTab = Math.hypot(px - size, py - size / 2) - tab;
    const notch = Math.hypot(px, py - size / 2) - tab * 0.8;

    return Math.max(Math.min(box, topTab, rightTab), -notch);
  }

  /** The picture to cut the puzzle from. */
  private async picture(): Promise<Bitmap> {
    if (this.backgrounds.length === 0) {
      return this.paint();
    }

    return this.crop(await this.background(this.backgrounds[between(0, this.backgrounds.length - 1)] ?? ''));
  }

  /**
   * A picture drawn from scratch: a gradient between two random colours,
   * overlapping translucent shapes and a little grain, so the gap is not
   * the only edge in it.
   */
  private paint(): Bitmap {
    const image = new Bitmap(this.width, this.height);
    const [from, to] = [hue(), hue()];

    // Bands of four rows: a smooth enough gradient at a quarter of the calls.
    for (let row = 0; row < this.height; row += 4) {
      const t = row / Math.max(1, this.height - 1);

      image.fillRect(
        0,
        row,
        this.width - 1,
        row + 3,
        rgba(mix(from[0], to[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t)),
      );
    }

    for (let i = between(14, 20); i > 0; i--) {
      const [r, g, b] = hue();
      const color = rgba(r, g, b, between(40, 90));
      const cx = between(0, this.width);
      const cy = between(0, this.height);
      const size = between(Math.trunc(this.height / 6), this.height);
      const kind = between(0, 2);

      if (kind === 0) {
        image.fillEllipse(cx, cy, size, between(Math.trunc(size / 2), size), color);
      } else if (kind === 1) {
        image.fillRect(cx, cy, cx + size, cy + Math.trunc(size / 2), color);
      } else {
        image.fillPolygon(
          [
            cx,
            cy,
            cx + between(-size, size),
            cy + between(-size, size),
            cx + between(-size, size),
            cy + between(-size, size),
          ],
          color,
        );
      }
    }

    for (let i = Math.trunc((this.width * this.height) / 40); i > 0; i--) {
      // GD's packed colour: a translucent grey.
      image.set(between(0, this.width - 1), between(0, this.height - 1), (100 << 24) | (between(0, 255) * 0x010101));
    }

    image.alphaBlending = false;

    return image;
  }

  /**
   * A background file, decoded once and scaled down to cover twice the
   * picture (enough for a varied crop), kept for the rest of the process.
   * With `cacheDirectory`, the scaled copy is kept there too, so the full
   * picture is decoded once per server rather than once per process.
   * Visitors who ask while it is decoded wait for the same decode; one
   * that fails is forgotten, so the next visitor tries again.
   */
  private async background(file: string): Promise<Bitmap> {
    const real = await realpath(file);
    const info = await stat(real);
    const slot = [real, this.width, this.height].join('|');
    const stamp = [real, info.mtimeMs, info.size, this.width, this.height].join('|');
    const known = PICTURES.get(slot);

    if (known?.stamp === stamp) {
      return known.image;
    }

    const entry = { stamp, image: this.load(file, real, stamp) };

    PICTURES.set(slot, entry);
    entry.image.catch(() => {
      if (PICTURES.get(slot) === entry) {
        PICTURES.delete(slot);
      }
    });

    return entry.image;
  }

  /**
   * Decodes and scales a background (or reads its kept copy). The header
   * is checked again: the file may have been replaced since create().
   *
   * @throws {RuntimeError} when the file is now too large or cannot be decoded.
   */
  private async load(file: string, real: string, stamp: string): Promise<Bitmap> {
    const header = await pngHeader(real);

    if ((header === null || header.interlaced) && this.codec !== null) {
      return this.loadWithCodec(file, real, this.codec);
    }

    if (header !== null) {
      SliderCaptcha.assertNotGrown(file, header);
    }

    const [sourceWidth, sourceHeight] = header === null ? [0, 0] : [header.width, header.height];
    const scale =
      sourceWidth > 0 && sourceHeight > 0
        ? Math.min(1.0, Math.max((2 * this.width) / sourceWidth, (2 * this.height) / sourceHeight))
        : 1.0;
    const size: [number, number] = [
      Math.max(1, Math.ceil(sourceWidth * scale)),
      Math.max(1, Math.ceil(sourceHeight * scale)),
    ];
    // A smaller picture is decoded as quickly as its copy would be.
    const cache = scale < 1.0 ? this.cacheFile(real, stamp) : null;
    let scaled = cache === null ? null : await SliderCaptcha.cached(cache[0], size);

    if (scaled === null) {
      // The limit again, should the file have grown since its header was read.
      const source = decodePng(await readFile(real), SliderCaptcha.MAX_BACKGROUND_PIXELS);

      if (source === null) {
        // create() read the header; only a truncated, corrupt or replaced file gets here.
        throw new RuntimeError(`The slider CAPTCHA background "${file}" cannot be decoded.`);
      }

      scaled = scale < 1.0 ? source.scaled(...size) : source;

      if (cache !== null) {
        await SliderCaptcha.keep(scaled, ...cache);
      }
    }

    return scaled;
  }

  /**
   * Decodes a background with the codec and scales it, once per process:
   * the size of a picture the codec reads is known only once it is
   * decoded, so no copy is kept in `cacheDirectory`.
   *
   * @throws {RuntimeError} when the file is now too large or cannot be decoded.
   */
  private async loadWithCodec(file: string, real: string, codec: SliderImageCodec): Promise<Bitmap> {
    const image = await SliderCaptcha.decodeWith(codec, await quietly(readFile(real), null));

    if (image === null) {
      throw new RuntimeError(`The slider CAPTCHA background "${file}" cannot be decoded.`);
    }

    SliderCaptcha.assertNotGrown(file, image);

    const source = Bitmap.fromRgba(image.width, image.height, image.data);
    const scale = Math.min(1.0, Math.max((2 * this.width) / source.width, (2 * this.height) / source.height));

    return scale < 1.0
      ? source.scaled(Math.max(1, Math.ceil(source.width * scale)), Math.max(1, Math.ceil(source.height * scale)))
      : source;
  }

  /**
   * @throws {RuntimeError} when a background has grown past
   *   MAX_BACKGROUND_PIXELS since create() checked it.
   */
  private static assertNotGrown(file: string, size: { readonly width: number; readonly height: number }): void {
    if (size.width * size.height > SliderCaptcha.MAX_BACKGROUND_PIXELS) {
      throw new RuntimeError(
        `The slider CAPTCHA background "${file}" is now ${String(size.width)}x${String(size.height)} pixels, more than the ${String(
          Math.trunc(SliderCaptcha.MAX_BACKGROUND_PIXELS / 1_000_000),
        )} megapixels taken.`,
      );
    }
  }

  /**
   * Where a background's scaled copy is kept, and the start of the names
   * of every copy of that file, or null with no cache directory. The
   * name's first half stands for the file, its second for its version
   * and the puzzle's size, so a new version's copy, or one for a new
   * size, is written beside the old one, which keep() removes. Both are
   * keyed with the secret: nobody can work out a name to plant a picture
   * under.
   */
  private cacheFile(file: string, stamp: string): [string, string] | null {
    if (this.cacheDirectory === null) {
      return null;
    }

    const hex = (value: string): string => createHmac('sha256', this.#secret).update(value).digest('hex');
    const family = `shieldon-slider-${hex(file).slice(0, 24)}-`;
    const name = `${family}${hex(stamp).slice(0, 16)}.png`;

    return [`${rtrim(this.cacheDirectory, '/\\')}${sep}${name}`, family];
  }

  /**
   * A kept copy, if it can be trusted: a file owned by this process's
   * user (on systems with owners), a PNG and exactly the size the copy
   * has, so a file left by someone else, or a huge one, is not decoded.
   * Else null, and the background is decoded again.
   */
  private static async cached(cache: string, size: readonly [number, number]): Promise<Bitmap | null> {
    const info = await quietly(stat(cache), null);
    const owner = process.geteuid?.();

    if (info === null || !info.isFile() || (owner !== undefined && info.uid !== owner)) {
      return null;
    }

    const header = await pngHeader(cache);

    if (header?.width !== size[0] || header.height !== size[1]) {
      return null;
    }

    return decodePng(await quietly(readFile(cache), new Uint8Array()));
  }

  /**
   * Writes a scaled copy, readable by this process's user alone, under a
   * temporary name then renamed into place, so a reader never meets half
   * a file; then removes the other copies of the same file (older
   * versions, other sizes). The directory is made when missing, with the
   * default mode less the umask. A failure leaves no file behind and only
   * costs the next process a decode.
   */
  private static async keep(image: Bitmap, cache: string, family: string): Promise<void> {
    const directory = dirname(cache);
    const partial = `${cache}.${randomHex(4)}`;

    try {
      await mkdir(directory, { recursive: true, mode: 0o777 });
      await writeFile(partial, encodePng(image, false), { flag: 'wx', mode: 0o600 });
      await chmod(partial, 0o600);
      await rename(partial, cache);
    } catch {
      await quietly(rm(partial, { force: true }), undefined);

      return;
    }

    for (const name of await quietly(readdir(directory), [])) {
      if (name.startsWith(family) && name.endsWith('.png') && name !== basename(cache)) {
        await quietly(rm(`${directory}${sep}${name}`, { force: true }), undefined);
      }
    }
  }

  /** A background, scaled to cover the picture and cropped at a random place. */
  private crop(source: Bitmap): Bitmap {
    const scale = Math.max(this.width / source.width, this.height / source.height);
    const cropWidth = Math.min(source.width, Math.ceil(this.width / scale));
    const cropHeight = Math.min(source.height, Math.ceil(this.height / scale));
    const image = new Bitmap(this.width, this.height);

    image.copyResampled(
      source,
      0,
      0,
      between(0, source.width - cropWidth),
      between(0, source.height - cropHeight),
      this.width,
      this.height,
      cropWidth,
      cropHeight,
    );

    return image;
  }
}

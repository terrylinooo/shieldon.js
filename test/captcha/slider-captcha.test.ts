import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormOptions } from '../../src/captcha/form-options.js';
import { hasStyles } from '../../src/captcha/has-styles.js';
import { alphaOf, type Bitmap, blueOf, greenOf, redOf, rgba } from '../../src/captcha/raster/bitmap.js';
import { decodePng, readPngHeader } from '../../src/captcha/raster/png.js';
import type * as PngModule from '../../src/captcha/raster/png.js';
import { signature } from '../../src/captcha/signed-token.js';
import {
  SliderCaptcha,
  forgetSliderBackgrounds,
  type SliderCaptchaOptions,
  type SliderImage,
  type SliderImageCodec,
} from '../../src/captcha/slider-captcha.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import type { CounterStore } from '../../src/contracts/counter-store.js';
import { InvalidArgumentError, RuntimeError } from '../../src/errors.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';

// decodePng as it is, counted: how often a background is decoded.
vi.mock('../../src/captcha/raster/png.js', async (original) => {
  const png = await original<typeof PngModule>();

  return { ...png, decodePng: vi.fn(png.decodePng) };
});

const SLIDER_CAPTCHA_SECRET = 'a slider puzzle secret of 32 b..';

/** The form the browser script is tested against (resources/panel/test/fixtures in the PHP repository). */
const SLIDER_FIXTURE = new URL('../fixtures/captcha/slider-form.html', import.meta.url);

/** Where the fixture's gap is. */
const SLIDER_FIXTURE_X = 244;

/** Files and directories a test made, removed after it. */
const made: string[] = [];

function sliderToken(html: string): string {
  return /name="shieldon_slider_token" value="([^"]*)"/.exec(html)?.[1] ?? '';
}

/**
 * Where the gap is, found the way only the server can: the x whose answer
 * MAC is the token's.
 */
function sliderAnswer(html: string, ip = '192.0.2.1', secret = SLIDER_CAPTCHA_SECRET): number {
  const [nonce = '', expires = '', , mac] = sliderToken(html).split('.');
  const max = Number(/data-max="(\d+)"/.exec(html)?.[1] ?? 0);

  for (let x = 0; x <= max; x++) {
    const expected = signature(new TextEncoder().encode(secret), 'shieldon-slider-captcha-v1', [
      'answer',
      nonce,
      expires,
      ip,
      String(x),
    ]);

    if (expected === mac) {
      return x;
    }
  }

  throw new Error('The token has no answer.');
}

/** PHP round(): halves away from zero. */
function round(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

/**
 * A drag as a hand makes it: from 0 to `x` over `duration` milliseconds,
 * slowing down at the end, drifting a pixel or two.
 */
function sliderTrail(x: number, duration = 800, points = 20): string {
  const trail: string[] = [];

  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);

    trail.push(
      [round(t * (duration - 50)), Math.trunc(round(x * (1 - (1 - t) ** 2))), round(Math.sin(t * 3) * 2)].join(','),
    );
  }

  return trail.join(';');
}

function sliderInput(html: string, x?: number, duration?: string, trail?: string): Record<string, unknown> {
  const answer = x ?? sliderAnswer(html);

  return {
    [SliderCaptcha.ANSWER]: String(answer),
    [SliderCaptcha.DURATION]: duration ?? '800',
    [SliderCaptcha.TRAIL]: trail ?? sliderTrail(answer),
    [SliderCaptcha.TOKEN]: sliderToken(html),
  };
}

function sliderTamper(token: string, part: number, value: string): string {
  const parts = token.split('.');

  parts[part] = value;

  return parts.join('.');
}

/** The picture and the piece, as PNG bytes. */
function sliderImages(html: string): Uint8Array[] {
  return [...html.matchAll(/src="data:image\/(?:png|jpeg);base64,([^"]+)"/g)].map((match) =>
    Buffer.from(match[1] ?? '', 'base64'),
  );
}

function decoded(png: Uint8Array | undefined): Bitmap {
  const image = decodePng(png ?? new Uint8Array());

  if (image === null) {
    throw new Error('Not a PNG.');
  }

  return image;
}

/** A path in the temporary directory, removed after the test. */
function temporary(prefix: string, suffix = ''): string {
  const path = join(tmpdir(), `${prefix}${randomBytes(6).toString('hex')}${suffix}`);

  made.push(path);

  return path;
}

/**
 * A PNG of one colour, written directly (unfiltered rows), as large
 * pictures take a while through the encoder's filter choice.
 */
function solidPng(width: number, height: number, rgb: number): Buffer {
  const chunk = (name: string, data: Uint8Array): Buffer => {
    const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
    const frame = Buffer.alloc(8 + data.length + 4);

    frame.writeUInt32BE(data.length, 0);
    body.copy(frame, 4);
    frame.writeUInt32BE(crc32(body), 8 + data.length);

    return frame;
  };
  const header = Buffer.alloc(13);
  const row = Buffer.alloc(1 + width * 3);

  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);

  for (let x = 0; x < width; x++) {
    row.set([(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff], 1 + x * 3);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk('IEND', new Uint8Array()),
  ]);
}

/**
 * A background larger than twice the default puzzle (640x320) and than
 * twice a 400-pixel-wide one, so it is scaled down and its copy kept; no
 * larger, as decoding and scaling in pure TypeScript is slow under
 * coverage.
 */
const LARGE = [900, 450] as const;

/** A picture of one colour in a temporary PNG file. */
function sliderBackground(width: number, height: number, rgb = 0xc81e1e): string {
  const file = temporary('slider-', '.png');

  writeFileSync(file, solidPng(width, height, rgb));

  return file;
}

/**
 * A file in a made-up format only `fakeCodec` reads: "FAKE", the width and
 * height (16 bits each) and one RGB colour.
 */
function fakePicture(width: number, height: number, rgb = 0x1e1ec8, file = temporary('slider-', '.fake')): string {
  const bytes = Buffer.alloc(11);

  bytes.write('FAKE', 0, 'latin1');
  bytes.writeUInt16BE(width, 4);
  bytes.writeUInt16BE(height, 6);
  bytes.set([(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff], 8);
  writeFileSync(file, bytes);

  return file;
}

/** A codec of the made-up format, whose calls are counted and encoded pictures kept. */
function fakeCodec(encode = false): SliderImageCodec & { decoded: number; encoded: SliderImage[] } {
  const codec = {
    decoded: 0,
    encoded: [] as SliderImage[],
    decode: (bytes: Uint8Array): SliderImage | null => {
      codec.decoded += 1;
      const buffer = Buffer.from(bytes);

      if (buffer.subarray(0, 4).toString('latin1') !== 'FAKE') {
        return null;
      }

      const [width, height] = [buffer.readUInt16BE(4), buffer.readUInt16BE(6)];
      const data = new Uint8Array(width * height * 4);

      for (let at = 0; at < data.length; at += 4) {
        data.set([buffer[8] ?? 0, buffer[9] ?? 0, buffer[10] ?? 0, 255], at);
      }

      return { width, height, data };
    },
  };

  return encode
    ? Object.assign(codec, {
        encode: (image: SliderImage) => {
          codec.encoded.push(image);

          return { type: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff]) };
        },
      })
    : codec;
}

/** Overwrite a file with a PNG of one colour. */
function paintFile(file: string, width: number, height: number, rgb: number): void {
  writeFileSync(file, solidPng(width, height, rgb));
}

/**
 * The pixels of the picture that differ from its colour at (0, 0): the gap
 * and the decoy, cut into a picture of one colour.
 *
 * @returns Red, green, blue and the pixel's x.
 */
function sliderChanged(picture: Uint8Array | undefined): [number, number, number, number][] {
  const image = decoded(picture);
  const base = image.get(0, 0);
  const changed: [number, number, number, number][] = [];

  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const color = image.get(x, y);

      if (
        Math.abs(redOf(color) - redOf(base)) +
          Math.abs(greenOf(color) - greenOf(base)) +
          Math.abs(blueOf(color) - blueOf(base)) >
        12
      ) {
        changed.push([redOf(color), greenOf(color), blueOf(color), x]);
      }
    }
  }

  return changed;
}

/** Whether a rendered picture's corner is more blue than red. */
function sliderBlue(html: string): boolean {
  const color = decoded(sliderImages(html)[0]).get(2, 2);

  return blueOf(color) > redOf(color);
}

/** A fresh directory for scaled copies. */
function sliderCacheDirectory(): string {
  const directory = temporary('shieldon-slider-test-');

  mkdirSync(directory, { mode: 0o700 });

  return directory;
}

function files(directory: string): string[] {
  return readdirSync(directory).sort();
}

// The backgrounds are kept small (LARGE); vitest.config.ts gives every test
// room for a slow CI runner.
describe('SliderCaptcha', () => {
  let clock: FrozenClock;
  let counters: InMemoryCounterStore;
  let captcha: SliderCaptcha;
  let visitor: Visitor;

  /** A puzzle with the defaults but for `options`. */
  const make = (options: SliderCaptchaOptions = {}, store: CounterStore = counters): Promise<SliderCaptcha> =>
    SliderCaptcha.create(SLIDER_CAPTCHA_SECRET, store, clock, options);

  /**
   * Renders the puzzle as the next process would, where nothing is kept
   * from this one: no background decoded so far.
   */
  const sliderOtherProcess = async (file: string, directory: string): Promise<string> => {
    forgetSliderBackgrounds();

    return (await make({ backgrounds: [file], cacheDirectory: directory })).form(visitor, new FormOptions());
  };

  beforeEach(async () => {
    clock = new FrozenClock(1_728_000_000);
    counters = new InMemoryCounterStore(clock);
    captcha = await make();
    visitor = new Visitor('192.0.2.1');
    forgetSliderBackgrounds();
  });

  afterEach(() => {
    for (const path of made.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it('renders the puzzle, its controls and the answer fields', async () => {
    const html = await captcha.form(visitor, new FormOptions({ nonce: 'n0nce' }));

    expect(
      html.startsWith(
        '<div class="shieldon-slider-captcha" data-max="252" data-submit="auto" data-hint="Drag the slider, or move it with the arrow keys and press Enter',
      ),
    ).toBe(true);
    expect(html).toContain('<img class="shieldon-slider-picture" src="data:image/png;base64,');
    expect(html).toContain('alt="A picture with a piece cut out" width="320" height="160">');
    expect(html).toContain('<img class="shieldon-slider-piece" src="data:image/png;base64,');
    expect(html).toContain('alt="" width="68" height="160">');
    expect(html).toContain(
      '<button type="button" class="shieldon-slider-refresh" aria-label="Get a new puzzle" title="Get a new puzzle" hidden><svg viewBox="0 0 24 24"',
    );
    expect(html).toContain(
      '<div class="shieldon-slider-track" dir="ltr" hidden><span class="shieldon-slider-label" dir="auto" aria-hidden="true">Drag to fit the piece</span>',
    );
    expect(html).toContain('<div class="shieldon-slider-rail"><div class="shieldon-slider-fill"></div>');
    expect(html).toContain(
      'role="slider" tabindex="0" aria-label="Position of the piece" aria-valuemin="0" aria-valuemax="252" aria-valuenow="0"',
    );
    expect(html).toContain(
      '<p class="shieldon-slider-status" role="status" aria-live="polite">This check runs a script in your browser.',
    );
    expect(html).toContain(
      '<input type="hidden" name="shieldon_slider" value=""><input type="hidden" name="shieldon_slider_duration" value="">',
    );
    expect(html).toMatch(
      /name="shieldon_slider_token" value="[a-f0-9]{32}\.1728000300\.[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}"/,
    );
    expect(html).toContain('</div><script nonce="n0nce">(function (shieldonElement) {');
    // The script's leading comment is left out of the page.
    expect(html).not.toContain('Shieldon slider CAPTCHA: the browser side');
  });

  it('waits for the visitor after a failed try, and uses the texts it is given, escaped', async () => {
    const html = await captcha.form(
      visitor,
      new FormOptions({
        text: {
          'slider.hint': '<b>拖動</b>',
          'slider.blocked': '<script>',
          'slider.refresh': '"換一張"',
          'slider.track': '<i>拖</i>',
        },
        retry: true,
      }),
    );

    expect(html).toContain('data-submit="manual" data-hint="&lt;b&gt;拖動&lt;/b&gt;"');
    expect(html).toContain('aria-hidden="true">&lt;i&gt;拖&lt;/i&gt;</span>');
    expect(html).toContain('aria-label="&quot;換一張&quot;"');
    expect(html).toContain('aria-live="polite">&lt;script&gt;</p>');
  });

  it('renders what the browser script is tested against', async () => {
    // The fixture is a form rendered by the PHP class, with the script
    // left out. Comparing the markup around the random values keeps the
    // two in step, and the PHP fixture's token verifies here.
    const shape = (html: string): string =>
      html
        .replace(/<script>[\s\S]*<\/script>/, '<script></script>')
        .replace(/base64,[^"]+"/g, 'base64,IMAGE"')
        .replace(/value="[a-f0-9]{32}\.[^"]+"/g, 'value="TOKEN"');
    const fixture = readFileSync(SLIDER_FIXTURE, 'utf8').trim();

    expect(shape(fixture)).toBe(shape(await captcha.form(visitor, new FormOptions())));
    expect(sliderAnswer(fixture)).toBe(SLIDER_FIXTURE_X);
    expect(await captcha.verify(visitor, sliderInput(fixture, SLIDER_FIXTURE_X))).toBe(true);
  });

  it("accepts the gap's x, once", async () => {
    const input = sliderInput(await captcha.form(visitor, new FormOptions()));

    expect(await captcha.verify(visitor, input)).toBe(true);
    expect(await captcha.verify(visitor, input)).toBe(false);
  });

  it.each([
    ['the tolerance short', -4, true],
    ['the tolerance beyond', 4, true],
    ['a pixel more short', -5, false],
    ['a pixel more beyond', 5, false],
  ])('accepts the piece up to the tolerance off, no further (%s)', async (_name, off, passes) => {
    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html, sliderAnswer(html) + off))).toBe(passes);
  });

  it('takes a tolerance of its own', async () => {
    const strict = await make({ tolerance: 1 });
    const html = await strict.form(visitor, new FormOptions());
    const again = await strict.form(visitor, new FormOptions());

    expect(await strict.verify(visitor, sliderInput(html, sliderAnswer(html) + 1))).toBe(true);
    expect(await strict.verify(visitor, sliderInput(again, sliderAnswer(again) + 2))).toBe(false);
  });

  it('spends the token on a wrong answer too', async () => {
    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html, sliderAnswer(html) - 20))).toBe(false);
    expect(await captcha.verify(visitor, sliderInput(html))).toBe(false);
  });

  it('spends the token on a failed drag check too', async () => {
    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html, undefined, '10'))).toBe(false);
    expect(await captcha.verify(visitor, sliderInput(html))).toBe(false);
  });

  it('refuses an answer after the token expires', async () => {
    const input = sliderInput(await captcha.form(visitor, new FormOptions()));
    clock.advance(300);

    expect(await captcha.verify(visitor, input)).toBe(false);
  });

  it.each([
    ['the most skew allowed', SliderCaptcha.CLOCK_SKEW, true],
    ['one second more', SliderCaptcha.CLOCK_SKEW + 1, false],
  ])('allows a few seconds of clock skew between servers, no more (%s)', async (_name, ahead, passes) => {
    // Issued by a server whose clock runs ahead of this one.
    const other = await SliderCaptcha.create(SLIDER_CAPTCHA_SECRET, counters, new FrozenClock(1_728_000_000 + ahead));

    expect(await captcha.verify(visitor, sliderInput(await other.form(visitor, new FormOptions())))).toBe(passes);
  });

  it('refuses the token from another IP address, without spending it', async () => {
    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(new Visitor('192.0.2.2'), sliderInput(html))).toBe(false);
    expect(await captcha.verify(visitor, sliderInput(html))).toBe(true);
  });

  it.each([
    ['nonce', 0, 'a'.repeat(32)],
    ['expiry', 1, '1728000299'],
    ['token MAC', 2, 'A'.repeat(43)],
    ['answer MAC', 3, 'A'.repeat(43)],
  ])('refuses a token that was altered, without spending it (%s)', async (_name, part, value) => {
    const input = sliderInput(await captcha.form(visitor, new FormOptions()));
    const token = String(input[SliderCaptcha.TOKEN]);

    expect(await captcha.verify(visitor, { ...input, [SliderCaptcha.TOKEN]: sliderTamper(token, part, value) })).toBe(
      false,
    );
    expect(await captcha.verify(visitor, input)).toBe(true);
  });

  const without = (input: Record<string, unknown>, name: string): Record<string, unknown> =>
    Object.fromEntries(Object.entries(input).filter(([key]) => key !== name));

  it.each<[string, (input: Record<string, unknown>) => Record<string, unknown>]>([
    ['no answer', (input) => without(input, SliderCaptcha.ANSWER)],
    ['no duration', (input) => without(input, SliderCaptcha.DURATION)],
    ['no trail', (input) => without(input, SliderCaptcha.TRAIL)],
    ['no token', (input) => without(input, SliderCaptcha.TOKEN)],
    ['an array', (input) => ({ ...input, [SliderCaptcha.ANSWER]: [input[SliderCaptcha.ANSWER]] })],
    ['a fraction', (input) => ({ ...input, [SliderCaptcha.ANSWER]: `${String(input[SliderCaptcha.ANSWER])}.0` })],
    ['a leading zero', (input) => ({ ...input, [SliderCaptcha.ANSWER]: `0${String(input[SliderCaptcha.ANSWER])}` })],
    ['a sign', (input) => ({ ...input, [SliderCaptcha.ANSWER]: `+${String(input[SliderCaptcha.ANSWER])}` })],
    ['a new line', (input) => ({ ...input, [SliderCaptcha.ANSWER]: `${String(input[SliderCaptcha.ANSWER])}\n` })],
    ['beyond the picture', (input) => ({ ...input, [SliderCaptcha.ANSWER]: '253' })],
    ['a negative duration', (input) => ({ ...input, [SliderCaptcha.DURATION]: '-800' })],
    ['a duration of eight digits', (input) => ({ ...input, [SliderCaptcha.DURATION]: '10000000' })],
    [
      'letters in the trail',
      (input) => ({ ...input, [SliderCaptcha.TRAIL]: `a,b,c;${String(input[SliderCaptcha.TRAIL])}` }),
    ],
    [
      'a trail that ends with a separator',
      (input) => ({ ...input, [SliderCaptcha.TRAIL]: `${String(input[SliderCaptcha.TRAIL])};` }),
    ],
    [
      'a point of two values',
      (input) => ({ ...input, [SliderCaptcha.TRAIL]: `0,0;${String(input[SliderCaptcha.TRAIL])}` }),
    ],
    [
      'a trail of 301 points',
      (input) => ({ ...input, [SliderCaptcha.TRAIL]: sliderTrail(Number(input[SliderCaptcha.ANSWER]), 3000, 301) }),
    ],
    ['a trail too long to match', (input) => ({ ...input, [SliderCaptcha.TRAIL]: '1'.repeat(300 * 19 + 1) })],
    ['a malformed token', (input) => ({ ...input, [SliderCaptcha.TOKEN]: `${String(input[SliderCaptcha.TOKEN])}.` })],
  ])('refuses malformed or oversized answers before writing the store (%s)', async (_name, change) => {
    const input = sliderInput(await captcha.form(visitor, new FormOptions()));

    expect(await captcha.verify(visitor, change(input))).toBe(false);
    expect(await captcha.verify(visitor, input)).toBe(true);
  });

  it('takes the longest trail the script may send', async () => {
    const html = await captcha.form(visitor, new FormOptions());
    const x = sliderAnswer(html);

    expect(await captcha.verify(visitor, sliderInput(html, x, '5000', sliderTrail(x, 5000, 300)))).toBe(true);
  });

  it.each([
    ['the shortest', '300', true],
    ['a little too short', '299', false],
    ['as long as the token lasts', '300000', true],
    ['longer than the token', '300001', false],
  ])('checks how long the drag took (%s)', async (_name, duration, passes) => {
    const html = await captcha.form(visitor, new FormOptions());
    const x = sliderAnswer(html);

    expect(await captcha.verify(visitor, sliderInput(html, x, duration, sliderTrail(x, Number(duration))))).toBe(
      passes,
    );
  });

  it('takes a minimum duration of its own, or none', async () => {
    const quick = await make({ minDuration: 0 });
    const html = await quick.form(visitor, new FormOptions());
    const x = sliderAnswer(html);

    expect(await quick.verify(visitor, sliderInput(html, x, '60', sliderTrail(x, 60, 5)))).toBe(true);
  });

  const steps = (x: number, offset: (i: number) => number): string =>
    [0, 1, 2, 3, 4].map((i) => `${String(i * 100)},${String(i * Math.trunc(x / 4))},${String(offset(i))}`).join(';');

  it.each<[string, (x: number) => string, boolean]>([
    ['five points', (x) => sliderTrail(x, 800, 5), true],
    ['four points', (x) => sliderTrail(x, 800, 4), false],
    ['time that goes back', (x) => `0,0,0;100,10,1;90,20,1;200,40,0;300,${String(x)},0`, false],
    ['points at the same time', (x) => `0,0,0;100,10,1;100,12,1;200,40,0;300,${String(x)},0`, true],
    ['all at the same time', (x) => `5,0,0;5,10,1;5,20,1;5,40,0;5,${String(x)},0`, false],
    ['longer than the duration', (x) => `0,0,0;100,10,1;200,20,1;300,40,0;801,${String(x)},0`, false],
    ['ending elsewhere', (x) => sliderTrail(x - 5), false],
    ['ending within the tolerance', (x) => sliderTrail(x - 4), true],
    // Even steps that end within the tolerance of the answer.
    ['a ruler-straight line at an even speed', (x) => steps(x, () => 0), false],
    ['a straight line at an uneven speed', (x) => `0,0,0;100,10,0;200,30,0;300,60,0;400,${String(x)},0`, true],
    ['an even speed that drifts', (x) => steps(x, (i) => (i === 2 ? 1 : 0)), true],
    ['drift only at the start', (x) => steps(x, (i) => (i === 0 ? -1 : 0)), true],
  ])('checks the trail of a pointer drag (%s)', async (_name, trail, passes) => {
    const html = await captcha.form(visitor, new FormOptions());
    const x = sliderAnswer(html);

    expect(await captcha.verify(visitor, sliderInput(html, x, '800', trail(x)))).toBe(passes);
  });

  it.each([
    ['slow enough', '1500', true],
    ['too fast', '120', false],
  ])('takes a keyboard answer without a trail, checking only the duration (%s)', async (_name, duration, passes) => {
    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html, undefined, duration, SliderCaptcha.KEYBOARD))).toBe(passes);
  });

  it('draws a PNG picture and piece of the configured size', async () => {
    const sized = await make({ width: 400, height: 200, pieceSize: 60 });
    const [picture, piece] = sliderImages(await sized.form(visitor, new FormOptions()));

    expect(readPngHeader(picture ?? new Uint8Array())).toMatchObject({ width: 400, height: 200, colorType: 3 });
    // A side of 60, a tab of 12 and 4 pixels of padding on each side.
    expect(readPngHeader(piece ?? new Uint8Array())).toMatchObject({ width: 80, height: 200, colorType: 6 });
    expect(picture?.length).toBeLessThan(20_000);

    const image = decoded(piece);

    // The corners of the piece's column are transparent.
    expect(alphaOf(image.get(0, 0))).toBe(127);
    expect(alphaOf(image.get(79, 199))).toBe(127);
  });

  it('keeps the gap clear of the start and the right edge, and the piece within the picture', async () => {
    for (let i = 0; i < 40; i++) {
      const html = await captcha.form(visitor, new FormOptions());
      const x = sliderAnswer(html);
      const piece = decoded(sliderImages(html)[1]);
      const rows = Array.from({ length: 160 }, (_, row) => row).filter((row) =>
        Array.from({ length: 68 }, (_, column) => column).some((column) => alphaOf(piece.get(column, row)) < 127),
      );
      const edge = Array.from({ length: 160 }, (_, row) => row).filter((row) => alphaOf(piece.get(0, row)) < 127);

      // 68 is the piece's column: the gap is beyond a piece's width from
      // the start and ends inside the picture.
      expect(x).toBeGreaterThanOrEqual(78);
      expect(x).toBeLessThanOrEqual(320 - 68 - 4);
      expect(Math.min(...rows)).toBeGreaterThanOrEqual(4);
      expect(Math.max(...rows)).toBeLessThanOrEqual(160 - 4);
      expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(68);
      // The outline stays inside the column, so nothing of it is cut off
      // at the picture's left edge where the piece starts.
      expect(edge).toEqual([]);
    }
  });

  it.each([
    ['larger and wider', 1200, 300],
    ['smaller and taller', 100, 300],
  ])('cuts the puzzle from a background file, cropped to cover the picture (%s)', async (_name, width, height) => {
    const file = sliderBackground(width, height);
    const photo = await make({ backgrounds: [file] });
    const html = await photo.form(visitor, new FormOptions());
    const picture = decoded(sliderImages(html)[0]);
    const corner = picture.get(319, 159);

    expect(picture.width).toBe(320);
    expect(picture.height).toBe(160);
    // The file's red, give or take the 256-colour palette.
    expect(redOf(corner)).toBeGreaterThan(185);
    expect(greenOf(corner)).toBeLessThan(45);
    expect(await photo.verify(visitor, sliderInput(html))).toBe(true);
  });

  it.each([
    ['missing', '/nonexistent/picture.png'],
    ['a directory', tmpdir()],
    ['not a picture', new URL(import.meta.url).pathname],
  ])('refuses background files it cannot use (%s)', async (_name, file) => {
    await expect(make({ backgrounds: [file] })).rejects.toThrow(InvalidArgumentError);
    await expect(make({ backgrounds: [file] })).rejects.toThrow('must be a readable PNG file that is not interlaced.');
  });

  it('refuses an interlaced PNG, which it does not decode', async () => {
    const file = sliderBackground(400, 200);
    const bytes = readFileSync(file);

    // The interlace method, the last byte of IHDR's data, and its CRC.
    bytes[28] = 1;
    bytes.writeUInt32BE(crc32(bytes.subarray(12, 29)), 29);
    writeFileSync(file, bytes);

    await expect(make({ backgrounds: [file] })).rejects.toThrow('must be a readable PNG file that is not interlaced.');
  });

  it('names the background file it cannot use', async () => {
    await expect(make({ backgrounds: ['/nonexistent/picture.png'] })).rejects.toThrow(
      'The slider CAPTCHA background "/nonexistent/picture.png" must be a readable PNG file that is not interlaced.',
    );
  });

  it.each([
    ['larger and wider', 1200, 300],
    ['smaller and taller', 100, 300],
  ])('cuts the puzzle from a picture the codec reads, cropped to cover it (%s)', async (_name, width, height) => {
    const codec = fakeCodec();
    const photo = await make({ backgrounds: [fakePicture(width, height)], codec });
    const html = await photo.form(visitor, new FormOptions());
    const picture = decoded(sliderImages(html)[0]);
    const corner = picture.get(319, 159);

    // Once in create(), once on the first form().
    expect(codec.decoded).toBe(2);
    expect([picture.width, picture.height]).toEqual([320, 160]);
    expect(blueOf(corner)).toBeGreaterThan(185);
    expect(redOf(corner)).toBeLessThan(45);
    expect(await photo.verify(visitor, sliderInput(html))).toBe(true);

    await photo.form(visitor, new FormOptions());
    expect(codec.decoded).toBe(2);
  });

  it('decodes PNG files itself and an interlaced PNG with the codec', async () => {
    const codec = fakeCodec();
    const interlaced = sliderBackground(400, 200);
    const bytes = readFileSync(interlaced);

    bytes[28] = 1;
    bytes.writeUInt32BE(crc32(bytes.subarray(12, 29)), 29);
    writeFileSync(interlaced, bytes);

    await make({ backgrounds: [sliderBackground(400, 200)], codec });
    expect(codec.decoded).toBe(0);

    await expect(make({ backgrounds: [interlaced], codec })).rejects.toThrow(
      `The slider CAPTCHA background "${interlaced}" must be a readable PNG file that is not interlaced, or a picture the codec reads.`,
    );
    expect(codec.decoded).toBe(1);
  });

  it.each<[string, SliderImageCodec['decode']]>([
    ['returns null', () => null],
    [
      'throws',
      () => {
        throw new Error('unsupported');
      },
    ],
    ['rejects', () => Promise.reject(new Error('unsupported'))],
    ['gives no picture', () => 'picture' as unknown as SliderImage],
    ['gives too few bytes', () => ({ width: 2, height: 2, data: new Uint8Array(15) })],
    ['gives a side of zero', () => ({ width: 0, height: 2, data: new Uint8Array() })],
    ['gives a fractional side', () => ({ width: 1.5, height: 2, data: new Uint8Array(12) })],
    ['gives a string side', () => ({ width: '2', height: 2, data: new Uint8Array(16) }) as unknown as SliderImage],
    ['gives no bytes', () => ({ width: 1, height: 1, data: [0, 0, 0, 255] }) as unknown as SliderImage],
  ])('refuses a background the codec cannot read (it %s)', async (_name, decode) => {
    const file = fakePicture(400, 200);

    await expect(make({ backgrounds: [file], codec: { decode } })).rejects.toThrow(
      `The slider CAPTCHA background "${file}" must be a readable PNG file that is not interlaced, or a picture the codec reads.`,
    );
  });

  it('refuses a missing file without calling the codec', async () => {
    const codec = fakeCodec();

    await expect(make({ backgrounds: ['/nonexistent/picture.jpg'], codec })).rejects.toThrow(
      'or a picture the codec reads.',
    );
    expect(codec.decoded).toBe(0);
  });

  it('refuses a picture the codec reads that is too large', async () => {
    const decode = (): SliderImage => ({ width: 4000, height: 3001, data: new Uint8Array(4000 * 3001 * 4) });

    await expect(make({ backgrounds: [fakePicture(1, 1)], codec: { decode } })).rejects.toThrow(
      'is 4000x3001 pixels; at most 12 megapixels are taken',
    );
  });

  it('refuses a picture the codec read at create() that has since changed past use', async () => {
    const file = fakePicture(400, 200);
    const photo = await make({ backgrounds: [file], codec: fakeCodec() });

    writeFileSync(file, 'not a picture any more');
    await expect(photo.form(visitor, new FormOptions())).rejects.toThrow(
      new RuntimeError(`The slider CAPTCHA background "${file}" cannot be decoded.`),
    );

    let grown = false;
    const growing = await make({
      backgrounds: [fakePicture(400, 200, 0x1e1ec8, file)],
      codec: {
        decode: () => {
          const [width, height] = grown ? [4000, 3001] : [400, 200];
          grown = true;

          return { width, height, data: new Uint8Array(width * height * 4) };
        },
      },
    });

    await expect(growing.form(visitor, new FormOptions())).rejects.toThrow(
      `The slider CAPTCHA background "${file}" is now 4000x3001 pixels, more than the 12 megapixels taken.`,
    );
  });

  it('sends a photo as the codec encodes it, and a drawn picture as PNG', async () => {
    const codec = fakeCodec(true);
    const photo = await make({ backgrounds: [fakePicture(640, 320)], codec });
    const html = await photo.form(visitor, new FormOptions());

    expect(html).toContain('<img class="shieldon-slider-picture" src="data:image/jpeg;base64,/9j/"');
    expect(codec.encoded.map(({ width, height, data }) => [width, height, data.length])).toEqual([
      [320, 160, 320 * 160 * 4],
    ]);
    // Opaque, as the picture is.
    expect(codec.encoded[0]?.data[3]).toBe(255);
    expect(await photo.verify(visitor, sliderInput(html))).toBe(true);

    const drawn = await make({ codec });
    const plain = await drawn.form(visitor, new FormOptions());

    expect(plain).toContain('<img class="shieldon-slider-picture" src="data:image/png;base64,');
    expect(codec.encoded).toHaveLength(1);
  });

  it.each<[string, unknown]>([
    ['a type that is not an image', { type: 'text/html', bytes: new Uint8Array(1) }],
    ['a type that breaks out of the attribute', { type: 'image/png" onerror="x', bytes: new Uint8Array(1) }],
    ['no bytes', { type: 'image/jpeg', bytes: 'x' }],
    ['nothing', null],
  ])('refuses what the codec encodes when it is not a picture (%s)', async (_name, encoded) => {
    const codec = { ...fakeCodec(), encode: () => encoded as { type: string; bytes: Uint8Array } };
    const photo = await make({ backgrounds: [fakePicture(400, 200)], codec });

    await expect(photo.form(visitor, new FormOptions())).rejects.toThrow(
      new RuntimeError('The slider CAPTCHA codec must encode a picture as { type: "image/...", bytes: Uint8Array }.'),
    );
  });

  it.each<[string, SliderCaptchaOptions & { secret?: string }, string]>([
    ['a short secret', { secret: 's'.repeat(15) }, 'The slider CAPTCHA secret must be at least 16 bytes long.'],
    [
      'too narrow',
      { width: 199 },
      'The slider CAPTCHA must be 200 to 640 pixels wide and 100 to 400 high, 199x160 given.',
    ],
    [
      'too wide',
      { width: 641 },
      'The slider CAPTCHA must be 200 to 640 pixels wide and 100 to 400 high, 641x160 given.',
    ],
    ['too low', { height: 99 }, 'The slider CAPTCHA must be 200 to 640 pixels wide and 100 to 400 high, 320x99 given.'],
    [
      'too high',
      { height: 401 },
      'The slider CAPTCHA must be 200 to 640 pixels wide and 100 to 400 high, 320x401 given.',
    ],
    ['a small piece', { pieceSize: 29 }, 'The slider CAPTCHA piece size must be between 30 and 80 pixels, 29 given.'],
    ['a large piece', { pieceSize: 81 }, 'The slider CAPTCHA piece size must be between 30 and 80 pixels, 81 given.'],
    [
      'a piece too wide for the picture',
      { width: 200, pieceSize: 50 },
      'The slider CAPTCHA piece of 50 pixels needs a picture at least 224x76.',
    ],
    [
      'a piece too high for the picture',
      { height: 100, pieceSize: 80 },
      'The slider CAPTCHA piece of 80 pixels needs a picture at least 332x112.',
    ],
    [
      'blind guesses passing too often',
      { tolerance: 6 },
      'The slider CAPTCHA would let a blind guess pass 7.6% of the time (a tolerance of 6 pixels over 171 positions); at most 6% is allowed: lower the tolerance, or widen the picture or shrink the piece.',
    ],
    [
      'a small picture with a large tolerance',
      { width: 200, height: 100, pieceSize: 30, tolerance: 10 },
      'The slider CAPTCHA would let a blind guess pass 21.2% of the time (a tolerance of 10 pixels over 99 positions); at most 6% is allowed: lower the tolerance, or widen the picture or shrink the piece.',
    ],
    [
      'a negative miss limit',
      { maxMisses: -1 },
      'The slider CAPTCHA miss limit must be between 0 (off) and 100, -1 given.',
    ],
    [
      'too many misses allowed',
      { maxMisses: 101 },
      'The slider CAPTCHA miss limit must be between 0 (off) and 100, 101 given.',
    ],
    [
      'a short miss window',
      { missWindow: 59 },
      'The slider CAPTCHA miss window must be between 60 and 86400 seconds, 59 given.',
    ],
    [
      'a long miss window',
      { missWindow: 86401 },
      'The slider CAPTCHA miss window must be between 60 and 86400 seconds, 86401 given.',
    ],
    [
      'an empty cache directory',
      { cacheDirectory: '' },
      'The slider CAPTCHA cache directory must be a path, or null for none.',
    ],
    ['no IPv6 prefix', { ipv6Prefix: 0 }, 'The slider CAPTCHA IPv6 prefix must be between 1 and 128 bits, 0 given.'],
    [
      'a long IPv6 prefix',
      { ipv6Prefix: 129 },
      'The slider CAPTCHA IPv6 prefix must be between 1 and 128 bits, 129 given.',
    ],
    ['no tolerance', { tolerance: 0 }, 'The slider CAPTCHA tolerance must be between 1 and 10 pixels, 0 given.'],
    [
      'too much tolerance',
      { tolerance: 11 },
      'The slider CAPTCHA tolerance must be between 1 and 10 pixels, 11 given.',
    ],
    ['no lifetime', { ttl: 0 }, 'The slider CAPTCHA lifetime must be at least one second, 0 given.'],
    [
      'a negative minimum duration',
      { minDuration: -1 },
      'The slider CAPTCHA minimum duration must be between 0 and 5000 milliseconds and shorter than the lifetime, -1 given.',
    ],
    [
      'a long minimum duration',
      { minDuration: 5001 },
      'The slider CAPTCHA minimum duration must be between 0 and 5000 milliseconds and shorter than the lifetime, 5001 given.',
    ],
    [
      'a minimum duration as long as the lifetime',
      { ttl: 1, minDuration: 1000 },
      'The slider CAPTCHA minimum duration must be between 0 and 5000 milliseconds and shorter than the lifetime, 1000 given.',
    ],
    [
      'a fractional width',
      { width: 320.5 },
      'The slider CAPTCHA must be 200 to 640 pixels wide and 100 to 400 high, 320.5x160 given.',
    ],
  ])('checks its options (%s)', async (_name, { secret, ...options }, message) => {
    const created = SliderCaptcha.create(secret ?? SLIDER_CAPTCHA_SECRET, counters, clock, options);

    await expect(created).rejects.toThrow(InvalidArgumentError);
    await expect(created).rejects.toThrow(message);
  });

  it.each([
    // The smallest needs a smaller tolerance to stay within MAX_BLIND_RATE.
    ['smallest', 200, 100, 30],
    ['largest', 640, 400, 80],
  ])('takes the smallest and largest sizes (%s)', async (_name, width, height, pieceSize) => {
    const sized = await make({ width, height, pieceSize, tolerance: 2 });
    const html = await sized.form(visitor, new FormOptions());

    expect(await sized.verify(visitor, sliderInput(html))).toBe(true);
  });

  it("ships its styles for the page's <head>", () => {
    expect(hasStyles(captcha)).toBe(true);
    expect(captcha.styles()).toContain('.shieldon-slider-piece');
    expect(captcha.styles()).toContain('prefers-reduced-motion');
    expect(captcha.styles()).toContain('touch-action: none');
    expect(captcha.styles()).not.toContain('</style');
  });

  it('cuts a fainter decoy of another shape right of the gap, never left of it', async () => {
    const file = sliderBackground(320, 160);
    // At the defaults the gap is at 78 to 248 and its column is 68 wide: a
    // gap up to 176 leaves room for a decoy on its right.
    const seen = { decoy: 0, none: 0 };
    const photo = await make({ backgrounds: [file] });

    for (let render = 0; render < 60 && Math.min(seen.decoy, seen.none) < 2; render++) {
      const html = await photo.form(visitor, new FormOptions());
      const x = sliderAnswer(html);
      const columns = sliderChanged(sliderImages(html)[0]).map(([, , , column]) => column);
      // The shapes sit 4 pixels inside their columns.
      const right = columns.filter((column) => column >= x + 68 + 16).length;

      // Nothing left of the gap's column; right of it, the decoy whenever
      // it fits (it covers about 2,700 pixels, a few hundred less for its
      // faint edges).
      expect(Math.min(...columns)).toBeGreaterThanOrEqual(x - 16);

      if (x <= 176) {
        expect(right).toBeGreaterThan(1_500);
        seen.decoy++;
      } else {
        expect(right).toBe(0);
        seen.none++;
      }
    }

    expect(Math.min(seen.decoy, seen.none)).toBeGreaterThanOrEqual(2);
  });

  it('shades the gap differently on every render', async () => {
    const file = sliderBackground(320, 160);
    const photo = await make({ width: 224, tolerance: 1, backgrounds: [file] });
    const looks: string[] = [];

    for (let i = 0; i < 4; i++) {
      const changed = sliderChanged(sliderImages(await photo.form(visitor, new FormOptions()))[0]);
      const average = [0, 1, 2].map(
        (channel) => changed.reduce((sum, pixel) => sum + (pixel[channel] ?? 0), 0) / changed.length,
      );

      looks.push(average.map((value) => value.toFixed(1)).join(','));
    }

    // Four renders of the same picture: never twice the same mean colour.
    expect(new Set(looks).size).toBe(4);
  });

  it('sends a photo as PNG when GD has no JPEG, and a drawn picture always', async () => {
    const file = sliderBackground(640, 320);
    const photo = await (await make({ backgrounds: [file] })).form(visitor, new FormOptions());

    expect(photo).toContain('src="data:image/png;base64,');
    expect(await captcha.form(visitor, new FormOptions())).toContain(
      '<img class="shieldon-slider-picture" src="data:image/png;base64,',
    );
  });

  it('keeps no scaled copy on disk without a cache directory', async () => {
    const file = sliderBackground(...LARGE);
    const copies = (): string[] => readdirSync(tmpdir()).filter((name) => /^shieldon-slider-.*\.png$/.test(name));
    const before = copies();
    const html = await (await make({ backgrounds: [file] })).form(visitor, new FormOptions());

    expect(copies()).toEqual(before);
    expect(readPngHeader(sliderImages(html)[0] ?? new Uint8Array())).toMatchObject({ width: 320, height: 160 });
  });

  it("keeps a large background's scaled copy in the cache directory, for the user alone and for other processes", async () => {
    const file = sliderBackground(...LARGE);
    const directory = sliderCacheDirectory();
    const cached = await make({ backgrounds: [file], cacheDirectory: `${directory}/` });
    const html = await cached.form(visitor, new FormOptions());
    const copies = files(directory);
    const copy = join(directory, copies[0] ?? '');

    // Twice the picture's size covers 900x450 at 640x320.
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatch(/^shieldon-slider-[a-f0-9]{24}-[a-f0-9]{16}\.png$/);
    expect(readPngHeader(readFileSync(copy))).toMatchObject({ width: 640, height: 320 });
    expect(statSync(copy).mode & 0o777).toBe(0o600);
    expect(await cached.verify(visitor, sliderInput(html))).toBe(true);

    // The same process keeps the picture it decoded: a blue copy does not
    // show through.
    paintFile(copy, 640, 320, 0x1e1ec8);
    expect(sliderBlue(await cached.form(visitor, new FormOptions()))).toBe(false);

    // Another process takes the copy rather than the file: a blue copy
    // shows through a red picture.
    expect(sliderBlue(await sliderOtherProcess(file, directory))).toBe(true);
  });

  it.each([
    ['larger', 1280, 640],
    ['a pixel off', 641, 320],
  ])('ignores a copy that is not the size of a scaled copy, and writes it again (%s)', async (_name, width, height) => {
    const file = sliderBackground(...LARGE);
    const directory = sliderCacheDirectory();

    await (await make({ backgrounds: [file], cacheDirectory: directory })).form(visitor, new FormOptions());

    const copy = join(directory, files(directory)[0] ?? '');

    paintFile(copy, width, height, 0x1e1ec8);

    expect(sliderBlue(await sliderOtherProcess(file, directory))).toBe(false);
    expect(readPngHeader(readFileSync(copy))).toMatchObject({ width: 640, height: 320 });
  });

  it('ignores a copy that is not a file, or not a PNG', async () => {
    const file = sliderBackground(...LARGE);
    const directory = sliderCacheDirectory();

    await (await make({ backgrounds: [file], cacheDirectory: directory })).form(visitor, new FormOptions());

    const copy = join(directory, files(directory)[0] ?? '');

    writeFileSync(copy, 'not a picture');
    expect(sliderBlue(await sliderOtherProcess(file, directory))).toBe(false);

    rmSync(copy);
    mkdirSync(copy);
    expect(sliderBlue(await sliderOtherProcess(file, directory))).toBe(false);
  });

  it.skipIf(process.geteuid?.() !== 0)('ignores a copy another user owns', async () => {
    const { chownSync } = await import('node:fs');
    const file = sliderBackground(...LARGE);
    const directory = sliderCacheDirectory();

    await (await make({ backgrounds: [file], cacheDirectory: directory })).form(visitor, new FormOptions());

    const copy = join(directory, files(directory)[0] ?? '');

    paintFile(copy, 640, 320, 0x1e1ec8);
    chownSync(copy, 65534, 65534);

    expect(sliderBlue(await sliderOtherProcess(file, directory))).toBe(false);
  });

  it('makes a missing cache directory as a file cache would, and replaces the copy for another size, in a directory glob() would misread', async () => {
    const file = sliderBackground(...LARGE);
    const parent = sliderCacheDirectory();
    // "[x]" is a pattern to glob(): it would match "x", not itself.
    const directory = join(parent, '[x]', 'slider');
    const umask = process.umask(0o022);
    let first: string[];
    let second: string[];
    let mode: number;

    try {
      await (await make({ backgrounds: [file], cacheDirectory: directory })).form(visitor, new FormOptions());
      first = files(directory);
      // The same file for a wider puzzle.
      await (
        await make({ width: 400, backgrounds: [file], cacheDirectory: directory })
      ).form(visitor, new FormOptions());
      second = files(directory);
      mode = statSync(directory).mode & 0o777;
    } finally {
      process.umask(umask);
    }

    // The default mode less the umask.
    expect(mode).toBe(0o755);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(second).not.toEqual(first);
  });

  it("replaces the copy of a background's older version", async () => {
    const file = sliderBackground(...LARGE);
    const directory = sliderCacheDirectory();
    const cached = await make({ backgrounds: [file], cacheDirectory: directory });

    await cached.form(visitor, new FormOptions());

    const old = files(directory);

    // A new version of the picture, of another colour.
    paintFile(file, ...LARGE, 0x1e1ec8);
    utimesSync(file, new Date(), new Date(Date.now() + 10_000));

    const html = await cached.form(visitor, new FormOptions());
    const renewed = files(directory);

    expect(sliderBlue(html)).toBe(true);
    expect(renewed).toHaveLength(1);
    expect(renewed).not.toEqual(old);
    // The file's half of the name stays; its version's changes.
    expect(renewed[0]?.slice(0, 41)).toBe(old[0]?.slice(0, 41));
  });

  it('still draws the puzzle when the copy cannot be written', async () => {
    const file = sliderBackground(...LARGE);
    const parent = sliderCacheDirectory();
    const blocked = join(parent, 'a-file');

    // A directory that cannot be made: a file is in the way.
    writeFileSync(blocked, '');
    expect(
      await (await make({ backgrounds: [file], cacheDirectory: join(blocked, 'x') })).form(visitor, new FormOptions()),
    ).toContain('shieldon_slider_token');

    // A directory that cannot be written.
    chmodSync(parent, 0o500);

    try {
      forgetSliderBackgrounds();
      expect(
        await (await make({ backgrounds: [file], cacheDirectory: parent })).form(visitor, new FormOptions()),
      ).toContain('shieldon_slider_token');
    } finally {
      chmodSync(parent, 0o700);
    }

    expect(files(parent)).toEqual(['a-file']);
  });

  it('fails when a background turned unreadable after it was checked', async () => {
    const file = sliderBackground(400, 200);
    const photo = await make({ backgrounds: [file] });
    const bytes = readFileSync(file);

    // The header stays; the pixels are cut off.
    writeFileSync(file, bytes.subarray(0, 60));

    await expect(photo.form(visitor, new FormOptions())).rejects.toThrow(RuntimeError);
    await expect(photo.form(visitor, new FormOptions())).rejects.toThrow(
      `The slider CAPTCHA background "${file}" cannot be decoded.`,
    );
  });

  /** A PNG header that says 4,001 x 3,000 pixels, with no picture after it. */
  const oversizedPng = (): Buffer => {
    const data = Buffer.alloc(13);

    data.writeUInt32BE(4001, 0);
    data.writeUInt32BE(3000, 4);
    data.set([8, 2, 0, 0, 0], 8);

    const chunk = Buffer.concat([Buffer.from('IHDR'), data]);
    const length = Buffer.alloc(4);
    const crc = Buffer.alloc(4);

    length.writeUInt32BE(13);
    crc.writeUInt32BE(crc32(chunk));

    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), length, chunk, crc]);
  };

  it('refuses a background too large to decode, from its header alone', async () => {
    const file = temporary('slider-', '.png');

    writeFileSync(file, oversizedPng());

    await expect(make({ backgrounds: [file] })).rejects.toThrow('is 4001x3000 pixels; at most 12 megapixels are taken');
  });

  it('refuses a background that was replaced by one too large to decode after it was checked', async () => {
    const file = sliderBackground(400, 200);
    const photo = await make({ backgrounds: [file] });

    writeFileSync(file, oversizedPng());

    await expect(photo.form(visitor, new FormOptions())).rejects.toThrow(RuntimeError);
    await expect(photo.form(visitor, new FormOptions())).rejects.toThrow(
      `The slider CAPTCHA background "${file}" is now 4001x3000 pixels, more than the 12 megapixels taken.`,
    );

    // Put back, the picture is decoded again: the failure was not kept.
    paintFile(file, 400, 200, 0x1e1ec8);
    expect(await photo.form(visitor, new FormOptions())).toContain('shieldon_slider_token');
  });

  it('decodes a background once for visitors who ask at the same time', async () => {
    const file = sliderBackground(600, 300);
    const photo = await make({ backgrounds: [file] });
    const decode = vi.mocked(decodePng);

    decode.mockClear();

    const pages = await Promise.all([1, 2, 3].map(() => photo.form(visitor, new FormOptions())));

    expect(pages.every((page) => page.includes('shieldon_slider_token'))).toBe(true);
    expect(decode).toHaveBeenCalledTimes(1);

    // A new version of the file is decoded again, once.
    paintFile(file, 640, 300, 0x1e1ec8);
    decode.mockClear();
    await Promise.all([1, 2].map(() => photo.form(visitor, new FormOptions())));
    expect(decode).toHaveBeenCalledTimes(1);
  });

  it('locks a client out after three misses until the window has passed', async () => {
    // Issued before the misses, answered right after them.
    const early = await captcha.form(visitor, new FormOptions());

    for (let i = 0; i < 3; i++) {
      const html = await captcha.form(visitor, new FormOptions());

      expect(await captcha.verify(visitor, sliderInput(html, sliderAnswer(html) - 20))).toBe(false);
    }

    expect(await captcha.verify(visitor, sliderInput(early))).toBe(false);
    expect(await captcha.form(visitor, new FormOptions({ text: { 'slider.locked': '<請稍候>' } }))).toBe(
      '<div class="shieldon-slider-captcha" data-locked="true"><p class="shieldon-slider-status" role="status" aria-live="polite">&lt;請稍候&gt;</p></div>',
    );
    expect(await captcha.form(visitor, new FormOptions())).toContain('Too many wrong tries.');
    // Other clients are not locked out.
    expect(await captcha.form(new Visitor('192.0.2.2'), new FormOptions())).toContain('shieldon_slider_token');

    clock.advance(600);

    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html))).toBe(true);
  });

  it.each([
    ['one minute', 60, '1'],
    ['a part of a minute more', 61, '2'],
    ['the default', 600, '10'],
  ])('says how long to wait at most, in minutes rounded up from the window (%s)', async (_name, window, minutes) => {
    const strict = await make({ maxMisses: 1, missWindow: window });
    const html = await strict.form(visitor, new FormOptions());

    await strict.verify(visitor, sliderInput(html, sliderAnswer(html) - 20));

    expect(await strict.form(visitor, new FormOptions())).toContain(
      `Too many wrong tries. Please wait up to ${minutes} min, then reload the page.`,
    );
    expect(
      await strict.form(visitor, new FormOptions({ text: { 'slider.locked': '請等候最多 :minutes 分鐘。' } })),
    ).toContain(`請等候最多 ${minutes} 分鐘。`);
  });

  it('turns the miss limit off at 0, leaving the store alone', async () => {
    const lenient = await make({ maxMisses: 0 });

    for (let i = 0; i < 20; i++) {
      const html = await lenient.form(visitor, new FormOptions());

      expect(await lenient.verify(visitor, sliderInput(html, sliderAnswer(html) - 20))).toBe(false);
    }

    const html = await lenient.form(visitor, new FormOptions());

    expect(html).toContain('shieldon_slider_token');
    expect(await counters.get('shieldon:captcha:slider:misses:192.0.2.1')).toBe(0);
    expect(await lenient.verify(visitor, sliderInput(html))).toBe(true);
  });

  it('counts answers posted at once as they arrive, not after their verdicts', async () => {
    // A store that hands over to the next request after each call, as
    // concurrent requests interleave: every request makes its first call
    // before any makes its second.
    const pause = <T>(value: T): Promise<T> =>
      new Promise((resolve) => {
        setImmediate(() => {
          resolve(value);
        });
      });
    const store: CounterStore = {
      increment: async (key, ttl) => pause(await counters.increment(key, ttl)),
      get: async (key) => pause(await counters.get(key)),
      forget: async (key) => {
        await counters.forget(key);
        await pause(0);
      },
      touch: (pool, member, ttl) => counters.touch(pool, member, ttl),
      forgetPool: (pool) => counters.forgetPool(pool),
    };
    const shared = await make({}, store);
    // A script fetches ten puzzles, then posts ten answers at once; all ten
    // are right, to show how many are looked at.
    const inputs: Record<string, unknown>[] = [];

    for (let i = 0; i < 10; i++) {
      inputs.push(sliderInput(await shared.form(visitor, new FormOptions())));
    }

    const verdicts = await Promise.all(inputs.map((input) => shared.verify(visitor, input)));

    // Three tries were reserved before any verdict; the other seven were
    // refused unseen.
    expect(verdicts.filter(Boolean)).toHaveLength(3);
  });

  it('does not count a spent token sent again, as a reload of the failed page sends it', async () => {
    const html = await captcha.form(visitor, new FormOptions());
    const input = sliderInput(html, sliderAnswer(html) - 20);

    for (let i = 0; i < 5; i++) {
      expect(await captcha.verify(visitor, input)).toBe(false);
    }

    // One miss, the first post's; not five, which would lock the visitor out.
    expect(await counters.get('shieldon:captcha:slider:misses:192.0.2.1')).toBe(1);
    expect(await captcha.form(visitor, new FormOptions())).toContain('shieldon_slider_token');
  });

  it('counts a failed drag check as a miss, and a pass clears the count', async () => {
    const miss = async (): Promise<void> => {
      const html = await captcha.form(visitor, new FormOptions());

      await captcha.verify(visitor, sliderInput(html, undefined, '10'));
    };

    await miss();
    await miss();

    let html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html))).toBe(true);

    await miss();
    await miss();
    html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html))).toBe(true);
  });

  it('counts only answers with an authentic token, so nobody can lock out another address', async () => {
    for (let i = 0; i < 10; i++) {
      const html = await captcha.form(visitor, new FormOptions());
      const input = sliderInput(html, sliderAnswer(html) - 20);

      await captcha.verify(visitor, {
        ...input,
        [SliderCaptcha.TOKEN]: sliderTamper(String(input[SliderCaptcha.TOKEN]), 3, 'A'.repeat(43)),
      });
      // Another address sending this visitor's tokens.
      await captcha.verify(new Visitor('192.0.2.99'), input);
    }

    const html = await captcha.form(visitor, new FormOptions());

    expect(await captcha.verify(visitor, sliderInput(html))).toBe(true);
  });

  it('counts an IPv6 network as one client, by the prefix it is given', async () => {
    const strict = await make({ maxMisses: 2, missWindow: 60, ipv6Prefix: 64 });
    const miss = async (ip: string): Promise<void> => {
      const html = await strict.form(new Visitor(ip), new FormOptions());

      await strict.verify(new Visitor(ip), sliderInput(html, sliderAnswer(html, ip) - 20));
    };

    await miss('2001:db8::1');
    await miss('2001:db8::2');

    expect(await strict.form(new Visitor('2001:db8::3'), new FormOptions())).toContain('data-locked="true"');
    expect(await strict.form(new Visitor('2001:db8:0:1::1'), new FormOptions())).toContain('shieldon_slider_token');

    clock.advance(60);

    expect(await strict.form(new Visitor('2001:db8::3'), new FormOptions())).toContain('shieldon_slider_token');
  });

  it('keeps the secret out of its errors and its fields', async () => {
    await expect(make({ width: 1 })).rejects.not.toThrow(/secret of 32/);
    expect(JSON.stringify(captcha)).not.toContain('secret of 32');
    expect(rgba(1, 2, 3)).toBe(0x010203);
  });
});

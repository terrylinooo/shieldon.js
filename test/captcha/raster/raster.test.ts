import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  ALPHA_TRANSPARENT,
  Bitmap,
  alphaOf,
  blend,
  blueOf,
  greenOf,
  redOf,
  rgba,
} from '../../../src/captcha/raster/bitmap.js';
import { FONT_HEIGHT, FONT_WIDTH, drawCharacter } from '../../../src/captcha/raster/font.js';
import { decodePng, encodePalettePng, encodePng, readPngHeader } from '../../../src/captcha/raster/png.js';

function chunk(name: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);

  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));

  return Buffer.concat([length, body, crc]);
}

/** A PNG file of `rows` (unfiltered scanlines) at any depth and colour type, with extra chunks before IDAT. */
function rawPng(
  width: number,
  height: number,
  depth: number,
  type: number,
  rows: number[][],
  extra: Buffer[] = [],
): Uint8Array {
  const header = Buffer.alloc(13);

  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([depth, type, 0, 0, 0], 8);

  const data = Buffer.concat(rows.map((row) => Buffer.from([0, ...row])));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    ...extra,
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', new Uint8Array()),
  ]);
}

function channels(color: number): number[] {
  return [redOf(color), greenOf(color), blueOf(color), alphaOf(color)];
}

describe('Bitmap', () => {
  it('starts opaque black, and refuses an empty picture', () => {
    expect(new Bitmap(2, 2).get(1, 1)).toBe(0);
    expect(() => new Bitmap(0, 1)).toThrow(RangeError);
    expect(() => new Bitmap(1.5, 1)).toThrow('A picture must be at least 1x1 pixels, 1.5x1 given.');
  });

  it('blends a translucent colour as gdAlphaBlend() does', () => {
    const red = rgba(255, 0, 0);

    expect(blend(red, rgba(0, 0, 255))).toBe(rgba(0, 0, 255));
    expect(blend(red, rgba(0, 0, 255, ALPHA_TRANSPARENT))).toBe(red);
    expect(blend(rgba(255, 0, 0, ALPHA_TRANSPARENT), rgba(0, 0, 255, 60))).toBe(rgba(0, 0, 255, 60));
    expect(channels(blend(red, rgba(0, 0, 255, 64)))).toEqual([128, 0, 126, 0]);
    expect(channels(blend(rgba(255, 0, 0, 64), rgba(0, 0, 255, 64)))).toEqual([84, 0, 170, 32]);
  });

  it('sets a pixel with or without blending, and ignores pixels outside', () => {
    const image = new Bitmap(2, 2);

    image.set(0, 0, rgba(255, 255, 255, 64));
    expect(channels(image.get(0, 0))).toEqual([126, 126, 126, 0]);

    image.alphaBlending = false;
    image.set(1, 0, rgba(255, 255, 255, 64));
    expect(channels(image.get(1, 0))).toEqual([255, 255, 255, 64]);

    image.set(-1, 0, rgba(1, 1, 1));
    image.set(0, 2, rgba(1, 1, 1));
    expect(image.get(-1, 0)).toBe(0);
    expect(image.get(5, 5)).toBe(0);
  });

  it('fills rectangles corner to corner in either order, clipped', () => {
    const image = new Bitmap(4, 4);

    image.fillRect(5, 5, 2, 2, rgba(9, 9, 9));
    image.fillRect(-3, 7, 0, 3, rgba(1, 1, 1));

    expect([image.get(2, 2), image.get(3, 3), image.get(1, 1)]).toEqual([rgba(9, 9, 9), rgba(9, 9, 9), 0]);
    expect([image.get(0, 3), image.get(1, 3)]).toEqual([rgba(1, 1, 1), 0]);
  });

  it('fills ellipses, flat ones as a line, each pixel once', () => {
    const image = new Bitmap(11, 11);
    const ink = rgba(0, 0, 255, 64);

    image.fillEllipse(5, 5, 10, 6, ink);
    image.fillEllipse(5, 0, 6, 1, rgba(255, 0, 0));

    expect(image.get(5, 5)).toBe(blend(0, ink));
    expect(image.get(0, 5)).toBe(blend(0, ink));
    expect(image.get(0, 2)).toBe(0);
    expect(image.get(5, 9)).toBe(0);
    expect([image.get(2, 0), image.get(8, 0), image.get(9, 0)]).toEqual([rgba(255, 0, 0), rgba(255, 0, 0), 0]);
  });

  it('fills polygons by rows, each pixel once, flat edges too', () => {
    const image = new Bitmap(10, 10);
    const ink = rgba(0, 255, 0, 64);

    image.fillPolygon([0, 0, 8, 0, 0, 8], ink);
    image.fillPolygon([1, 9, 1, 9, 1, 9], rgba(255, 0, 0));

    expect(image.get(1, 1)).toBe(blend(0, ink));
    expect(image.get(7, 7)).toBe(0);
    expect(image.get(0, 8)).toBe(blend(0, ink));
  });

  it('draws thick lines across their run, flat or steep', () => {
    const image = new Bitmap(10, 10);
    const ink = rgba(255, 255, 255);

    image.line(0, 2, 9, 2, ink, 2);
    image.line(6, 0, 6, 9, ink, 2);
    image.line(3, 3, 3, 3, ink);

    expect([image.get(0, 1), image.get(0, 2), image.get(0, 3)]).toEqual([ink, ink, 0]);
    expect([image.get(5, 8), image.get(6, 8), image.get(7, 8)]).toEqual([ink, ink, 0]);
    expect(image.get(3, 3)).toBe(ink);
  });

  it('resamples an area as the average of the pixels it covers, weighted by opacity', () => {
    const source = new Bitmap(2, 2);

    source.alphaBlending = false;
    source.fillRect(0, 0, 0, 1, rgba(200, 0, 0));
    source.fillRect(1, 0, 1, 1, rgba(0, 0, 200, ALPHA_TRANSPARENT));

    const target = source.scaled(1, 1);
    const larger = new Bitmap(4, 4);

    larger.copyResampled(source, 0, 0, 0, 0, 4, 4, 2, 2);

    expect(channels(target.get(0, 0))).toEqual([200, 0, 0, 64]);
    expect(channels(larger.get(0, 0))).toEqual([200, 0, 0, 0]);
    // Fully transparent over black: the black shows.
    expect(channels(larger.get(3, 3))).toEqual([0, 0, 0, 0]);
  });

  it('reads and writes RGBA bytes with 8-bit alpha, as the PNG code does', () => {
    const data = new Uint8Array([200, 10, 20, 255, 0, 0, 200, 0, 1, 2, 3, 128]);
    const image = Bitmap.fromRgba(3, 1, data);

    expect([0, 1, 2].map((x) => channels(image.get(x, 0)))).toEqual([
      [200, 10, 20, 0],
      [0, 0, 200, ALPHA_TRANSPARENT],
      [1, 2, 3, 63],
    ]);
    expect([...image.toRgba()]).toEqual([...(decodePng(encodePng(image, true))?.toRgba() ?? [])]);
    expect([...image.toRgba()]).toEqual([200, 10, 20, 255, 0, 0, 200, 0, 1, 2, 3, 129]);
  });

  it('refuses RGBA bytes that are not four a pixel', () => {
    expect(() => Bitmap.fromRgba(2, 2, new Uint8Array(15))).toThrow(
      new RangeError('A 2x2 picture takes 16 bytes of RGBA, 15 given.'),
    );
    expect(() => Bitmap.fromRgba(0, 2, new Uint8Array())).toThrow(RangeError);
  });
});

describe('the bitmap font', () => {
  it('draws upper-case letters and digits in cells of the font size, nothing for other characters', () => {
    const image = new Bitmap(FONT_WIDTH, FONT_HEIGHT);
    const ink = rgba(255, 255, 255);

    drawCharacter(image, 0, 0, 'I', ink);
    expect([image.get(2, 0), image.get(0, 0), image.get(4, 2)]).toEqual([ink, 0, ink]);

    const blank = new Bitmap(FONT_WIDTH, FONT_HEIGHT);

    drawCharacter(blank, 0, 0, 'a', ink);
    drawCharacter(blank, 0, 0, 'constructor', ink);
    expect(blank.pixels.every((pixel) => pixel === 0)).toBe(true);

    for (const character of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      const cell = new Bitmap(FONT_WIDTH, FONT_HEIGHT);

      drawCharacter(cell, 0, 0, character, ink);
      expect(cell.pixels.some((pixel) => pixel === ink)).toBe(true);
    }
  });
});

describe('PNG', () => {
  it('writes and reads back true colour, with and without alpha', () => {
    const image = new Bitmap(3, 2);

    image.alphaBlending = false;
    image.set(0, 0, rgba(10, 20, 30));
    image.set(1, 0, rgba(200, 100, 50, 127));
    image.set(2, 1, rgba(1, 2, 3, 64));

    const withAlpha = decodePng(encodePng(image, true));
    const opaque = decodePng(encodePng(image, false));

    expect(readPngHeader(encodePng(image, true))).toEqual({
      width: 3,
      height: 2,
      bitDepth: 8,
      colorType: 6,
      interlaced: false,
    });
    expect(withAlpha?.pixels).toEqual(image.pixels);
    expect(opaque?.get(1, 0)).toBe(rgba(200, 100, 50));
  });

  it('writes a palette of every colour when there are few, and reads it back', () => {
    const image = new Bitmap(4, 1);

    image.fillRect(0, 0, 1, 0, rgba(255, 0, 0));
    image.fillRect(2, 0, 3, 0, rgba(0, 0, 255));

    const png = encodePalettePng(image);

    expect(readPngHeader(png)?.colorType).toBe(3);
    expect(decodePng(png)?.pixels).toEqual(image.pixels);
  });

  it('cuts more than 256 colours down to 256 by median cut', () => {
    const image = new Bitmap(64, 64);

    for (let i = 0; i < 64 * 64; i++) {
      image.set(i % 64, Math.trunc(i / 64), rgba(i & 0xff, (i >> 4) & 0xff, (i * 7) & 0xff));
    }

    const back = decodePng(encodePalettePng(image));
    const colours = new Set(back?.pixels);

    expect(colours.size).toBeLessThanOrEqual(256);
    expect(colours.size).toBeGreaterThan(200);
    // Close to the original colours.
    expect(Math.abs(redOf(back?.get(10, 10) ?? 0) - redOf(image.get(10, 10)))).toBeLessThan(40);
  });

  it('reads grey pictures at every depth, with a transparent grey', () => {
    // Depth 1: black and white; depth 2: four greys; 16: high bytes.
    expect(decodePng(rawPng(8, 1, 1, 0, [[0b10100000]]))?.get(0, 0)).toBe(rgba(255, 255, 255));
    expect(decodePng(rawPng(8, 1, 1, 0, [[0b10100000]]))?.get(1, 0)).toBe(rgba(0, 0, 0));
    expect(decodePng(rawPng(4, 1, 2, 0, [[0b00011011]]))?.get(1, 0)).toBe(rgba(85, 85, 85));
    expect(decodePng(rawPng(2, 1, 4, 0, [[0xf0]]))?.get(0, 0)).toBe(rgba(255, 255, 255));
    expect(decodePng(rawPng(1, 1, 16, 0, [[0x12, 0x34]]))?.get(0, 0)).toBe(rgba(0x12, 0x12, 0x12));

    const keyed = decodePng(rawPng(2, 1, 8, 0, [[7, 8]], [chunk('tRNS', Uint8Array.of(0, 7))]));

    expect(alphaOf(keyed?.get(0, 0) ?? 0)).toBe(127);
    expect(alphaOf(keyed?.get(1, 0) ?? 0)).toBe(0);
  });

  it('reads grey with alpha, true colour at 16 bits and a transparent colour', () => {
    expect(channels(decodePng(rawPng(1, 1, 8, 4, [[50, 0]]))?.get(0, 0) ?? 0)).toEqual([50, 50, 50, 127]);
    expect(channels(decodePng(rawPng(1, 1, 16, 2, [[1, 9, 2, 9, 3, 9]]))?.get(0, 0) ?? 0)).toEqual([1, 2, 3, 0]);
    expect(channels(decodePng(rawPng(1, 1, 16, 6, [[1, 0, 2, 0, 3, 0, 255, 0]]))?.get(0, 0) ?? 0)).toEqual([
      1, 2, 3, 0,
    ]);

    const keyed = decodePng(rawPng(2, 1, 8, 2, [[1, 2, 3, 1, 2, 4]], [chunk('tRNS', Uint8Array.of(0, 1, 0, 2, 0, 3))]));

    expect(alphaOf(keyed?.get(0, 0) ?? 0)).toBe(127);
    expect(alphaOf(keyed?.get(1, 0) ?? 0)).toBe(0);
  });

  it('reads palettes at small depths, with transparent entries', () => {
    const plte = chunk('PLTE', Uint8Array.of(255, 0, 0, 0, 255, 0));
    const trns = chunk('tRNS', Uint8Array.of(0));
    const image = decodePng(rawPng(2, 1, 1, 3, [[0b01000000]], [plte, trns]));

    expect(channels(image?.get(0, 0) ?? 0)).toEqual([255, 0, 0, 127]);
    expect(channels(image?.get(1, 0) ?? 0)).toEqual([0, 255, 0, 0]);
    // An entry beyond the palette is black.
    expect(decodePng(rawPng(1, 1, 8, 3, [[9]], [plte]))?.get(0, 0)).toBe(0);
  });

  it('undoes every filter', () => {
    const image = new Bitmap(5, 5);

    for (let i = 0; i < 25; i++) {
      image.set(i % 5, Math.trunc(i / 5), rgba(i * 10, 255 - i * 7, (i * 37) & 0xff, i % 3 === 0 ? 0 : 40));
    }

    image.alphaBlending = false;
    image.fillRect(0, 4, 4, 4, rgba(3, 3, 3));

    expect(decodePng(encodePng(image, true))?.pixels).toEqual(image.pixels);
  });

  it('refuses what it cannot read', () => {
    const good = encodePng(new Bitmap(2, 2), false);
    const corrupt = Uint8Array.from(good);
    const plte = rawPng(1, 1, 8, 3, [[0]]);
    const short = rawPng(2, 2, 8, 0, [[1, 2]]);
    const notZlib = Buffer.concat([
      good.subarray(0, 33),
      chunk('IDAT', Uint8Array.of(1, 2, 3)),
      chunk('IEND', new Uint8Array()),
    ]);
    const noEnd = good.subarray(0, good.length - 12);

    corrupt[40] = (corrupt[40] ?? 0) ^ 0xff;

    expect(readPngHeader(good.subarray(0, 32))).toBeNull();
    expect(readPngHeader(Uint8Array.from([...good.subarray(0, 25), 7, ...good.subarray(26)]))).toBeNull();
    expect(readPngHeader(rawPng(1, 1, 3, 0, [[0]]))).toBeNull();
    expect(decodePng(new Uint8Array())).toBeNull();
    expect(decodePng(corrupt)).toBeNull();
    expect(decodePng(plte)).toBeNull();
    expect(decodePng(short)).toBeNull();
    expect(decodePng(notZlib)).toBeNull();
    expect(decodePng(noEnd)).toBeNull();
  });

  it('never inflates the image data past the size the header gives (a decompression bomb)', () => {
    // A 2 x 2 header over a megabyte of zeros: honest data is 2 x (1 + 2) bytes.
    const bomb = rawPng(
      2,
      2,
      8,
      0,
      Array.from({ length: 1 << 18 }, () => [0, 0, 0]),
    );

    expect(bomb.length).toBeLessThan(4096);
    expect(decodePng(bomb)).toBeNull();
    expect(
      decodePng(
        rawPng(2, 2, 8, 0, [
          [1, 2],
          [3, 4],
        ]),
      )?.get(1, 1),
    ).toBe(rgba(4, 4, 4));
  });

  it('refuses a picture of more than maxPixels pixels, by its header', () => {
    const png = encodePng(new Bitmap(4, 3), false);

    expect(decodePng(png, 11)).toBeNull();
    expect(decodePng(png, 12)?.width).toBe(4);
  });
});

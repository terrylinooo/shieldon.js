/**
 * PNG files for the CAPTCHA pictures, over node:zlib (ext-gd's imagepng()
 * and imagecreatefromstring() for PNG).
 *
 * The encoder writes a true-colour picture, with or without its alpha
 * channel, or a palette of at most 256 colours (imagetruecolortopalette()
 * without dithering, by median cut). The decoder reads every PNG that
 * is not interlaced: grey, true colour, palette, with or without alpha
 * or a tRNS chunk, at any bit depth (16-bit samples keep their high
 * byte, as libpng's png_set_strip_16() does for GD).
 *
 * @internal Not exported from the package root.
 */
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { ALPHA_TRANSPARENT, Bitmap, alphaOf, blueOf, greenOf, redOf, rgba } from './bitmap.js';

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

/** The header of a PNG file. */
export interface PngHeader {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  readonly colorType: number;
  readonly interlaced: boolean;
}

/** The samples per pixel of each colour type, and the bit depths it may have. */
const COLOR_TYPES: ReadonlyMap<number, { samples: number; depths: readonly number[] }> = new Map([
  [0, { samples: 1, depths: [1, 2, 4, 8, 16] }],
  [2, { samples: 3, depths: [8, 16] }],
  [3, { samples: 1, depths: [1, 2, 4, 8] }],
  [4, { samples: 2, depths: [8, 16] }],
  [6, { samples: 4, depths: [8, 16] }],
]);

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/**
 * The header of a PNG file, read from its first 33 bytes, or null when
 * they are not the start of a PNG file this decoder reads the format of
 * (a known colour type at an allowed bit depth, positive sides).
 */
export function readPngHeader(bytes: Uint8Array): PngHeader | null {
  if (bytes.length < 33 || SIGNATURE.some((byte, i) => bytes[i] !== byte)) {
    return null;
  }

  const data = view(bytes);
  const name = String.fromCharCode(...bytes.subarray(12, 16));
  const header = {
    width: data.getUint32(16),
    height: data.getUint32(20),
    bitDepth: bytes[24] ?? 0,
    colorType: bytes[25] ?? 0,
    interlaced: bytes[28] === 1,
  };
  const type = COLOR_TYPES.get(header.colorType);

  return name === 'IHDR' &&
    data.getUint32(8) === 13 &&
    header.width > 0 &&
    header.height > 0 &&
    type?.depths.includes(header.bitDepth) === true
    ? header
    : null;
}

function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const body = out.subarray(4, 8 + data.length);

  view(out).setUint32(0, data.length);
  body.set(Buffer.from(name, 'latin1'));
  body.set(data, 4);
  view(out).setUint32(8 + data.length, crc32(body));

  return out;
}

function ihdr(image: Bitmap, colorType: number): Uint8Array {
  const data = new Uint8Array(13);

  view(data).setUint32(0, image.width);
  view(data).setUint32(4, image.height);
  data[8] = 8;
  data[9] = colorType;

  return chunk('IHDR', data);
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;

  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }

  return out;
}

/** The Paeth predictor of the PNG specification. */
function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toCorner = Math.abs(estimate - corner);

  if (toLeft <= toUp && toLeft <= toCorner) {
    return left;
  }

  return toUp <= toCorner ? up : corner;
}

/** The byte a filter predicts at `i` of `row`, from the row before and the pixel to the left. */
function predict(filter: number, row: Uint8Array, previous: Uint8Array, i: number, bpp: number): number {
  const left = i >= bpp ? (row[i - bpp] ?? 0) : 0;
  const up = previous[i] ?? 0;
  const corner = i >= bpp ? (previous[i - bpp] ?? 0) : 0;

  switch (filter) {
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return (left + up) >> 1;
    case 4:
      return paeth(left, up, corner);
    default:
      return 0;
  }
}

/**
 * The scanlines of `rows`, each with the filter that gives the smallest
 * sum of absolute differences (the PNG specification's heuristic), or
 * none for a palette, as libpng does.
 */
function filterRows(rows: readonly Uint8Array[], bpp: number, adaptive: boolean): Uint8Array {
  const out: Uint8Array[] = [];
  let previous: Uint8Array = new Uint8Array(rows[0]?.length ?? 0);

  for (const row of rows) {
    let best = Uint8Array.of(0, ...row);
    let bestScore = Infinity;

    for (const filter of adaptive ? [0, 1, 2, 3, 4] : [0]) {
      const line = new Uint8Array(row.length + 1);
      let score = 0;

      line[0] = filter;

      for (let i = 0; i < row.length; i++) {
        const value = ((row[i] ?? 0) - predict(filter, row, previous, i, bpp)) & 0xff;

        line[i + 1] = value;
        score += value < 128 ? value : 256 - value;
      }

      if (score < bestScore) {
        best = line;
        bestScore = score;
      }
    }

    out.push(best);
    previous = row;
  }

  return concat(out);
}

function png(
  image: Bitmap,
  colorType: number,
  rows: readonly Uint8Array[],
  bpp: number,
  extra: Uint8Array[],
): Uint8Array {
  const data = deflateSync(filterRows(rows, bpp, colorType !== 3), { level: 6 });

  return concat([SIGNATURE, ihdr(image, colorType), ...extra, chunk('IDAT', data), chunk('IEND', new Uint8Array())]);
}

/**
 * imagepng() of a true-colour picture: RGBA with GD's alpha widened to 8
 * bits when `alpha` is true (imagesavealpha()), RGB otherwise.
 */
export function encodePng(image: Bitmap, alpha: boolean): Uint8Array {
  const channels = alpha ? 4 : 3;
  const rows: Uint8Array[] = [];

  for (let y = 0; y < image.height; y++) {
    const row = new Uint8Array(image.width * channels);

    for (let x = 0; x < image.width; x++) {
      const pixel = image.get(x, y);
      const a = alphaOf(pixel);

      row.set([redOf(pixel), greenOf(pixel), blueOf(pixel)], x * channels);

      if (alpha) {
        // gd_png.c: 7-bit alpha, 0 opaque, to 8-bit, 255 opaque.
        row[x * channels + 3] = 255 - ((a << 1) + (a >> 6));
      }
    }

    rows.push(row);
  }

  return png(image, alpha ? 6 : 2, rows, channels, []);
}

interface Box {
  readonly colors: readonly number[];
  /** The widest channel (16 red, 8 green, 0 blue). */
  readonly shift: number;
  /** How wide it is. */
  readonly range: number;
}

function box(colors: readonly number[]): Box {
  let shift = 16;
  let range = -1;

  for (const channel of [16, 8, 0]) {
    let low = 255;
    let high = 0;

    for (const color of colors) {
      const value = (color >> channel) & 0xff;

      low = Math.min(low, value);
      high = Math.max(high, value);
    }

    if (high - low > range) {
      [shift, range] = [channel, high - low];
    }
  }

  return { colors, shift, range };
}

/**
 * A palette of at most 256 colours for `counts` (opaque colours and how
 * many pixels have them): every colour when there are few enough,
 * otherwise median cut, splitting the box whose widest channel times
 * its colours is largest; each colour maps to its box's average.
 */
function quantize(counts: ReadonlyMap<number, number>): { palette: number[]; index: Map<number, number> } {
  const boxes: Box[] = [box([...counts.keys()])];

  while (boxes.length < 256) {
    let chosen = -1;

    boxes.forEach((candidate, i) => {
      const best = boxes[chosen];

      if (
        candidate.range > 0 &&
        (best === undefined || candidate.range * candidate.colors.length > best.range * best.colors.length)
      ) {
        chosen = i;
      }
    });

    const split = boxes[chosen];

    if (split === undefined) {
      break;
    }

    const sorted = [...split.colors].sort((a, b) => ((a >> split.shift) & 0xff) - ((b >> split.shift) & 0xff));
    const half = sorted.length >> 1;

    boxes.splice(chosen, 1, box(sorted.slice(0, half)), box(sorted.slice(half)));
  }

  const index = new Map<number, number>();
  const palette = boxes.map((entry, i) => {
    let red = 0;
    let green = 0;
    let blue = 0;
    let total = 0;

    for (const color of entry.colors) {
      const count = counts.get(color) ?? 0;

      red += redOf(color) * count;
      green += greenOf(color) * count;
      blue += blueOf(color) * count;
      total += count;
      index.set(color, i);
    }

    return rgba(Math.round(red / total), Math.round(green / total), Math.round(blue / total));
  });

  return { palette, index };
}

/**
 * imagetruecolortopalette($image, false, 256) then imagepng(): a palette
 * PNG of an opaque picture (alpha is dropped).
 */
export function encodePalettePng(image: Bitmap): Uint8Array {
  const counts = new Map<number, number>();

  for (const pixel of image.pixels) {
    const color = pixel & 0xffffff;

    counts.set(color, (counts.get(color) ?? 0) + 1);
  }

  const { palette, index } = quantize(counts);
  const rows: Uint8Array[] = [];

  for (let y = 0; y < image.height; y++) {
    rows.push(Uint8Array.from({ length: image.width }, (_, x) => index.get(image.get(x, y) & 0xffffff) ?? 0));
  }

  const plte = Uint8Array.from(palette.flatMap((color) => [redOf(color), greenOf(color), blueOf(color)]));

  return png(image, 3, rows, 1, [chunk('PLTE', plte)]);
}

/** The chunks of a PNG file after its signature, by name, in order; null when one is cut short or its CRC is wrong. */
function chunks(bytes: Uint8Array): [string, Uint8Array][] | null {
  const out: [string, Uint8Array][] = [];
  const data = view(bytes);
  let at = SIGNATURE.length;

  while (at + 12 <= bytes.length) {
    const length = data.getUint32(at);
    const end = at + 12 + length;

    if (end > bytes.length || crc32(bytes.subarray(at + 4, end - 4)) !== data.getUint32(end - 4)) {
      return null;
    }

    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));

    out.push([name, bytes.subarray(at + 8, end - 4)]);

    if (name === 'IEND') {
      return out;
    }

    at = end;
  }

  return null;
}

/** The value of each sample of an unfiltered row, 16-bit samples cut to their high byte. */
function samples(row: Uint8Array, count: number, depth: number): number[] {
  const out: number[] = [];

  for (let i = 0; i < count; i++) {
    if (depth === 16) {
      out.push(row[i * 2] ?? 0);
    } else if (depth === 8) {
      out.push(row[i] ?? 0);
    } else {
      const bit = i * depth;

      out.push(((row[bit >> 3] ?? 0) >> (8 - depth - (bit & 7))) & ((1 << depth) - 1));
    }
  }

  return out;
}

/**
 * imagecreatefromstring() for a PNG file: a true-colour picture with
 * GD's 7-bit alpha, or null when the file is not a PNG this decoder
 * reads (interlaced, cut short, corrupt) or has more than `maxPixels`
 * pixels. The image data is never inflated past the size the header
 * gives, so a decompression bomb costs no more memory than an honest
 * picture of its size.
 */
export function decodePng(bytes: Uint8Array, maxPixels = Number.POSITIVE_INFINITY): Bitmap | null {
  const header = readPngHeader(bytes);
  const list = header === null || header.interlaced || header.width * header.height > maxPixels ? null : chunks(bytes);

  if (header === null || list === null) {
    return null;
  }

  const find = (name: string): Uint8Array | undefined => list.find(([found]) => found === name)?.[1];
  const palette = find('PLTE') ?? new Uint8Array();
  const transparency = find('tRNS') ?? new Uint8Array();
  const { width, height, bitDepth, colorType } = header;
  const channels = COLOR_TYPES.get(colorType)?.samples ?? 1;
  const bpp = Math.max(1, (channels * bitDepth) >> 3);
  const stride = Math.ceil((width * channels * bitDepth) / 8);
  let raw: Uint8Array;

  try {
    raw = inflateSync(concat(list.filter(([name]) => name === 'IDAT').map(([, data]) => data)), {
      maxOutputLength: height * (stride + 1),
    });
  } catch {
    return null;
  }

  if (raw.length < height * (stride + 1) || (colorType === 3 && palette.length === 0)) {
    return null;
  }

  const image = new Bitmap(width, height);
  const maximum = (1 << Math.min(bitDepth, 8)) - 1;
  const grey = (value: number): number => (colorType === 3 ? value : Math.round((value * 255) / maximum));
  // tRNS of a grey or true-colour picture: the 16-bit samples of the one
  // colour that is transparent, of which the low byte is the value at
  // depths up to 8.
  const key = Array.from({ length: colorType === 3 ? 0 : transparency.length >> 1 }, (_, i) =>
    grey(transparency[i * 2 + (bitDepth === 16 ? 0 : 1)] ?? 0),
  );
  let previous = new Uint8Array(stride);

  image.alphaBlending = false;

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const row = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));

    for (let i = 0; i < stride; i++) {
      row[i] = ((row[i] ?? 0) + predict(filter, row, previous, i, bpp)) & 0xff;
    }

    const values = samples(row, width * channels, bitDepth).map(grey);

    for (let x = 0; x < width; x++) {
      const at = x * channels;
      const first = values[at] ?? 0;
      let red = first;
      let green = first;
      let blue = first;
      let alpha = 255;

      if (colorType === 3) {
        red = palette[first * 3] ?? 0;
        green = palette[first * 3 + 1] ?? 0;
        blue = palette[first * 3 + 2] ?? 0;
        alpha = transparency[first] ?? 255;
      } else {
        if (channels >= 3) {
          green = values[at + 1] ?? 0;
          blue = values[at + 2] ?? 0;
        }

        if (channels === 2 || channels === 4) {
          alpha = values[at + channels - 1] ?? 255;
        }

        if (key.length > 0 && key[0] === red && (key.length === 1 || (key[1] === green && key[2] === blue))) {
          alpha = 0;
        }
      }

      image.set(x, y, rgba(red, green, blue, ALPHA_TRANSPARENT - (alpha >> 1)));
    }

    previous = row;
  }

  image.alphaBlending = true;

  return image;
}

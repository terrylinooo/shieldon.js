/**
 * The part of PHP's getimagesizefromstring() the logo check needs: the
 * raster format (PNG, JPEG or WebP) and the dimensions it reads from the
 * header, with the same leniency and the same failures on truncated data.
 *
 * @internal Not exported from the package root.
 */
import { LogoFormat } from '../enums/logo-format.js';

export interface ImageSize {
  readonly format: LogoFormat;
  readonly width: number;
  readonly height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, prefix: readonly number[], at = 0): boolean {
  return bytes.length >= at + prefix.length && prefix.every((byte, i) => bytes[at + i] === byte);
}

function ascii(text: string): number[] {
  return Array.from(Buffer.from(text, 'latin1'));
}

/** php_handle_png(): width and height of the IHDR chunk, bytes 16 to 24. */
function png(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 25) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return { format: LogoFormat.Png, width: view.getUint32(16), height: view.getUint32(20) };
}

/** php_read2(): a big-endian 16-bit number, 0 when the data ends. */
function read2(bytes: Uint8Array, at: number): number {
  return at + 2 <= bytes.length ? ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0) : 0;
}

/** The SOFn markers that carry the frame size (C4, C8 and CC are not frames). */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/**
 * php_handle_jpeg() without the extended info: walk the markers after the
 * SOI until the first start of frame; the end of the data, a start of
 * scan or an end of image before it means no size.
 */
function jpeg(bytes: Uint8Array): ImageSize | null {
  // The signature's third byte is the first 0xFF of the next marker.
  let at = 3;
  let ffRead = true;

  for (;;) {
    // php_next_marker(): skip stray bytes up to a 0xFF, then the fill
    // bytes; the next byte is the marker.
    if (!ffRead) {
      while (at < bytes.length && bytes[at] !== 0xff) {
        at++;
      }

      at++;
    }

    while (at < bytes.length && bytes[at] === 0xff) {
      at++;
    }

    const marker = bytes[at++];
    ffRead = false;

    if (marker === undefined) {
      return null;
    }

    if (isStartOfFrame(marker)) {
      return { format: LogoFormat.Jpeg, width: read2(bytes, at + 5), height: read2(bytes, at + 3) };
    }

    // SOS and EOI end the header; everything else is skipped by its length.
    const length = read2(bytes, at);

    if (marker === 0xda || marker === 0xd9 || length < 2) {
      return null;
    }

    at += length;
  }
}

/** php_handle_webp(): the VP8, VP8L or VP8X chunk header after "RIFF....WEBP". */
function webp(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 30 || !startsWith(bytes, ascii('VP8'), 12)) {
    return null;
  }

  const b = (i: number): number => bytes[12 + i] ?? 0;
  const format = LogoFormat.Webp;

  switch (String.fromCharCode(b(3))) {
    case ' ':
      return { format, width: b(14) + ((b(15) & 0x3f) << 8), height: b(16) + ((b(17) & 0x3f) << 8) };
    case 'L':
      return {
        format,
        width: b(9) + ((b(10) & 0x3f) << 8) + 1,
        height: (b(10) >> 6) + (b(11) << 2) + ((b(12) & 0xf) << 10) + 1,
      };
    case 'X':
      return {
        format,
        width: b(12) + (b(13) << 8) + (b(14) << 16) + 1,
        height: b(15) + (b(16) << 8) + (b(17) << 16) + 1,
      };
    default:
      return null;
  }
}

/** The PNG, JPEG or WebP header in `bytes`, or null for any other or broken data. */
export function imageSize(bytes: Uint8Array): ImageSize | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return jpeg(bytes);
  }

  if (startsWith(bytes, PNG_SIGNATURE)) {
    return png(bytes);
  }

  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) {
    return webp(bytes);
  }

  return null;
}

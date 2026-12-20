import { describe, expect, it } from 'vitest';
import { imageSize } from '../../src/branding/image-size.js';
import { LogoFiles } from '../fakes/logo-files.js';

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);

/** A RIFF/WEBP file whose chunk header (bytes 12 to 29) is `chunk`. */
function webp(fourcc: string, chunk: number[]): Uint8Array {
  return Uint8Array.from([
    ...Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'),
    ...Buffer.from(fourcc, 'latin1'),
    ...chunk,
    ...Array<number>(Math.max(0, 14 - chunk.length)).fill(0),
  ]);
}

describe('imageSize (PHP getimagesizefromstring)', () => {
  it('reads the size of the test images', () => {
    expect(imageSize(LogoFiles.png())).toEqual({ format: 'png', width: 2, height: 1 });
    expect(imageSize(LogoFiles.jpeg())).toEqual({ format: 'jpeg', width: 2, height: 1 });
    expect(imageSize(LogoFiles.webp())).toEqual({ format: 'webp', width: 2, height: 1 });
    expect(imageSize(LogoFiles.gif())).toBeNull();
    expect(imageSize(bytes())).toBeNull();
  });

  it('reads lossless and extended WebP headers, and refuses others', () => {
    // VP8L: 14 bits of width - 1, then 14 bits of height - 1.
    expect(imageSize(webp('VP8L', [0, 0, 0, 0, 0x2f, 0x01, 0x40, 0x00, 0x00]))).toMatchObject({
      width: 2,
      height: 2,
    });
    // VP8X: 24-bit width - 1 and height - 1 at bytes 24 and 27.
    expect(imageSize(webp('VP8X', [0, 0, 0, 0, 0, 0, 0, 0, 9, 0, 0, 4, 0, 0]))).toMatchObject({
      width: 10,
      height: 5,
    });
    expect(imageSize(webp('VP8Q', []))).toBeNull();
    expect(imageSize(webp('ABCD', []))).toBeNull();
    expect(imageSize(webp('VP8 ', []).slice(0, 29))).toBeNull();
  });

  it('walks JPEG markers as PHP does', () => {
    const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x03, 0x00, 0x04];

    // Fill bytes and stray bytes before a marker are skipped.
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xff, ...sof.slice(1)))).toMatchObject({ width: 4, height: 3 });
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xfe, 0x00, 0x02, 0x41, 0x42, ...sof))).toMatchObject({
      width: 4,
      height: 3,
    });
    // A start of scan, an end of image or a broken length ends the walk.
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, ...sof))).toBeNull();
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xd9))).toBeNull();
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xfe, 0x00, 0x01, ...sof))).toBeNull();
    // DHT (C4) is no frame; a frame cut short has no size.
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xc4, 0x00, 0x02, ...sof))).toMatchObject({ width: 4 });
    expect(imageSize(bytes(0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00))).toMatchObject({ width: 0, height: 0 });
    expect(imageSize(bytes(0xff, 0xd8, 0xff))).toBeNull();
  });
});

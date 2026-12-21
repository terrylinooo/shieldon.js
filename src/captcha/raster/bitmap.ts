/**
 * A true-colour picture in GD's pixel format, and the few GD drawing
 * calls the image and slider CAPTCHAs use (ext-gd replacement).
 *
 * A pixel is GD's packed int: alpha << 24 | red << 16 | green << 8 |
 * blue, alpha from 0 (opaque) to 127 (transparent), so the drivers pack
 * colours by hand as the PHP code does. With `alphaBlending` on (GD's
 * default for a true-colour image) a translucent pixel is blended with
 * the one under it, by gdAlphaBlend()'s formula; off, it replaces it.
 *
 * @internal Not exported from the package root.
 */

/** GD's alpha of a transparent pixel. */
export const ALPHA_TRANSPARENT = 127;

/** A colour from its channels: red, green, blue 0 to 255, alpha 0 (opaque) to 127. */
export function rgba(red: number, green: number, blue: number, alpha = 0): number {
  return ((alpha & 0x7f) << 24) | ((red & 0xff) << 16) | ((green & 0xff) << 8) | (blue & 0xff);
}

export function alphaOf(color: number): number {
  return (color >>> 24) & 0x7f;
}

export function redOf(color: number): number {
  return (color >> 16) & 0xff;
}

export function greenOf(color: number): number {
  return (color >> 8) & 0xff;
}

export function blueOf(color: number): number {
  return color & 0xff;
}

/** gdAlphaBlend(): `src` drawn over `dst`. */
export function blend(dst: number, src: number): number {
  const srcAlpha = alphaOf(src);
  const dstAlpha = alphaOf(dst);

  if (srcAlpha === 0) {
    return src;
  }

  if (srcAlpha === ALPHA_TRANSPARENT) {
    return dst;
  }

  if (dstAlpha === ALPHA_TRANSPARENT) {
    return src;
  }

  const srcWeight = ALPHA_TRANSPARENT - srcAlpha;
  const dstWeight = Math.trunc(((ALPHA_TRANSPARENT - dstAlpha) * srcAlpha) / ALPHA_TRANSPARENT);
  const total = srcWeight + dstWeight;
  const mix = (s: number, d: number): number => Math.trunc((s * srcWeight + d * dstWeight) / total);

  return rgba(
    mix(redOf(src), redOf(dst)),
    mix(greenOf(src), greenOf(dst)),
    mix(blueOf(src), blueOf(dst)),
    Math.trunc((srcAlpha * dstAlpha) / ALPHA_TRANSPARENT),
  );
}

export class Bitmap {
  readonly pixels: Int32Array;

  /** Whether a translucent colour is blended with the pixel under it (GD's imagealphablending()). */
  alphaBlending = true;

  /**
   * An opaque black picture, as imagecreatetruecolor() makes.
   *
   * @throws {RangeError} when a side is not a positive whole number.
   */
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
      throw new RangeError(`A picture must be at least 1x1 pixels, ${String(width)}x${String(height)} given.`);
    }

    this.pixels = new Int32Array(width * height);
  }

  /** imagecolorat(): the pixel at (x, y), 0 outside the picture. */
  get(x: number, y: number): number {
    return this.contains(x, y) ? (this.pixels[y * this.width + x] ?? 0) : 0;
  }

  /** imagesetpixel(): nothing happens outside the picture. */
  set(x: number, y: number, color: number): void {
    if (!this.contains(x, y)) {
      return;
    }

    const at = y * this.width + x;

    this.pixels[at] = this.alphaBlending ? blend(this.pixels[at] ?? 0, color) : color;
  }

  /** imagefilledrectangle(): the corners are included, in either order. */
  fillRect(x1: number, y1: number, x2: number, y2: number, color: number): void {
    const [left, right] = x1 <= x2 ? [x1, x2] : [x2, x1];
    const [top, bottom] = y1 <= y2 ? [y1, y2] : [y2, y1];

    for (let y = Math.max(0, top); y <= Math.min(this.height - 1, bottom); y++) {
      this.span(left, right, y, color);
    }
  }

  /** imagefilledellipse(): centred on (cx, cy), `width` by `height` across; every pixel drawn once. */
  fillEllipse(cx: number, cy: number, width: number, height: number, color: number): void {
    const a = width >> 1;
    const b = height >> 1;

    for (let dy = -b; dy <= b; dy++) {
      const reach = b === 0 ? a : Math.floor(a * Math.sqrt(Math.max(0, 1 - (dy * dy) / (b * b))));

      this.span(cx - reach, cx + reach, cy + dy, color);
    }
  }

  /**
   * imagefilledpolygon(), as gdImageFilledPolygon() scans it: on each row,
   * the crossings of the edges that span it, filled in pairs.
   *
   * @param points x and y of each corner, one after the other.
   */
  fillPolygon(points: readonly number[], color: number): void {
    const corners: [number, number][] = [];

    for (let i = 0; i + 1 < points.length; i += 2) {
      corners.push([points[i] ?? 0, points[i + 1] ?? 0]);
    }

    const ys = corners.map(([, y]) => y);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);

    for (let y = top; y <= bottom; y++) {
      const crossings: number[] = [];

      corners.forEach(([ax, ay], i) => {
        const [bx, by] = corners[(i + corners.length - 1) % corners.length] ?? [ax, ay];
        const [x1, y1, x2, y2] = ay < by ? [ax, ay, bx, by] : [bx, by, ax, ay];

        if ((y >= y1 && y < y2) || (y === bottom && y > y1 && y <= y2)) {
          crossings.push(Math.trunc(((y - y1) * (x2 - x1)) / (y2 - y1) + x1));
        }
      });

      crossings.sort((p, q) => p - q);

      for (let i = 0; i + 1 < crossings.length; i += 2) {
        this.span(crossings[i] ?? 0, crossings[i + 1] ?? 0, y, color);
      }
    }
  }

  /**
   * imageline() with imagesetthickness(): a line `thickness` pixels wide
   * across its run, as GD widens it (a span across the main direction).
   */
  line(x1: number, y1: number, x2: number, y2: number, color: number, thickness = 1): void {
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const flat = dy <= dx;
    const angle = Math.atan2(dy, dx);
    const factor = flat ? Math.cos(angle) : Math.sin(angle);
    const width = Math.max(1, Math.trunc(thickness / factor));
    const steps = Math.max(dx, dy);

    for (let step = 0; step <= steps; step++) {
      const t = steps === 0 ? 0 : step / steps;
      const x = Math.round(x1 + (x2 - x1) * t);
      const y = Math.round(y1 + (y2 - y1) * t);
      const from = -(width >> 1);

      for (let w = from; w < from + width; w++) {
        if (flat) {
          this.set(x, y + w, color);
        } else {
          this.set(x + w, y, color);
        }
      }
    }
  }

  /**
   * imagecopyresampled(): the `sw` x `sh` area of `source` at (sx, sy)
   * scaled into the `dw` x `dh` area at (dx, dy) of this picture, each
   * pixel the average of the source area it covers (weighted by how
   * much of each source pixel it covers, and colours by opacity).
   */
  copyResampled(
    source: Bitmap,
    dx: number,
    dy: number,
    sx: number,
    sy: number,
    dw: number,
    dh: number,
    sw: number,
    sh: number,
  ): void {
    for (let y = 0; y < dh; y++) {
      const fromY = sy + (y * sh) / dh;
      const toY = sy + ((y + 1) * sh) / dh;

      for (let x = 0; x < dw; x++) {
        const fromX = sx + (x * sw) / dw;
        const toX = sx + ((x + 1) * sw) / dw;
        let red = 0;
        let green = 0;
        let blue = 0;
        let alpha = 0;
        let opacity = 0;
        let area = 0;

        for (let row = Math.floor(fromY); row < toY; row++) {
          const rowPart = Math.min(toY, row + 1) - Math.max(fromY, row);

          for (let column = Math.floor(fromX); column < toX; column++) {
            const part = rowPart * (Math.min(toX, column + 1) - Math.max(fromX, column));
            const pixel = source.get(column, row);
            const weight = (ALPHA_TRANSPARENT - alphaOf(pixel)) * part;

            red += redOf(pixel) * weight;
            green += greenOf(pixel) * weight;
            blue += blueOf(pixel) * weight;
            alpha += alphaOf(pixel) * part;
            opacity += weight;
            area += part;
          }
        }

        const channel = (sum: number): number => (opacity > 0 ? Math.min(255, Math.round(sum / opacity)) : 0);

        this.set(
          dx + x,
          dy + y,
          rgba(channel(red), channel(green), channel(blue), Math.min(127, Math.round(alpha / area))),
        );
      }
    }
  }

  /** A copy scaled to `width` x `height` (imagescale()). */
  scaled(width: number, height: number): Bitmap {
    const copy = new Bitmap(width, height);

    copy.alphaBlending = false;
    copy.copyResampled(this, 0, 0, 0, 0, width, height, this.width, this.height);
    copy.alphaBlending = true;

    return copy;
  }

  /**
   * A picture from RGBA bytes (four a pixel, row by row from the top
   * left, alpha 255 opaque), with GD's 7-bit alpha, as decodePng() makes.
   *
   * @throws {RangeError} when a side is not a positive whole number or
   *   `data` is not four bytes a pixel.
   */
  static fromRgba(width: number, height: number, data: Uint8Array): Bitmap {
    const image = new Bitmap(width, height);

    if (data.length !== width * height * 4) {
      throw new RangeError(
        `A ${String(width)}x${String(height)} picture takes ${String(width * height * 4)} bytes of RGBA, ${String(data.length)} given.`,
      );
    }

    for (let at = 0; at < image.pixels.length; at++) {
      const i = at * 4;

      image.pixels[at] = rgba(
        data[i] ?? 0,
        data[i + 1] ?? 0,
        data[i + 2] ?? 0,
        ALPHA_TRANSPARENT - ((data[i + 3] ?? 0) >> 1),
      );
    }

    return image;
  }

  /** The picture as RGBA bytes, four a pixel, alpha 255 opaque (GD's 7-bit alpha widened as encodePng() does). */
  toRgba(): Uint8Array {
    const data = new Uint8Array(this.pixels.length * 4);

    this.pixels.forEach((color, at) => {
      const alpha = alphaOf(color);

      data.set([redOf(color), greenOf(color), blueOf(color), 255 - ((alpha << 1) + (alpha >> 6))], at * 4);
    });

    return data;
  }

  private contains(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  /** A row of pixels from `left` to `right`, both included, clipped to the picture. */
  private span(left: number, right: number, y: number, color: number): void {
    if (y < 0 || y >= this.height) {
      return;
    }

    for (let x = Math.max(0, left); x <= Math.min(this.width - 1, right); x++) {
      this.set(x, y, color);
    }
  }
}

import { LogoFormat, logoFormatMimeType } from '../enums/logo-format.js';
import { LogoProblem } from '../enums/logo-problem.js';
import { assertInt } from '../support/php.js';
import { sha256Hex, utf8 } from '../support/crypto.js';
import { imageSize } from './image-size.js';
import { InvalidLogoError } from './invalid-logo.js';

/** PHP PCRE `\s` without the `u` flag: ASCII whitespace only. */
const S = '[ \\t\\n\\x0B\\f\\r]';

/**
 * Anything in an SVG that can run script, load a document or expand
 * entities. Matched case-insensitively (ASCII only) against the whole file.
 */
const UNSAFE_SVG: readonly RegExp[] = [
  new RegExp(`<${S}*script\\b`, 'i'),
  new RegExp(`<${S}*(?:foreignObject|iframe|embed|object|handler|listener)\\b`, 'i'),
  new RegExp(`[ \\t\\n\\x0B\\f\\r/"']on[a-z]+${S}*=`, 'i'),
  new RegExp(`(?:java|vb)script${S}*:`, 'i'),
  /<!(?!--|\[CDATA\[)/i,
  new RegExp(`<\\?(?!xml${S})`, 'i'),
];

const isSpace = (code: number): boolean => code === 0x20 || (code >= 0x09 && code <= 0x0d);

/**
 * Whether the root element of `text` is an <svg>, after optional
 * whitespace, an XML declaration, comments and document types: PHP's
 *
 *     /\A\s*(?:<\?xml\s[^>]*\?>\s*)?(?:(?:<!--.*?-->|<!DOCTYPE[^>\[]*(?:\[.*?\])?\s*>)\s*)*<svg[\s>]/s
 *
 * decided in linear time. The pattern itself backtracks exponentially in
 * V8 (a few hundred bytes of `<!---->` would block the event loop for
 * minutes), so it is run here as a left-to-right sweep over the positions
 * the pattern can reach, accepting exactly the same strings: a comment may
 * end at any later `-->` and an internal subset at any later `]`, as the
 * lazy `.*?` lets them when the first end does not lead to a match.
 */
function hasSvgRoot(text: string): boolean {
  const n = text.length;
  const code = (i: number): number => text.charCodeAt(i);
  const skipSpace = (i: number): number => {
    while (i < n && isSpace(code(i))) {
      i++;
    }

    return i;
  };

  let start = skipSpace(0);

  // `<\?xml\s[^>]*\?>`: the declaration ends at its first `>`.
  if (text.startsWith('<?xml', start) && isSpace(code(start + 5))) {
    const close = text.indexOf('>', start + 6);

    if (close !== -1 && text.charAt(close - 1) === '?' && close - 1 >= start + 6) {
      start = skipSpace(close + 1);
    }
  }

  // Positions where an item (or the root) may start, after whitespace.
  const reachable = new Uint8Array(n + 1);
  reachable[start] = 1;
  // From here on, any `-->` ends a comment / any `]` ends a subset.
  let commentFrom = Infinity;
  let subsetFrom = Infinity;

  for (let i = start; i < n; i++) {
    if (i >= commentFrom && text.startsWith('-->', i)) {
      reachable[skipSpace(i + 3)] = 1;
    }

    if (i >= subsetFrom && code(i) === 0x5d) {
      const close = skipSpace(i + 1);

      if (text.charAt(close) === '>') {
        reachable[skipSpace(close + 1)] = 1;
      }
    }

    if (reachable[i] !== 1) {
      continue;
    }

    if (text.startsWith('<svg', i) && (text.charAt(i + 4) === '>' || isSpace(code(i + 4)))) {
      return true;
    }

    if (text.startsWith('<!--', i)) {
      commentFrom = Math.min(commentFrom, i + 4);
    } else if (text.startsWith('<!DOCTYPE', i)) {
      // `[^>\[]*` runs to the first `>` or `[`.
      let j = i + 9;

      while (j < n && code(j) !== 0x3e && code(j) !== 0x5b) {
        j++;
      }

      if (code(j) === 0x3e) {
        reachable[skipSpace(j + 1)] = 1;
      } else if (j < n) {
        subsetFrom = Math.min(subsetFrom, j + 1);
      }
    }
  }

  return false;
}

/**
 * A custom logo for an admin panel: the bytes of a PNG, JPEG, WebP or SVG
 * image, checked by their content. The file's name and the type a browser
 * declared for it are never trusted, so a script renamed logo.png is
 * refused and a PNG named logo.svg is kept as a PNG.
 *
 * An SVG can carry script. A panel must therefore show a logo only through
 * <img>, where SVG never runs script, and serve it with its own
 * Content-Type, nosniff and a sandboxing Content-Security-Policy, so that
 * opening its address directly runs nothing either. Refusing SVGs with
 * scripts, event handlers, declarations or embedded documents here is a
 * further layer, not the guarantee.
 */
export class Logo {
  /** 256 KB. */
  static readonly MAX_BYTES = 262_144;

  private readonly data: Uint8Array;

  private constructor(
    readonly format: LogoFormat,
    data: Uint8Array,
  ) {
    this.data = data.slice();
    Object.freeze(this);
  }

  /**
   * Check the bytes of a logo (a string is taken as its UTF-8 bytes).
   *
   * @throws {InvalidLogoError} when the bytes are larger than `maxBytes`, are not an image in one of the formats, or are an SVG that could run script.
   */
  static fromBytes(bytes: Uint8Array | string, maxBytes: number = Logo.MAX_BYTES): Logo {
    assertInt(maxBytes, 'maxBytes');
    const data = typeof bytes === 'string' ? utf8(bytes) : bytes;

    if (data.length > maxBytes) {
      throw new InvalidLogoError(
        LogoProblem.TooLarge,
        `The logo must be at most ${String(maxBytes)} bytes, ${String(data.length)} given.`,
      );
    }

    const text = Logo.svgText(data);
    const format = Logo.raster(data) ?? (text !== null ? LogoFormat.Svg : null);

    if (format === null) {
      throw new InvalidLogoError(LogoProblem.Unsupported, 'The logo must be a PNG, JPEG, WebP or SVG image.');
    }

    if (format === LogoFormat.Svg && UNSAFE_SVG.some((pattern) => pattern.test(text ?? ''))) {
      throw new InvalidLogoError(
        LogoProblem.UnsafeSvg,
        'The SVG logo must not contain scripts, event handlers, declarations or embedded documents.',
      );
    }

    return new Logo(format, data);
  }

  /** The bytes of the logo (a copy). */
  get bytes(): Uint8Array {
    return this.data.slice();
  }

  mimeType(): string {
    return logoFormatMimeType(this.format);
  }

  /**
   * A short fingerprint of the bytes, which changes whenever the logo
   * does; a URL that carries it can be cached for good.
   */
  version(): string {
    return sha256Hex(this.data).slice(0, 16);
  }

  /** The raster format the image header shows, if any, with a size of at least 1 x 1. */
  private static raster(bytes: Uint8Array): LogoFormat | null {
    const info = imageSize(bytes);

    return info === null || info.width < 1 || info.height < 1 ? null : info.format;
  }

  /**
   * The text of the file (byte-order mark included) when it is UTF-8 whose
   * root element is an <svg> in the SVG namespace, after an optional XML
   * declaration, comments and document type; null otherwise. A document
   * type (SVG 1.1 exports carry one) still makes it an SVG, so that it is
   * refused as unsafe, for the right reason, rather than as not an SVG at
   * all.
   */
  private static svgText(bytes: Uint8Array): string | null {
    let text: string;

    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      return null;
    }

    const body = text.startsWith('\u{FEFF}') ? text.slice(1) : text;

    return hasSvgRoot(body) && body.includes('http://www.w3.org/2000/svg') ? text : null;
  }
}

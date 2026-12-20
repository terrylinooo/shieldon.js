import { describe, expect, it } from 'vitest';
import { InvalidLogoError } from '../../src/branding/invalid-logo.js';
import { Logo } from '../../src/branding/logo.js';
import { LogoFormat } from '../../src/enums/logo-format.js';
import { LogoProblem } from '../../src/enums/logo-problem.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { LogoFiles } from '../fakes/logo-files.js';

function logoProblem(bytes: Uint8Array | string, max: number = Logo.MAX_BYTES): LogoProblem | null {
  try {
    Logo.fromBytes(bytes, max);
  } catch (error) {
    if (error instanceof InvalidLogoError) {
      return error.problem;
    }

    throw error;
  }

  return null;
}

/** Bytes written as in a PHP string literal: each character one byte. */
function binary(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'latin1'));
}

const asBytes = (data: Uint8Array | string): Uint8Array =>
  typeof data === 'string' ? new Uint8Array(Buffer.from(data, 'utf8')) : data;

describe('Logo', () => {
  it.each([
    ['png', () => LogoFiles.png(), LogoFormat.Png, 'image/png'],
    ['jpeg', () => LogoFiles.jpeg(), LogoFormat.Jpeg, 'image/jpeg'],
    ['webp', () => LogoFiles.webp(), LogoFormat.Webp, 'image/webp'],
    ['svg', () => LogoFiles.SVG, LogoFormat.Svg, 'image/svg+xml'],
    [
      'svg with a declaration, comments, a BOM and CSS',
      () =>
        '\u{FEFF}<?xml version="1.0" encoding="UTF-8"?>\n<!-- Made by hand -->\n<svg width="40" height="10" xmlns="http://www.w3.org/2000/svg"><style><![CDATA[rect{fill:#123}]]></style><rect width="40" height="10"/></svg>',
      LogoFormat.Svg,
      'image/svg+xml',
    ],
  ])('accepts PNG, JPEG, WebP and SVG images by their content (%s)', (_, bytes, format, mime) => {
    const data = bytes();
    const logo = Logo.fromBytes(data);

    expect(logo.format).toBe(format);
    expect(logo.mimeType()).toBe(mime);
    expect(logo.bytes).toEqual(asBytes(data));
  });

  it.each([
    ['empty', () => ''],
    ['gif', () => LogoFiles.gif()],
    ['html', () => '<html><body><script>alert(1)</script></body></html>'],
    ['php', () => '<?php echo "hi";'],
    ['a png signature and nothing else', () => binary('\x89PNG\r\n\x1a\n')],
    ['a jpeg truncated after its header', () => LogoFiles.jpeg().slice(0, 20)],
    ['svg without its namespace', () => '<svg viewBox="0 0 1 1"></svg>'],
    ['svg inside another element', () => '<html><svg xmlns="http://www.w3.org/2000/svg"></svg></html>'],
    ['svg that is not UTF-8', () => binary('<svg xmlns="http://www.w3.org/2000/svg"><text>\xff</text></svg>')],
    ['text that mentions svg', () => 'hello <svg xmlns="http://www.w3.org/2000/svg"/>'],
  ])('refuses other files whatever they claim to be (%s)', (_, bytes) => {
    expect(logoProblem(bytes())).toBe(LogoProblem.Unsupported);
  });

  it.each([
    ['script', '<script>alert(1)</script>'],
    ['script with odd case and space', '< SCRIPT href="x.js"/>'],
    ['event handler', '<rect width="10" height="10" onload="alert(1)"/>'],
    ['event handler after a slash', '<rect/onclick=alert(1)>'],
    ['javascript link', '<a href="JavaScript:alert(1)"><rect width="1" height="1"/></a>'],
    ['vbscript link', '<a href="vbscript :x"/>'],
    ['foreignObject', '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>'],
    ['iframe', '<iframe src="https://example.com"/>'],
    ['embed', '<embed src="x"/>'],
    ['object', '<object data="x"/>'],
    ['handler', '<handler type="application/ecmascript">x</handler>'],
    ['processing instruction', '<?xml-stylesheet href="x.css"?>'],
  ])('refuses an SVG that could run script, load a document or expand entities (%s)', (_, inner) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`;

    expect(logoProblem(svg)).toBe(LogoProblem.UnsafeSvg);
  });

  it.each([
    [
      'internal subset with an entity',
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa">]><svg xmlns="http://www.w3.org/2000/svg">&a;</svg>',
    ],
    [
      'SVG 1.1 export',
      '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator 16.0.0, SVG Export Plug-In -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
    ],
    ['entity inside the root', '<svg xmlns="http://www.w3.org/2000/svg"><!ENTITY a "x"></svg>'],
  ])('refuses an SVG with a document type as unsafe, since it can declare entities (%s)', (_, svg) => {
    expect(logoProblem(svg)).toBe(LogoProblem.UnsafeSvg);
  });

  it('matches only ASCII whitespace and ASCII case, as PHP PCRE without /u does', () => {
    // A no-break space is not \s in PHP, so this is no <svg> root ...
    expect(logoProblem(' <svg xmlns="http://www.w3.org/2000/svg"/>')).toBe(LogoProblem.Unsupported);
    // ... nor a "< script" tag; and a Kelvin sign is no "k".
    expect(logoProblem(`<svg xmlns="http://www.w3.org/2000/svg"><text>&lt;\u00A0script</text></svg>`)).toBeNull();
    expect(logoProblem('<svg xmlns="http://www.w3.org/2000/svg"><text>LinKed</text></svg>')).toBeNull();
  });

  it('finds the <svg> root in linear time, where the PHP pattern backtracks exponentially in V8 (ReDoS)', () => {
    const ns = ' http://www.w3.org/2000/svg';
    const fill = (unit: string, tail: string, head = ''): string =>
      head + unit.repeat(Math.floor((Logo.MAX_BYTES - head.length - tail.length) / unit.length)) + tail;
    const cases = [
      '<!---->'.repeat(32) + 'x' + ns,
      '<!DOCTYPE a[]>'.repeat(32) + 'x' + ns,
      fill('<!---->', 'x' + ns),
      fill('<!DOCTYPE a[]>', 'x' + ns),
      fill('<!-- -->', 'x' + ns),
      fill('<!--', 'x' + ns),
      fill('-->', 'x' + ns),
      fill(']', ns),
      fill(']>', ns, '<!DOCTYPE a['),
      fill(' ', ns, '<!--'),
    ];

    for (const text of cases) {
      const started = performance.now();

      expect(logoProblem(text)).toBe(LogoProblem.Unsupported);
      expect(performance.now() - started).toBeLessThan(250);
    }

    // Long prologs that do lead to a root are still found.
    expect(logoProblem(fill('<!---->', '<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(logoProblem(fill('<!DOCTYPE a[]>', '<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(
      LogoProblem.UnsafeSvg,
    );
  });

  it('accepts exactly the strings the PHP root pattern accepts', () => {
    // PHP's pattern, safe to run on these short strings.
    const S = '[ \\t\\n\\x0B\\f\\r]';
    const php = new RegExp(
      `^${S}*(?:<\\?xml${S}[^>]*\\?>${S}*)?(?:(?:<!--.*?-->|<!DOCTYPE[^>\\[]*(?:\\[.*?\\])?${S}*>)${S}*)*<svg[ \\t\\n\\x0B\\f\\r>]`,
      's',
    );
    const tokens = [
      '<!--',
      '-->',
      '-',
      '>',
      '<!DOCTYPE',
      ' a',
      '[',
      ']',
      ' ',
      '\n',
      '<?xml',
      '?>',
      '?',
      '<svg',
      'x',
      '<',
    ];
    const tail = ' xmlns="http://www.w3.org/2000/svg"/>';
    // A fixed-seed generator, so a failure can be replayed.
    let seed = 0x5eed;
    const next = (bound: number): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

      return seed % bound;
    };
    const fixed = [
      '<!-- a --> x --><svg',
      '<!-- a --><!-- b -- --> --><svg',
      '<!DOCTYPE a [ ] x ]  ><svg',
      '<!DOCTYPE a [ ] x ]><!-- -->\n<svg',
      '<?xml ?><svg',
      '<?xml?><svg',
      '<?xml a?> <svg',
      '<?xml a ?>?><svg',
      '<!---->< svg',
      '<!-->--><svg',
      '<!DOCTYPE a><svg',
      '<!DOCTYPE a [<svg',
    ];

    for (let round = 0; round < 20_000; round++) {
      const prolog =
        round < fixed.length
          ? (fixed[round] ?? '')
          : Array.from({ length: 1 + next(12) }, () => tokens[next(tokens.length)] ?? '').join('');
      const text = prolog + tail;
      const root = php.test(text);

      expect(logoProblem(text) !== LogoProblem.Unsupported, JSON.stringify(text)).toBe(root);
    }
  });

  it('refuses a file over the limit before looking at it', () => {
    const png = LogoFiles.png();

    expect(logoProblem(png, png.length - 1)).toBe(LogoProblem.TooLarge);
    expect(logoProblem(png, png.length)).toBeNull();
    expect(logoProblem('a'.repeat(Logo.MAX_BYTES + 1))).toBe(LogoProblem.TooLarge);
    expect(() => Logo.fromBytes(png, 10)).toThrow(
      new InvalidLogoError(LogoProblem.TooLarge, `The logo must be at most 10 bytes, ${String(png.length)} given.`),
    );
    expect(() => Logo.fromBytes(png, 10)).toThrow(InvalidArgumentError);
  });

  it('has a version that changes with the bytes', () => {
    const one = Logo.fromBytes(LogoFiles.SVG);
    const two = Logo.fromBytes(LogoFiles.SVG.replace('#08796d', '#175eaa'));

    expect(one.version()).toMatch(/^[0-9a-f]{16}$/);
    expect(one.version()).toBe(Logo.fromBytes(LogoFiles.SVG).version());
    expect(two.version()).not.toBe(one.version());
  });

  it('keeps its own copy of the bytes', () => {
    const png = LogoFiles.png();
    const logo = Logo.fromBytes(png);
    png.fill(0);
    logo.bytes.fill(0);

    expect(logo.bytes).toEqual(LogoFiles.png());
    expect(Object.isFrozen(logo)).toBe(true);
  });
});

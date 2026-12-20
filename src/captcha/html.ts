/**
 * Escaping for the HTML fragments the CAPTCHA drivers render, and the
 * inlined driver scripts.
 *
 * @internal Not exported from the package root.
 */
import { LogicError } from '../errors.js';
import type { FormOptions } from './form-options.js';
import { CHALLENGE_FORM_SCRIPT } from './scripts/challenge-form.js';
import { INLINE_SCRIPT } from './scripts/inline.js';

/** A lone UTF-16 surrogate: text a JavaScript string can hold but UTF-8 cannot. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** What json_encode() writes for a code unit with JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT. */
const JSON_ESCAPES: Readonly<Record<string, string>> = {
  '"': '\\u0022',
  '\\': '\\\\',
  '/': '\\/',
  '\b': '\\b',
  '\f': '\\f',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
  '<': '\\u003C',
  '>': '\\u003E',
  '&': '\\u0026',
  "'": '\\u0027',
};

/** The leading comment of a script and the white space around it. */
const LEADING_COMMENT = /^[ \t\n\v\f\r]*\/\*[\s\S]*?\*\/[ \t\n\v\f\r]*/;

/** The two places inline.js takes the shared script and the driver's. */
const MARKERS = /\/\* shieldon:lib \*\/|\/\* shieldon:driver \*\//g;

export class Html {
  /** The scripts prepared so far, by source. */
  private static readonly prepared = new Map<string, string>();

  /** htmlspecialchars() with ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5: a lone surrogate becomes U+FFFD. */
  static escape(value: string): string {
    return value.replace(LONE_SURROGATE, '�').replace(/[&<>"']/g, (character) => ENTITIES[character] ?? '');
  }

  /** A nonce attribute with a leading space, or nothing. */
  static nonce(nonce: string | null): string {
    return nonce === null || nonce === '' ? '' : ` nonce="${Html.escape(nonce)}"`;
  }

  /**
   * A JavaScript literal that is safe inside a <script> element, as PHP's
   * json_encode() with JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS |
   * JSON_HEX_QUOT writes it: "/" escaped, every other character outside
   * ASCII as \uXXXX.
   */
  static js(value: string): string {
    let literal = '"';

    for (const unit of value.split('')) {
      const code = unit.charCodeAt(0);

      literal += JSON_ESCAPES[unit] ?? (code < 0x20 || code > 0x7f ? `\\u${code.toString(16).padStart(4, '0')}` : unit);
    }

    return `${literal}"`;
  }

  /**
   * A driver's browser script, inlined in a <script> with the page's
   * nonce: no file for the browser to fetch, nothing for a CSP to allow
   * beyond the nonce, and no global names.
   *
   * `driver` sets module.exports.start(element, lib). scripts/inline.js
   * puts it and the shared scripts/challenge-form.js (lib) in module
   * scopes of their own and calls start() with the element just before
   * the <script>, once the page is parsed; render the driver's container
   * right before this. Each script is prepared once per process, without
   * its leading comment.
   *
   * @throws {LogicError} when a script could end the <script> element early.
   */
  static script(driver: string, nonce: string | null): string {
    const parts: Readonly<Record<string, string>> = {
      '/* shieldon:lib */': Html.prepare(CHALLENGE_FORM_SCRIPT),
      '/* shieldon:driver */': Html.prepare(driver),
    };
    const source = Html.prepare(INLINE_SCRIPT).replace(MARKERS, (marker) => parts[marker] ?? '');

    return `<script${Html.nonce(nonce)}>${source}</script>`;
  }

  static noscript(options: FormOptions): string {
    return `<noscript><p>${Html.escape(
      options.text('noscript', 'This check needs JavaScript. Please turn it on and reload the page.'),
    )}</p></noscript>`;
  }

  private static prepare(source: string): string {
    const known = Html.prepared.get(source);

    if (known !== undefined) {
      return known;
    }

    // The leading comment explains the file to its readers, not to the
    // browser: about 1.5 KB less on every challenge page.
    const prepared = source.replace(LEADING_COMMENT, '');

    // Inside <script>, the HTML parser ends the element at "</script"
    // and treats "<!--" specially; neither belongs in a driver script.
    if (/<\/script/i.test(prepared) || prepared.includes('<!--')) {
      throw new LogicError('A CAPTCHA script must not contain "</script" or "<!--".');
    }

    Html.prepared.set(source, prepared);

    return prepared;
  }
}

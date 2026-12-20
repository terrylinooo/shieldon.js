import { describe, expect, it } from 'vitest';
import { FormOptions } from '../../src/captcha/form-options.js';
import { Html } from '../../src/captcha/html.js';
import { CHALLENGE_FORM_SCRIPT } from '../../src/captcha/scripts/challenge-form.js';
import { LogicError } from '../../src/errors.js';

describe('Html', () => {
  it('inlines a driver script after the shared one, each in a scope of its own, and starts it once the page is parsed', () => {
    const driver = 'module.exports = { start: function (element, lib) {} };';
    const html = Html.script(driver, 'n"0');
    // Without its leading comment.
    const lib = CHALLENGE_FORM_SCRIPT.slice(CHALLENGE_FORM_SCRIPT.indexOf("'use strict';"));

    expect(html.startsWith('<script nonce="n&quot;0">(function (shieldonElement) {')).toBe(true);
    expect(html.endsWith('})(document.currentScript.previousElementSibling);\n</script>')).toBe(true);
    expect(html).toContain(`var shieldonLib = (function (module) {\n    ${lib}\n    return module.exports;`);
    expect(html).toContain(
      'var shieldonDriver = (function (module) {\n    module.exports = { start: function (element, lib) {} };\n    return module.exports;',
    );
    expect(html).toContain(
      "document.addEventListener('DOMContentLoaded', function () { shieldonDriver.start(shieldonElement, shieldonLib); });",
    );
    expect(html).not.toContain('shieldon:lib');
    expect(html).not.toContain('shieldon:driver');
    expect(Html.script(driver, null).startsWith('<script>(function')).toBe(true);
    expect(Html.script(driver, '').startsWith('<script>(function')).toBe(true);
  });

  it('leaves out the leading comment of each script, and only that one', () => {
    const html = Html.script(
      "\n/*\n * What this file does.\n */\n'use strict';\n/* a later comment */\nmodule.exports = {};\n",
      null,
    );

    expect(html).toContain(
      "var shieldonDriver = (function (module) {\n    'use strict';\n/* a later comment */\nmodule.exports = {};\n",
    );
    expect(html).not.toContain('What this file does.');
    expect(html).not.toContain('The <script> Html::script() renders');
    expect(html).not.toContain('Shieldon CAPTCHA scripts: the shared part.');
  });

  it('checks only what goes into the page', () => {
    // The leading comment is left out, so what it says cannot end the element.
    expect(Html.script('/* An example: </script> */\nmodule.exports = {};', null)).not.toContain('An example');
  });

  it('leaves marker comments inside a driver script alone', () => {
    expect(Html.script('var marker = "/* shieldon:lib */";', null)).toContain('var marker = "/* shieldon:lib */";');
  });

  it('prepares each script once per process', () => {
    const driver = 'module.exports = { start: function () {} };';

    expect(Html.script(driver, null)).toBe(Html.script(driver, null));
  });

  it.each([
    ['closing tag', 'var html = "</SCRIPT>";'],
    ['comment opener', 'var html = "<!--";'],
    ['after the leading comment', "/* fine */\nvar html = '</script>';"],
  ])('refuses a script that could end the element early (%s)', (_name, source) => {
    expect(() => Html.script(source, null)).toThrow(LogicError);
    expect(() => Html.script(source, null)).toThrow('must not contain "</script" or "<!--".');
  });

  it('escapes HTML as htmlspecialchars() does, a lone surrogate as U+FFFD', () => {
    expect(Html.escape(`<a href="x">'&'</a>\uD800`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;�');
  });

  it('writes JavaScript literals as json_encode() with the JSON_HEX_* flags', () => {
    expect(Html.js(`</script>&'"\\\n\r\t\b\f\u0001\u007f é😀`)).toBe(
      '"\\u003C\\/script\\u003E\\u0026\\u0027\\u0022\\\\\\n\\r\\t\\b\\f\\u0001\u007f \\u00e9\\ud83d\\ude00"',
    );
  });

  it('says JavaScript is needed, in the visitor language', () => {
    expect(Html.noscript(new FormOptions())).toBe(
      '<noscript><p>This check needs JavaScript. Please turn it on and reload the page.</p></noscript>',
    );
    expect(Html.noscript(new FormOptions({ text: { noscript: '<b>JS</b>' } }))).toBe(
      '<noscript><p>&lt;b&gt;JS&lt;/b&gt;</p></noscript>',
    );
  });
});

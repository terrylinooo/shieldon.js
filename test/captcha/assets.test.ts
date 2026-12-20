import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHALLENGE_FORM_SCRIPT } from '../../src/captcha/scripts/challenge-form.js';
import { INLINE_SCRIPT } from '../../src/captcha/scripts/inline.js';
import { PROOF_OF_WORK_SCRIPT } from '../../src/captcha/scripts/proof-of-work.js';
import { SLIDER_SCRIPT } from '../../src/captcha/scripts/slider.js';
import { SLIDER_STYLES } from '../../src/captcha/styles/slider.js';

const root = new URL('../../', import.meta.url);

/** The PHP repository, when it is checked out (next to this one by default). */
const phpRoot = new URL(`${process.env['SHIELDON_PHP_DIR'] ?? '../shieldon'}/`, root);

const ASSETS: readonly [string, string][] = [
  ['scripts/challenge-form.js', CHALLENGE_FORM_SCRIPT],
  ['scripts/inline.js', INLINE_SCRIPT],
  ['scripts/proof-of-work.js', PROOF_OF_WORK_SCRIPT],
  ['scripts/slider.js', SLIDER_SCRIPT],
  ['styles/slider.css', SLIDER_STYLES],
];

describe('CAPTCHA browser assets', () => {
  it.each(ASSETS)('ships %s verbatim, as a file and as the string the drivers inline', (path, constant) => {
    expect(readFileSync(new URL(`assets/captcha/${path}`, root), 'utf8')).toBe(constant);
  });

  it.skipIf(!existsSync(new URL('src/Core/Firewall.php', phpRoot)))('ships the PHP files unchanged', () => {
    for (const [path, constant] of ASSETS) {
      expect(readFileSync(new URL(`src/Core/Captcha/${path}`, phpRoot), 'utf8')).toBe(constant);
    }
  });

  it('ships the asset files in the package, and exports them', () => {
    const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {
      files: string[];
      exports: Record<string, unknown>;
    };

    expect(pkg.files).toContain('assets');
    expect(pkg.exports['./assets/*']).toBe('./assets/*');
  });
});

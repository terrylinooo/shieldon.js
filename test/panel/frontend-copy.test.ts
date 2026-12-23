/*
 * The admin panel's frontend and contract are copies of the PHP
 * repository's (PANEL.md): recorded at one commit, shipped built, and the
 * CAPTCHA scripts the frontend's tests run are the ones this package
 * ships. scripts/panel-diff.sh --check compares every copied file with the
 * PHP repository itself, when it is checked out.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './support.js';

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  files: string[];
  bin: Record<string, string>;
};

const upstream = readFileSync(join(root, 'contracts/panel/UPSTREAM'), 'utf8');

const phpRoot = resolve(root, process.env['SHIELDON_PHP_DIR'] ?? '../shieldon');

const hasPhp = existsSync(join(phpRoot, 'contracts/panel/README.md'));

describe('the copied frontend and contract', () => {
  it('record the PHP commit they were copied from, the same in both places', () => {
    expect(upstream).toMatch(/^[0-9a-f]{40}\n$/);
    expect(readFileSync(join(root, 'panel/UPSTREAM'), 'utf8')).toBe(`${upstream.slice(0, 7)} ${upstream}`);
  });

  it('run the frontend tests against the CAPTCHA scripts and styles this package ships', () => {
    for (const kind of ['scripts', 'styles']) {
      const shipped = readdirSync(join(root, 'assets/captcha', kind)).sort();

      expect(readdirSync(join(root, 'panel/src/Core/Captcha', kind)).sort(), kind).toEqual(shipped);

      for (const file of shipped) {
        expect(readFileSync(join(root, 'panel/src/Core/Captcha', kind, file), 'utf8'), file).toBe(
          readFileSync(join(root, 'assets/captcha', kind, file), 'utf8'),
        );
      }
    }
  });

  it('ship the build the manifest names, and the shieldon command', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'panel/public/manifest.json'), 'utf8')) as Record<
      string,
      { file: string; css?: string[]; assets?: string[]; isEntry?: boolean }
    >;
    const files = Object.values(manifest).flatMap((entry) => [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]);

    expect(manifest['src/main.tsx']?.isEntry).toBe(true);

    for (const file of [...files, 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png']) {
      expect(existsSync(join(root, 'panel/public', file)), file).toBe(true);
    }

    expect(pkg.files).toContain('panel/public');
    expect(pkg.files.filter((entry) => entry.startsWith('panel') || entry.startsWith('contracts'))).toEqual(['panel/public']);
    expect(pkg.bin).toEqual({ shieldon: './dist/cli/bin.js' });
    expect(readFileSync(join(root, 'src/cli/bin.ts'), 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);
  });

  it("list the port's own changes, each a path that is there", () => {
    const changes = readFileSync(join(root, 'panel/PORT_CHANGES'), 'utf8')
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'));

    expect(changes.length).toBeGreaterThan(0);

    for (const change of changes) {
      expect(existsSync(join(root, change)), change).toBe(true);
    }
  });

  it('word every key the contract lists as the PHP package\'s, in every locale, without naming it', async () => {
    const readme = readFileSync(join(root, 'contracts/panel/README.md'), 'utf8');
    const section = readme.split("### The frontend's own words")[1]?.split('## The shell bootstrap')[0] ?? '';
    const listed = [...section.matchAll(/^\| `([a-zA-Z_.]+)` \| [^|]+ \| [^|]+ \|$/gm)].map((match) => match[1] ?? '');
    const folder = join(root, 'panel/resources/panel/src/i18n/port');
    const locales = readdirSync(folder).filter((file) => file !== 'types.ts');
    const php = /artisan|shieldon:[a-z]|config\/[a-z]+\.php|\.env\b|Laravel|laravel\/|TrustProxies|x-shieldon::|TrustedBotRule|\bPHP\b|shieldon\.[a-z_]+\.[a-z_]|viewShieldon|cached routes|composer /i;

    // Every row of the table is read: a row the pattern cannot parse fails here rather than dropping out.
    const rows = section.split('\n').filter((line) => line.startsWith('| `'));

    expect(listed).toHaveLength(rows.length);
    expect(listed.length).toBeGreaterThanOrEqual(54);
    expect(locales).toHaveLength(15);

    const english = ((await import(join(folder, 'en.ts'))) as { default: Record<string, string> }).default;
    // The same in English and in a locale that takes them as they are.
    const loanwords = new Set(['Node.js', 'Runtime', 'Framework']);

    for (const locale of locales) {
      const words = ((await import(join(folder, locale))) as { default: Record<string, string> }).default;

      expect(listed.filter((key) => words[key] === undefined), locale).toEqual([]);
      expect(Object.entries(words).filter(([, text]) => php.test(text)), locale).toEqual([]);

      // A locale's words are translated, not left in English.
      if (locale !== 'en.ts') {
        expect(
          Object.keys(english).filter((key) => words[key] === english[key] && !loanwords.has(english[key] ?? '')),
          locale,
        ).toEqual([]);
      }
    }
  });

  it.runIf(hasPhp)('match the PHP repository at that commit, byte for byte, but for the port\'s own changes', () => {
    const output = execFileSync('sh', [join(root, 'scripts/panel-diff.sh'), '--check'], {
      env: { ...process.env, SHIELDON_PHP_DIR: phpRoot },
      encoding: 'utf8',
    });

    expect(output).toBe(`The copies match ${upstream.trim()}, but for the port's own changes (panel/PORT_CHANGES).\n`);
  }, 60_000);
});

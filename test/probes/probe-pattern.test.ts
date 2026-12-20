import { describe, expect, it } from 'vitest';
import { InvalidProbePatternError } from '../../src/probes/invalid-probe-pattern.js';
import { ProbeCatalogue } from '../../src/probes/probe-catalogue.js';
import { ProbePattern } from '../../src/probes/probe-pattern.js';

function probeSegments(path: string): string[] {
  return ProbeCatalogue.segments(path) ?? [];
}

describe('ProbePattern', () => {
  it('reads a pattern from the root, at any depth, as a directory, in lower case', () => {
    const exact = ProbePattern.parse('/WP-Login.php');
    const anywhere = ProbePattern.parse('**/.env');
    const directory = ProbePattern.parse('/wp-admin/');

    expect(exact).toMatchObject({
      pattern: '/wp-login.php',
      anywhere: false,
      directory: false,
      segments: ['wp-login.php'],
      literal: 'wp-login.php',
    });
    expect(anywhere).toMatchObject({ anywhere: true, segments: ['.env'] });
    expect(directory).toMatchObject({ directory: true, segments: ['wp-admin'] });
    expect(ProbePattern.parse('**/*/vendor/phpunit/').literal).toBe('vendor');
    expect(ProbePattern.parse('/*.sql').literal).toBeNull();
  });

  it.each([
    [
      'exact, from the root',
      '/wp-login.php',
      ['/wp-login.php', '/WP-LOGIN.PHP'],
      ['/blog/wp-login.php', '/wp-login.php/x', '/wp-login.phps', '/'],
    ],
    [
      'at any depth',
      '**/.env',
      ['/.env', '/api/.env', '/a/b/c/.env'],
      ['/.env/x', '/.envy', '/x.env', '/.environment'],
    ],
    [
      'a directory',
      '/wp-admin/',
      ['/wp-admin', '/wp-admin/', '/wp-admin/install.php'],
      ['/blog/wp-admin', '/wp-administrator'],
    ],
    [
      'a directory at any depth',
      '**/.git/',
      ['/.git', '/.git/config', '/app/.git/HEAD'],
      ['/.gitignore', '/git/config'],
    ],
    ['a star in a segment', '/*.sql', ['/dump.sql', '/.sql'], ['/db/dump.sql', '/dump.sql.gz', '/dump.sqlite']],
    [
      'a star at any depth',
      '**/phpmyadmin*/',
      ['/phpmyadmin', '/phpMyAdmin-5.2.1/index.php', '/tools/phpmyadmin2/'],
      ['/my-phpmyadmin', '/php/myadmin'],
    ],
    [
      'several segments at any depth',
      '**/vendor/phpunit/',
      ['/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php', '/laravel/vendor/phpunit'],
      ['/vendor/phpunitx', '/phpunit/vendor'],
    ],
    [
      'several segments, a file',
      '**/sites/default/settings.php',
      ['/sites/default/settings.php', '/drupal/sites/default/settings.php'],
      ['/sites/default/settings.php/x', '/default/settings.php'],
    ],
  ])('matches the path it names, and no other (%s)', (_name, pattern, yes, no) => {
    const parsed = ProbePattern.parse(pattern);

    for (const path of yes) {
      expect(parsed.matches(probeSegments(path)), `${pattern} should match ${path}`).toBe(true);
    }

    for (const path of no) {
      expect(parsed.matches(probeSegments(path)), `${pattern} should not match ${path}`).toBe(false);
    }
  });

  it.each([
    ['no leading slash', '.env', 'must start with "/" or "**/"'],
    ['empty', '', 'must start with'],
    ['the root alone', '/', 'must start with'],
    ['a space', '/wp admin', 'must start with'],
    ['a percent sign', '/%2eenv', 'must start with'],
    ['a query', '/index.php?x', 'must start with'],
    ['an empty segment', '/a//b', 'must start with'],
    ['too long', `/${'a'.repeat(200)}`, 'at most 200 characters'],
    ['a dot segment', '/a/./b', 'may not hold a "." or ".." segment'],
    ['a dot-dot segment', '**/../etc', 'may not hold a "." or ".." segment'],
    ['stars inside', '/a/**/b', 'nor "**" but at its start'],
    ['every path', '/*', 'at least 3 characters besides'],
    ['almost every path', '**/*.a/', 'at least 3 characters besides'],
    ['too many stars', '/a*b*c*d*e*f*g*h*i*j', 'at most 8 stars'],
    // Paths are compared without trailing dots: it would never match.
    ['a trailing dot', '/files/report.', 'may not end a segment with a dot'],
    ['dots alone', '/files/.../x', 'may not end a segment with a dot'],
    ['a star and a dot', '**/backup*.', 'may not end a segment with a dot'],
  ])('refuses a pattern that does not fit (%s)', (_name, pattern, message) => {
    expect(() => ProbePattern.parse(pattern)).toThrow(InvalidProbePatternError);
    expect(() => ProbePattern.parse(pattern)).toThrow(message);
  });

  it('quotes a pattern it refuses without its control characters, cut short', () => {
    expect(() => ProbePattern.parse('/a\nb')).toThrow('Probe pattern "/a?b"');
    expect(() => ProbePattern.parse(' x'.repeat(60))).toThrow('..." must start');
  });
});

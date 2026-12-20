import { describe, expect, it } from 'vitest';
import { Glob } from '../../src/components/glob.js';

// Glob arrives in stage 2 for the detection stages; its PHP cases live in
// ComponentTest (stage 3) and CoverageEdgesTest (stage 8).
describe('Glob', () => {
  it.each<[string, string, boolean]>([
    ['/a', '/a', true],
    ['/a', '/b', false],
    ['*', '', true],
    ['/*', '/x/y/z', true],
    ['/api/*/users', '/api/v1/users', true],
    ['/api/*/users', '/api/v1/users/2', false],
    ['/a*b*c', '/abc', true],
    ['/a*b*c', '/aXbYc', true],
    ['/a*b*c', '/acb', false],
    ['/a**b', '/ab', true],
    ['/ab*ba', '/aba', false],
    ['/x*', '/', false],
    ['*.php', '/index.php', true],
    ['/a*a*a*a*a*a*a*b', `/${'a'.repeat(5000)}`, false],
  ])('matches a glob with stars for any run of characters (%j, %j)', (pattern, subject, matches) => {
    expect(Glob.matches(pattern, subject)).toBe(matches);
  });

  it('stays fast on a long path whatever the pattern', () => {
    const start = process.hrtime.bigint();

    for (let i = 0; i < 100; i++) {
      Glob.matches('/*a*a*a*a*a*a*a*b', `/${'a'.repeat(8000)}`);
    }

    expect(Number(process.hrtime.bigint() - start) / 1e9).toBeLessThan(1.0);
  });

  it('returns false when a middle segment is missing', () => {
    expect(Glob.matches('a*b*c', 'aXc')).toBe(false);
    expect(Glob.matches('a*b*c', 'axbxc')).toBe(true);
    expect(Glob.matches('/a*b*c', '/xbc')).toBe(false);
    expect(Glob.matches('/a*b*c', '/abx')).toBe(false);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as entry from '../src/index.js';
import { VERSION, isPreRelease } from '../src/version.js';

const root = new URL('../', import.meta.url);

describe('version', () => {
  it('matches the version in package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { version: string };

    expect(VERSION).toBe(pkg.version);
  });

  it('exports only VERSION from the package root', () => {
    expect(Object.keys(entry)).toEqual(['VERSION']);
    expect(entry.VERSION).toBe(VERSION);
  });

  it('treats 0.x and tagged versions as pre-releases', () => {
    expect(isPreRelease()).toBe(true);
    expect(isPreRelease('0.9.0')).toBe(true);
    expect(isPreRelease('3.0.0-beta.1')).toBe(true);
    expect(isPreRelease('3.0.0')).toBe(false);
  });
});

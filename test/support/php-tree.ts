/**
 * The PHP source tree as test/fixtures/php-core.json records it: every
 * file under src/Core and tests/Core, and the description of every Pest
 * `it()` / `test()` in each test file. The fixture lets CI, which has no
 * PHP checkout, check the PORTING.md checklist and the ported test names;
 * with the PHP tree checked out, test/porting.test.ts checks the fixture
 * is current (SHIELDON_UPDATE_PHP_FIXTURE=1 rewrites it).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export interface PhpTree {
  /** Every file under src/Core and tests/Core, sorted. */
  readonly files: string[];
  /** Test file => its Pest descriptions, in source order. */
  readonly tests: Record<string, string[]>;
}

const PEST_CALL = /\b(?:it|test)\(\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")/g;

/** The descriptions of the Pest `it('...')` / `test('...')` calls in a PHP file, unescaped. */
export function pestDescriptions(source: string): string[] {
  return [...source.matchAll(PEST_CALL)].map((match) =>
    match[1] !== undefined ? match[1].replace(/\\(['\\])/g, '$1') : (match[2] ?? '').replace(/\\(["\\$])/g, '$1'),
  );
}

export function scanPhpTree(phpRoot: string): PhpTree {
  const files = ['src/Core', 'tests/Core']
    .flatMap((dir) =>
      readdirSync(join(phpRoot, dir), { withFileTypes: true, recursive: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(phpRoot, join(entry.parentPath, entry.name))),
    )
    .sort();
  const tests: Record<string, string[]> = {};

  for (const file of files.filter((path) => path.startsWith('tests/') && path.endsWith('Test.php'))) {
    tests[file] = pestDescriptions(readFileSync(join(phpRoot, file), 'utf8'));
  }

  return { files, tests };
}

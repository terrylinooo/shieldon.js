/**
 * Keeps the PORTING.md checklist honest: one row per PHP file, a TypeScript
 * target that follows the naming conventions, and the stage the stage plan
 * gives (rules in test/support/porting-plan.ts); and every Pest test of a
 * file marked done has a vitest test of the same name in its target file.
 *
 * The PHP tree is read from test/fixtures/php-core.json, so these checks
 * run in CI too; with the PHP repository checked out (next to this one, or
 * at SHIELDON_PHP_DIR) the fixture is checked against it, and
 * SHIELDON_UPDATE_PHP_FIXTURE=1 rewrites it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pestDescriptions, scanPhpTree, type PhpTree } from './support/php-tree.js';
import { kebab, stageOf, targetOf } from './support/porting-plan.js';
import { vitestNames } from './support/vitest-names.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const markdown = readFileSync(join(root, 'PORTING.md'), 'utf8');

/** The PHP repository, when it is checked out (next to this one by default). */
const phpRoot = resolve(root, process.env['SHIELDON_PHP_DIR'] ?? '../shieldon');
const hasPhp = existsSync(join(phpRoot, 'src/Core/Firewall.php'));
const fixturePath = join(root, 'test/fixtures/php-core.json');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as PhpTree;

/**
 * Pest tests whose vitest counterpart carries another name, because the
 * PHP name describes something Node does not have. Each says where the
 * case went.
 */
const RENAMED_TESTS: Readonly<Record<string, string>> = {
  'tests/Core/Dns/SystemResolverTest.php: keeps lookup warnings away from an error handler that throws, and restores it':
    'Node has no PHP error handler; test/dns/system-resolver.test.ts "keeps lookup failures away from the caller: a lookup that throws or rejects found nothing"',
  'tests/Core/Storage/DatabaseTest.php: requires a connection that throws on errors':
    'Node drivers reject on errors, there is no silent mode to refuse; test/storage/sql/database.test.ts "requires a connection with run(), all() and transaction()"',
  'tests/Core/Http/VisitorFactoryTest.php: builds a visitor from the globals':
    'Node has no $_SERVER; test/http/visitor-factory.test.ts "builds a visitor from server params without a session, as from the globals"',
  'tests/Core/Http/VisitorFactoryTest.php: builds a visitor from a PSR-7 request':
    'Node has no PSR-7; test/http/visitor-factory.test.ts "builds a visitor from a request description"',
  'tests/Core/Http/VisitorFactoryTest.php: ignores spoofed headers on a PSR-7 request from an untrusted client':
    'Node has no PSR-7; test/http/visitor-factory.test.ts "ignores spoofed headers on a request description from an untrusted client"',
  'tests/Core/Captcha/HtmlTest.php: reads each script once per process':
    'the scripts are string constants, not files read at run time (PORTING.md #65); test/captcha/html.test.ts "prepares each script once per process"',
  'tests/Core/Captcha/HtmlTest.php: refuses a script that is missing':
    'the scripts are compiled into the package, so none can be missing (PORTING.md #65); test/captcha/assets.test.ts checks every asset is shipped',
  'tests/Core/Alerts/TruncateTest.php: truncates text that is not UTF-8 by bytes':
    'a JavaScript string holds UTF-16, not bytes (PORTING.md #74); test/alerts/truncate.test.ts "truncates text that is not well-formed UTF-16 by code units"',
  'tests/Core/ReleaseTest.php: suggests packages for classes that exist':
    'npm has no `suggest` (PORTING.md #102); test/release.test.ts "imports only names the package exports in the README and the docs"',
  "tests/Core/Captcha/SliderCaptchaTest.php: sends a photo of the site's as JPEG":
    'no JPEG encoder: photos are sent as PNG, as PHP does without JPEG in GD (PORTING.md #69); test/captcha/slider-captcha.test.ts "sends a photo as PNG when GD has no JPEG, and a drawn picture always"',
};

/**
 * Pest tests ported under their own name, but to another vitest file than
 * the one the checklist gives for their PHP file, because they test another
 * subject. Each gives the file that holds the test.
 */
const MOVED_TESTS: Readonly<Record<string, string>> = {
  'tests/Core/Components/ComponentTest.php: matches a glob with stars for any run of characters':
    'test/components/glob.test.ts',
  'tests/Core/Components/ComponentTest.php: stays fast on a long path whatever the pattern':
    'test/components/glob.test.ts',
  'tests/Core/CoverageEdgesTest.php: StageCost::rank orders costs from cheapest to dearest': 'test/enums/enums.test.ts',
};

/** The names of the vitest tests of one file (not text in comments or other strings), cached per file. */
const testNamesCache = new Map<string, Set<string>>();

function vitestTestNames(file: string): Set<string> {
  let names = testNamesCache.get(file);

  if (names === undefined) {
    const path = join(root, file);
    names = new Set(existsSync(path) ? vitestNames(readFileSync(path, 'utf8')) : []);
    testNamesCache.set(file, names);
  }

  return names;
}

interface Row {
  php: string;
  target: string;
  stage: number;
  status: string;
}

function checklist(): { header: string[]; rows: Row[] } {
  const section = markdown.slice(markdown.indexOf('\n## Checklist\n'));
  const lines = section.split('\n').filter((line) => line.startsWith('|'));
  const cells = (line: string): string[] =>
    line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());

  const [header = '', delimiter = '', ...body] = lines;

  return {
    header: [...cells(header), /^\|(?:\s*-+\s*\|)+$/.test(delimiter) ? 'delimiter' : 'no delimiter'],
    rows: body.map((line) => {
      const [php = '', target = '', stage = '', status = ''] = cells(line);

      return {
        php: /^`([^`]+)`/.exec(php)?.[1] ?? php,
        target: /^`([^`]+)`/.exec(target)?.[1] ?? target,
        stage: Number(stage),
        status,
      };
    }),
  };
}

const { header, rows } = checklist();
const phpPaths = rows.map((row) => row.php);

/** Every stage the plan table in PORTING.md defines. */
const planStages = [...markdown.matchAll(/^\| (\d) {5}\|/gm)].map((match) => Number(match[1]));

describe('PORTING.md checklist', () => {
  it('is a Markdown table with a header and a delimiter row', () => {
    expect(header).toEqual(['PHP file', 'Target', 'Stage', 'Status', 'delimiter']);
  });

  it('lists each PHP file of src/Core and tests/Core once', () => {
    expect(rows.length).toBeGreaterThan(300);
    expect(new Set(phpPaths).size).toBe(phpPaths.length);
    expect(phpPaths.filter((path) => !/^(?:src|tests)\/Core\//.test(path))).toEqual([]);
  });

  it('has a row for every file in the PHP tree, and no other', () => {
    expect([...phpPaths].sort()).toEqual(fixture.files);
  });

  it.skipIf(!hasPhp)('reads the PHP tree from a current fixture', () => {
    const tree = scanPhpTree(phpRoot);

    if (process.env['SHIELDON_UPDATE_PHP_FIXTURE'] === '1') {
      writeFileSync(fixturePath, `${JSON.stringify(tree, null, 2)}\n`);
    }

    expect(fixture).toEqual(tree);
  });

  it('ports every Pest test of a done PHP test file under its name, in its target file', () => {
    const done = rows.filter((row) => row.status === 'done' && row.php.startsWith('tests/'));
    const missing = done.flatMap((row) =>
      (fixture.tests[row.php] ?? [])
        .map((name) => ({ name, key: `${row.php}: ${name}` }))
        .filter(({ name, key }) => !vitestTestNames(MOVED_TESTS[key] ?? row.target).has(name))
        .map(({ key }) => key)
        .filter((key) => RENAMED_TESTS[key] === undefined),
    );

    expect(done.length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('lists only renamed and moved tests that exist', () => {
    const all = new Set(
      Object.entries(fixture.tests).flatMap(([file, names]) => names.map((name) => `${file}: ${name}`)),
    );

    expect(Object.keys(RENAMED_TESTS).filter((key) => !all.has(key))).toEqual([]);
    expect(Object.keys(MOVED_TESTS).filter((key) => !all.has(key))).toEqual([]);
  });

  it('plans a kebab-case .ts target under src/ or test/ for every file', () => {
    const bad = rows.filter(
      (row) =>
        !/^(?:src|test)(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\.test)?\.ts$/.test(row.target) ||
        row.target.startsWith('src/') !== row.php.startsWith('src/'),
    );

    expect(bad).toEqual([]);
  });

  it('plans the target the naming rules give', () => {
    const differing = rows.filter((row) => row.target !== targetOf(row.php, phpPaths));

    expect(differing).toEqual([]);
  });

  it('takes every stage from the stage plan', () => {
    expect(planStages).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);

    const wrong = rows
      .map((row) => ({ php: row.php, listed: row.stage, plan: stageOf(row.php, phpPaths) }))
      .filter((row) => row.listed !== row.plan);

    expect(wrong).toEqual([]);
  });

  it('uses only todo, wip and done, and done targets exist', () => {
    expect(rows.filter((row) => !['todo', 'wip', 'done'].includes(row.status))).toEqual([]);
    expect(rows.filter((row) => row.status === 'done' && !existsSync(join(root, row.target)))).toEqual([]);
  });
});

describe('porting plan rules', () => {
  it('reads Pest test names as PHP unescapes them', () => {
    const source = [
      "it('plain', function () {});",
      "it(\n    'on the next line',\n    fn () => null,\n);",
      "test('it\\'s escaped \\\\ twice', function () {});",
      'it("double \\"quoted\\" \\$x", function () {});',
      "describe('a group', function () {});",
      "$this->submit('x');",
    ].join('\n');

    expect(pestDescriptions(source)).toEqual([
      'plain',
      'on the next line',
      "it's escaped \\ twice",
      'double "quoted" $x',
    ]);
  });

  it('reads vitest test names from test calls only, not from comments or other strings', () => {
    const source = [
      "// it('in a comment', () => {});",
      "const text = 'a string';",
      "describe('a group', () => {",
      "  it('plain', () => {});",
      '  test("double", () => {});',
      '  it(`template`, () => {});',
      "  it.fails('failing', () => {});",
      "  it.each([['a', 1]])('a table (%s)', () => {});",
      "  it.each<[string]>([['b']])('another table %s', () => {});",
      "  it.each([[1, 2]])('a wide table (%i, %j)', () => {});",
      "  it.skipIf(true)('conditional', () => {});",
      "  it.each(['x'])('keeps export() in a name (%s)', () => {});",
      '  it(name, () => {});',
      "  it('it\\'s escaped', () => {});",
      "  helper('not a test');",
      "  foo.each([])('not a test either');",
      '});',
    ].join('\n');

    expect(vitestNames(source)).toEqual([
      'plain',
      'double',
      'template',
      'failing',
      'a table (%s)',
      'a table',
      'another table %s',
      'another table',
      'a wide table (%i, %j)',
      'a wide table',
      'conditional',
      'keeps export() in a name (%s)',
      'keeps export() in a name',
      "it's escaped",
    ]);
  });

  it('kebab-cases PHP names', () => {
    expect(kebab('BarBaz')).toBe('bar-baz');
    expect(kebab('AwsSigV4')).toBe('aws-sig-v4');
    expect(kebab('IpSet')).toBe('ip-set');
    expect(kebab('proof-of-work')).toBe('proof-of-work');
  });

  it('maps sources, assets, fakes and tests', () => {
    const paths = [
      'src/Core/Firewall.php',
      'src/Core/Inspection/Rules/IpRule.php',
      'src/Core/Captcha/Psr18FormPoster.php',
      'src/Core/Captcha/styles/slider.css',
      'src/Core/Storage/Pdo/PdoSchema.php',
      'tests/Core/Rules/IpRuleTest.php',
      'tests/Core/Fakes/FakeResolver.php',
      'tests/Core/Alerts/SendersTest.php',
      'tests/Core/PlainPhpSetupTest.php',
    ];

    expect(paths.map((path) => [targetOf(path, paths), stageOf(path, paths)])).toEqual([
      ['src/firewall.ts', 3],
      ['src/inspection/rules/ip-rule.ts', 2],
      ['src/captcha/fetch-form-poster.ts', 5],
      ['src/captcha/styles/slider.ts', 5],
      ['src/storage/sql/sql-schema.ts', 4],
      ['test/inspection/rules/ip-rule.test.ts', 2],
      ['test/fakes/fake-resolver.ts', 1],
      ['test/alerts/senders.test.ts', 6],
      ['test/plain-node-setup.test.ts', 8],
    ]);
  });

  it('refuses a file the plan does not place', () => {
    expect(() => stageOf('src/Core/Unknown/Thing.php', [])).toThrow('No stage for src/Core/Unknown/Thing.php');
    expect(() => stageOf('tests/Core/Unknown/ThingTest.php', [])).toThrow('no single subject');
  });
});

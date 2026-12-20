/**
 * Keeps the PORTING.md checklist honest: one row per PHP file, a TypeScript
 * target that follows the naming conventions, and the stage the stage plan
 * gives (rules in test/support/porting-plan.ts).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { kebab, stageOf, targetOf } from './support/porting-plan.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const markdown = readFileSync(join(root, 'PORTING.md'), 'utf8');

/** The PHP repository, when it is checked out (next to this one by default). */
const phpRoot = resolve(root, process.env['SHIELDON_PHP_DIR'] ?? '../shieldon');
const hasPhp = existsSync(join(phpRoot, 'src/Core/Firewall.php'));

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

  it.skipIf(!hasPhp)('has a row for every file in the PHP tree, and no other', () => {
    const files = execFileSync('find', ['src/Core', 'tests/Core', '-type', 'f'], { cwd: phpRoot, encoding: 'utf8' })
      .trim()
      .split('\n')
      .sort();

    expect([...phpPaths].sort()).toEqual(files);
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
      ['src/firewall.ts', 4],
      ['src/inspection/rules/ip-rule.ts', 3],
      ['src/captcha/fetch-form-poster.ts', 5],
      ['src/captcha/styles/slider.ts', 5],
      ['src/storage/sql/sql-schema.ts', 2],
      ['test/inspection/rules/ip-rule.test.ts', 3],
      ['test/fakes/fake-resolver.ts', 3],
      ['test/alerts/senders.test.ts', 6],
      ['test/plain-node-setup.test.ts', 8],
    ]);
  });

  it('refuses a file the plan does not place', () => {
    expect(() => stageOf('src/Core/Unknown/Thing.php', [])).toThrow('No stage for src/Core/Unknown/Thing.php');
    expect(() => stageOf('tests/Core/Unknown/ThingTest.php', [])).toThrow('no single subject');
  });
});

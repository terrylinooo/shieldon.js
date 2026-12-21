/*
 * tests/Core/ReleaseTest.php: the release is named consistently, and the
 * package is ready to publish as it is described.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import * as entry from '../src/index.js';
import { Firewall } from '../src/firewall.js';

const root = fileURLToPath(new URL('../', import.meta.url));

interface PackageJson {
  name: string;
  version: string;
  license: string;
  type: string;
  files: string[];
  exports: Record<string, unknown>;
  engines: { node: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  private?: boolean;
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as PackageJson;

/** README.md and every page of the guide (docs/guide/; the rest of docs/ is the documentation site). */
function documents(): [string, string][] {
  const docs = readdirSync(join(root, 'docs/guide'), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.md'))
    .map((name) => join('docs/guide', name));

  return ['README.md', ...docs].map((name) => [name, readFileSync(join(root, name), 'utf8')]);
}

/**
 * The ```ts blocks of the README and the docs, but those that import a
 * package other than shieldon and Node's builtins (a database driver).
 */
function snippets(): [string, string][] {
  return documents().flatMap(([file, text]) =>
    [...text.matchAll(/^```ts\n([\s\S]*?)^```/gm)]
      .map((match) => match[1] ?? '')
      .filter((code) =>
        [...code.matchAll(/from '([^']+)'/g)].every(
          (match) => match[1] === 'shieldon' || (match[1] ?? '').startsWith('node:'),
        ),
      )
      .map((code, index) => [`${file}#${String(index + 1)}`, code] as [string, string]),
  );
}

/**
 * What a snippet takes from the blocks before it on the same page: the
 * stores, the firewall and the classes it built or imported there.
 */
const SNIPPET_CONTEXT = `
type S = typeof import('shieldon');
declare const clock: import('shieldon').Clock;
declare const counters: import('shieldon').SqlCounterStore;
declare const rules: import('shieldon').RuleRepository;
declare const events: import('shieldon').EventDispatcherInterface;
declare const pipeline: import('shieldon').InspectionPipeline;
declare const firewall: import('shieldon').Firewall;
declare const db: import('shieldon').Database;
declare const alerts: import('shieldon').SendBanAlerts;
declare const res: import('node:http').ServerResponse;
declare const config: { ipAllow: string[]; captchaSecret: string };
declare const captcha: import('shieldon').CaptchaInterface;
declare const resolve: import('shieldon').ResolveChallenge;
declare const req: import('node:http').IncomingMessage;
declare const channels: import('shieldon').AlertChannels;
declare const traps: import('shieldon').TrapFile;
declare const probes: import('shieldon').ProbeCatalogue;
declare const layout: import('shieldon').PipelineLayout;
declare const EventDispatcher: S['EventDispatcher'];
declare const Firewall: S['Firewall'];
declare const InspectionPipeline: S['InspectionPipeline'];
declare const IpRule: S['IpRule'];
declare const RuleListRule: S['RuleListRule'];
declare const TemporaryBans: S['TemporaryBans'];
`;

describe('release', () => {
  it('names the release the changelog lists last', () => {
    const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    const match = /^## \[(\d+\.\d+\.\d+)\]/m.exec(changelog);

    expect(match?.[1]).toBe(Firewall.VERSION);
    expect(pkg.version).toBe(Firewall.VERSION);
  });

  it('imports only names the package exports in the README and the docs', () => {
    // npm has no `suggest` (PHP's composer.json lists the classes each
    // optional package serves); what the docs tell users to import must
    // exist instead.
    const exported = new Set(Object.keys(entry));
    const imports = documents().flatMap(([file, text]) =>
      [...text.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+'shieldon'/g)].flatMap((match) =>
        (match[2] ?? '')
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name !== '' && !name.startsWith('type ') && match[1] === undefined)
          .map((name) => [file, name.split(/\s+as\s+/)[0] ?? name] as const),
      ),
    );

    expect(imports.length).toBeGreaterThan(10);
    expect(imports.filter(([, name]) => !exported.has(name))).toEqual([]);
  });

  it('links only pages that exist from the README and the docs', () => {
    const missing = documents().flatMap(([file, text]) =>
      [...text.matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)(?:#[^)]*)?\)/g)]
        .map((match) => match[1] ?? '')
        .filter((target) => {
          try {
            readFileSync(join(root, file, '..', target));

            return false;
          } catch {
            return true;
          }
        })
        .map((target) => `${file}: ${target}`),
    );

    expect(missing).toEqual([]);
  });

  it('compiles the TypeScript of the README and the docs against the package', () => {
    const blocks = snippets();
    const dir = mkdtempSync(join(tmpdir(), 'shieldon-snippets-'));

    try {
      const files = blocks.map(([, code], index) => {
        const path = join(dir, `snippet-${String(index)}.ts`);
        writeFileSync(path, `${code}\nexport {};\n`);

        return path;
      });
      const context = join(dir, 'context.d.ts');
      writeFileSync(context, SNIPPET_CONTEXT);

      const program = ts.createProgram([context, ...files], {
        target: ts.ScriptTarget.ES2023,
        lib: ['lib.es2023.d.ts'],
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        types: ['node'],
        typeRoots: [join(root, 'node_modules/@types')],
        paths: { shieldon: [join(root, 'src/index.ts')] },
        strict: true,
        exactOptionalPropertyTypes: true,
        noUncheckedIndexedAccess: true,
        skipLibCheck: true,
        noEmit: true,
      });
      const errors = ts.getPreEmitDiagnostics(program).map((diagnostic) => {
        const at = diagnostic.file === undefined ? -1 : files.indexOf(diagnostic.file.fileName);
        const line =
          diagnostic.file === undefined || diagnostic.start === undefined
            ? 0
            : diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1;

        return `${blocks[at]?.[0] ?? diagnostic.file?.fileName ?? '?'}:${String(line)}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`;
      });

      expect(blocks.length).toBeGreaterThan(10);
      expect(errors).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('is ready to publish: public, ESM only, no runtime dependencies', () => {
    expect(pkg.name).toBe('shieldon');
    expect(pkg.private).toBeUndefined();
    expect(pkg.license).toBe('MIT');
    expect(pkg.type).toBe('module');
    expect(pkg.engines.node).toBe('>=22.13');
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.peerDependencies ?? {}).toEqual({});
    expect(pkg.optionalDependencies ?? {}).toEqual({});
    expect(pkg.files).toEqual(
      expect.arrayContaining(['dist', 'assets', 'LICENSE', 'README.md', 'CHANGELOG.md', 'docs/guide', 'docs/images']),
    );
    expect(Object.keys(pkg.exports)).toEqual(['.', './assets/*', './package.json']);
  });
});

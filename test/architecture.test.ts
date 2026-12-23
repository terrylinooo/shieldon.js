/**
 * Architecture gates, the counterpart of the PHP project's tests/ArchTest.php.
 *
 * The core stays dependency-free and framework-agnostic: every import in
 * src/ is either a relative module or a node: builtin. The scanner uses the
 * TypeScript preprocessor, so static imports, re-exports, dynamic import()
 * and require() calls are all seen; an AST walk catches the ways around it
 * (createRequire, process.getBuiltinModule), TypeScript enums and
 * Math.random. Every TypeScript and JavaScript file in src/ is scanned
 * (.ts, .mts, .cts, .js, .mjs, .cjs).
 */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const srcDir = join(root, 'src');

/** Web frameworks and their ecosystems the core must never import. */
const FRAMEWORKS =
  /^(?:@?express|connect|koa|@koa\/|fastify|@fastify\/|hono|@hono\/|@nestjs\/|next|nuxt|restify|hapi|@hapi\/)/;

/** Every file the TypeScript or Node toolchain could run or compile. */
const SOURCE_FILE = /\.(?:[cm]?ts|[cm]?js|tsx|jsx)$/;

/** Builtins that load arbitrary packages, sidestepping the import scan. */
const LOADERS = new Set(['node:module', 'module']);

/** Identifiers that obtain a require() or a builtin without an import. */
const LOADER_CALLS = new Set(['createRequire', 'getBuiltinModule']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

function importsOf(source: string): string[] {
  return ts.preProcessFile(source, true, true).importedFiles.map((file) => file.fileName);
}

/** Why a specifier is not allowed in src/, or null when it is. */
function violation(specifier: string): string | null {
  if (LOADERS.has(specifier)) {
    return 'module loader import (createRequire can load any package)';
  }

  if (FRAMEWORKS.test(specifier)) {
    return 'web framework import';
  }

  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return specifier.endsWith('.js') ? null : 'relative import without a .js extension (ESM needs one)';
  }

  return specifier.startsWith('node:') ? null : 'bare import that is not a node: builtin';
}

function violations(): string[] {
  return sourceFiles(srcDir).flatMap((file) =>
    importsOf(readFileSync(file, 'utf8')).flatMap((specifier) => {
      const why = violation(specifier);

      return why === null ? [] : [`${relative(root, file)}: "${specifier}" (${why})`];
    }),
  );
}

/** What the AST walk forbids in src/: enums, module loaders, Math.random. */
function syntaxFindings(source: string, fileName = 'x.ts'): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isEnumDeclaration(node)) {
      found.push(`enum ${node.name.text}`);
    } else if (ts.isIdentifier(node) && LOADER_CALLS.has(node.text)) {
      found.push(node.text);
    } else if (
      (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'Math' &&
      (ts.isPropertyAccessExpression(node)
        ? node.name.text
        : ts.isStringLiteralLike(node.argumentExpression)
          ? node.argumentExpression.text
          : '') === 'random'
    ) {
      found.push('Math.random');
    }

    ts.forEachChild(node, visit);
  };

  visit(file);

  return found;
}

function syntaxViolations(): string[] {
  return sourceFiles(srcDir).flatMap((file) =>
    syntaxFindings(readFileSync(file, 'utf8'), file).map((finding) => `${relative(root, file)}: ${finding}`),
  );
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}

/** `access-resource.ts` -> `AccessResource`. */
function pascalName(file: string): string {
  return (file.split('/').pop() ?? '')
    .replace(/\.ts$/, '')
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/** Whether an export / import clause names only types (`export type { A }`, `export { type A }`). */
function typeOnlyClause(
  clause: ts.NamedExports | ts.NamedImports | ts.NamespaceExport | ts.NamespaceImport | undefined,
): boolean {
  return clause !== undefined && 'elements' in clause && clause.elements.length > 0
    ? clause.elements.every((element) => element.isTypeOnly)
    : false;
}

/**
 * Exports that exist at run time: declarations with an `export` modifier
 * (anything but interfaces and type aliases), `export { x }` and
 * `export * from` lists that are not type-only, and `export =` / `export default`.
 */
function runtimeExports(file: ts.SourceFile): string[] {
  return file.statements
    .filter((statement) => {
      if (ts.isExportDeclaration(statement)) {
        return !statement.isTypeOnly && !typeOnlyClause(statement.exportClause);
      }

      return (
        ts.isExportAssignment(statement) ||
        (hasModifier(statement, ts.SyntaxKind.ExportKeyword) &&
          !ts.isInterfaceDeclaration(statement) &&
          !ts.isTypeAliasDeclaration(statement))
      );
    })
    .map((statement) => ts.SyntaxKind[statement.kind]);
}

/** The relative modules a file loads at run time (type-only imports and re-exports aside). */
function runtimeImports(file: ts.SourceFile): string[] {
  return file.statements.flatMap((statement) => {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const typeOnly =
        clause !== undefined &&
        (clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
          (clause.name === undefined && typeOnlyClause(clause.namedBindings)));

      return typeOnly ? [] : [(statement.moduleSpecifier as ts.StringLiteral).text];
    }

    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) {
      return statement.isTypeOnly || typeOnlyClause(statement.exportClause)
        ? []
        : [(statement.moduleSpecifier as ts.StringLiteral).text];
    }

    return [];
  });
}

/** Every cycle of runtime imports among `graph`'s modules, each once, as `a -> b -> a`. */
function importCycles(graph: ReadonlyMap<string, readonly string[]>): string[] {
  const cycles = new Set<string>();
  const done = new Set<string>();

  const walk = (module: string, path: string[]): void => {
    const at = path.indexOf(module);

    if (at !== -1) {
      const cycle = path.slice(at);
      const first = cycle.indexOf([...cycle].sort()[0] ?? '');
      const rotated = [...cycle.slice(first), ...cycle.slice(0, first)];
      cycles.add([...rotated, rotated[0]].join(' -> '));

      return;
    }

    if (done.has(module)) {
      return;
    }

    for (const next of graph.get(module) ?? []) {
      walk(next, [...path, module]);
    }

    done.add(module);
  };

  for (const module of graph.keys()) {
    walk(module, []);
  }

  return [...cycles].sort();
}

function srcImportGraph(): Map<string, string[]> {
  return new Map(
    sourceFiles(srcDir).map((file) => [
      relative(root, file),
      runtimeImports(parse(file))
        .filter((specifier) => specifier.startsWith('.'))
        .map((specifier) => relative(root, join(file, '..', specifier.replace(/\.js$/, '.ts')))),
    ]),
  );
}

/** Names exported both as a const and as a type: the shape of an enum (src/enums/). */
function enumShapes(file: ts.SourceFile): string[] {
  const exported = file.statements.filter((statement) => hasModifier(statement, ts.SyntaxKind.ExportKeyword));
  const types = new Set(exported.filter(ts.isTypeAliasDeclaration).map((alias) => alias.name.text));

  return exported
    .filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .map((declaration) => declaration.name.getText(file))
    .filter((name) => types.has(name));
}

/** Instance properties of the exported classes that are not readonly. */
function mutableProperties(file: ts.SourceFile): string[] {
  return file.statements.filter(ts.isClassDeclaration).flatMap((klass) => {
    const fields = klass.members.filter(
      (member): member is ts.PropertyDeclaration =>
        ts.isPropertyDeclaration(member) && !hasModifier(member, ts.SyntaxKind.StaticKeyword),
    );
    const parameters = klass.members
      .filter(ts.isConstructorDeclaration)
      .flatMap((constructor) => [...constructor.parameters])
      .filter((parameter) => ts.canHaveModifiers(parameter) && (ts.getModifiers(parameter) ?? []).length > 0);

    return [...fields, ...parameters]
      .filter((member) => !hasModifier(member, ts.SyntaxKind.ReadonlyKeyword))
      .map((member) => `${klass.name?.text ?? '?'}.${member.name.getText(file)}`);
  });
}

/** The names of the top-level declarations of `file` that are exported and tagged `@internal` in their JSDoc. */
function internalExports(file: ts.SourceFile): string[] {
  const internal = (node: ts.Node): boolean => ts.getJSDocTags(node).some((tag) => tag.tagName.text === 'internal');

  return file.statements.flatMap((statement) => {
    if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
      return [];
    }

    if (ts.isVariableStatement(statement)) {
      return internal(statement) ? statement.declarationList.declarations.map((item) => item.name.getText(file)) : [];
    }

    const name = (statement as ts.Node & { name?: ts.Node }).name;

    return name !== undefined && ts.isIdentifier(name) && internal(statement) ? [name.text] : [];
  });
}

/** The names `export { ... }` lists in `file` (the package entry re-exports by name only). */
function namedExports(file: ts.SourceFile): string[] {
  return file.statements.flatMap((statement) =>
    ts.isExportDeclaration(statement) &&
    statement.exportClause !== undefined &&
    ts.isNamedExports(statement.exportClause)
      ? statement.exportClause.elements.map((element) => element.name.text)
      : [],
  );
}

function folderFiles(folder: string): string[] {
  return sourceFiles(join(srcDir, folder));
}

/** Node's HTTP modules: only the server layers, the middleware and the admin panel, may load them. */
const HTTP_MODULES = new Set(['node:http', 'node:https', 'node:http2', 'http', 'https', 'http2']);

/** The layers over the core, and who may load each besides itself and the package entry. */
const OUTER_LAYERS: Readonly<Record<string, readonly string[]>> = {
  'middleware/': ['panel/', 'config/'],
  'panel/': ['config/', 'cli/'],
  'config/': ['cli/'],
  'cli/': [],
};

/** The one module of src/cli/ the package entry re-exports: the command line as a function. */
const CLI_ENTRY = 'cli/shieldon-cli.js';

/**
 * Why `file` (relative to src/) may not import `specifier`, or null: only
 * the server layers (src/middleware/ and the admin panel, src/panel/)
 * load Node's HTTP modules; src/middleware/ is loaded only by itself, the
 * panel, the configuration layer (src/config/) and the package entry
 * (src/index.ts), src/panel/ only by itself, src/config/, the CLI and the
 * entry, src/config/ only by itself, the CLI and the entry, src/cli/ only
 * by itself and, for shieldonCli() alone, the entry. So the core and the
 * actions stay free of any server (ArchTest: actions depend only on core).
 */
function layerViolation(file: string, specifier: string): string | null {
  if (HTTP_MODULES.has(specifier)) {
    return file.startsWith('middleware/') || file.startsWith('panel/') ? null : 'HTTP module outside src/middleware/';
  }

  const target = specifier.startsWith('.') ? join('/', file, '..', specifier).slice(1) : '';

  for (const [layer, users] of Object.entries(OUTER_LAYERS)) {
    const allowed =
      file.startsWith(layer) ||
      (file === 'index.ts' && (layer !== 'cli/' || target === CLI_ENTRY)) ||
      users.some((user) => file.startsWith(user));

    if (target.startsWith(layer) && !allowed) {
      return `src/${layer} imported from outside it`;
    }
  }

  return null;
}

function layerViolations(): string[] {
  return sourceFiles(srcDir).flatMap((file) => {
    const name = relative(srcDir, file);

    return importsOf(readFileSync(file, 'utf8')).flatMap((specifier) => {
      const why = layerViolation(name, specifier);

      return why === null ? [] : [`src/${name}: "${specifier}" (${why})`];
    });
  });
}

/** Debugging leftovers: console.* calls and debugger statements. */
function leftovers(file: ts.SourceFile): string[] {
  const found: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isDebuggerStatement(node)) {
      found.push('debugger');
    } else if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'console'
    ) {
      found.push(`console.${node.name.text}`);
    }

    ts.forEachChild(node, visit);
  };

  visit(file);

  return found;
}

/**
 * Why an action file breaks ArchTest's "actions are final invokable
 * classes" (here: one exported class, named after its file, with a
 * public run() method), or null.
 */
function actionShape(file: ts.SourceFile): string | null {
  const classes = file.statements
    .filter(ts.isClassDeclaration)
    .filter((klass) => hasModifier(klass, ts.SyntaxKind.ExportKeyword));

  if (classes.length !== 1) {
    return `${String(classes.length)} exported classes`;
  }

  const [klass] = classes;
  const name = klass?.name?.text ?? '';

  if (name !== pascalName(file.fileName)) {
    return `class ${name} not named after its file`;
  }

  const run = klass?.members.find(
    (member) =>
      ts.isMethodDeclaration(member) &&
      member.name.getText(file) === 'run' &&
      !hasModifier(member, ts.SyntaxKind.PrivateKeyword) &&
      !hasModifier(member, ts.SyntaxKind.ProtectedKeyword) &&
      !hasModifier(member, ts.SyntaxKind.StaticKeyword),
  );

  return run === undefined ? `${name} has no public run()` : null;
}

/** A focused, skipped or todo test (only / skip / todo after it, test, describe or a chain of modifiers); skipIf and runIf pass. */
const PARKED_TEST = /\b(?:it|test|describe|suite|bench)(?:\.\w+)*\.(?:only|skip|todo)\b/;

function parkedTests(): string[] {
  return sourceFiles(join(root, 'test')).flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) => (PARKED_TEST.test(line) ? [`${relative(root, file)}:${String(index + 1)}`] : [])),
  );
}

describe('architecture', () => {
  it('scans a non-empty src/ tree', () => {
    expect(sourceFiles(srcDir).length).toBeGreaterThan(0);
  });

  it('the scanner sees every kind of import', () => {
    const source = [
      "import a from 'express';",
      "import type { B } from 'koa';",
      "export { c } from 'lodash';",
      "export * from './x';",
      "const d = await import('fastify');",
      "const e = require('hono');",
      "import { f } from 'node:crypto';",
      "import { g } from './ok.js';",
      "import { createRequire } from 'node:module';",
      "import m from 'module';",
    ].join('\n');

    expect(importsOf(source).map(violation)).toEqual([
      'web framework import',
      'web framework import',
      'bare import that is not a node: builtin',
      'relative import without a .js extension (ESM needs one)',
      'web framework import',
      'web framework import',
      null,
      null,
      'module loader import (createRequire can load any package)',
      'module loader import (createRequire can load any package)',
    ]);
  });

  it('the syntax walk sees enums, module loaders and Math.random', () => {
    const source = [
      "const url = 'https://example.com'; enum Hidden { A }",
      '/* enum Comment { A } */ // enum Line { A }',
      "const r = createRequire(import.meta.url)('express');",
      "const m = process.getBuiltinModule('module');",
      "const a = Math.random(); const b = Math['random']();",
      "const text = 'Math.random createRequire enum X {}';",
    ].join('\n');

    expect(syntaxFindings(source)).toEqual([
      'enum Hidden',
      'createRequire',
      'getBuiltinModule',
      'Math.random',
      'Math.random',
    ]);
  });

  it('collects every TypeScript and JavaScript flavour', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shieldon-arch-'));

    try {
      mkdirSync(join(dir, 'nested'));
      const names = ['a.ts', 'b.mts', 'c.cts', 'd.js', 'e.mjs', 'f.cjs', 'g.tsx', 'nested/h.ts', 'i.json', 'j.md'];

      for (const name of names) {
        writeFileSync(join(dir, name), '');
      }

      expect(sourceFiles(dir).map((file) => relative(dir, file))).toEqual(names.slice(0, 8).sort());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('core imports only relative modules and node: builtins', () => {
    expect(violations()).toEqual([]);
  });

  it('commits no focused, skipped or todo test, so every ported case runs', () => {
    const dot = '.';

    for (const parked of ['it', 'describe', 'test', 'describe.sequential', 'test.concurrent'].flatMap((base) =>
      ['only', 'skip', 'todo'].map((mode) => `${base}${dot}${mode}('x', () => {});`),
    )) {
      expect(PARKED_TEST.test(parked)).toBe(true);
    }

    expect(PARKED_TEST.test(`it${dot}skipIf(true)('x', () => {});`)).toBe(false);
    expect(PARKED_TEST.test(`it${dot}runIf(true)('x', () => {});`)).toBe(false);
    expect(parkedTests()).toEqual([]);
  });

  it('has no runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>;

    expect(pkg['dependencies']).toBeUndefined();
    expect(pkg['peerDependencies']).toBeUndefined();
    expect(pkg['optionalDependencies']).toBeUndefined();
  });

  it('declares no enums, loads no modules around the import scan, uses no Math.random', () => {
    expect(syntaxViolations()).toEqual([]);
  });

  it('ships only ESM through the exports map', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>;

    expect(pkg['type']).toBe('module');
    expect(pkg['main']).toBeUndefined();
    expect(pkg['exports']).toMatchObject({ '.': { types: './dist/index.d.ts', default: './dist/index.js' } });
  });

  it('exports nothing tagged @internal from the package root, and opens no other module of dist/', () => {
    // @internal helpers (runStage, sleepPause, ...) are exported between
    // modules and so appear in dist/**/*.d.ts; they stay private only
    // while the package root does not re-export them and the exports map
    // opens no path into dist/ but the entry.
    const internal = sourceFiles(srcDir).flatMap((file) =>
      internalExports(parse(file)).map((name) => `${relative(root, file)}: ${name}`),
    );
    const rootNames = new Set(namedExports(parse(join(srcDir, 'index.ts'))));
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { exports: Record<string, unknown> };

    expect(internal.length).toBeGreaterThan(0);
    expect(internal.filter((item) => rootNames.has(item.slice(item.indexOf(': ') + 2)))).toEqual([]);
    expect(
      Object.entries(pkg.exports).filter(([key, target]) => key !== '.' && JSON.stringify(target).includes('dist')),
    ).toEqual([]);
  });

  it('the @internal check sees tagged exports and the names the entry re-exports', () => {
    const file = ts.createSourceFile(
      'x.ts',
      [
        '/** Shared. @internal */',
        'export function a(): void {}',
        '/** @internal */',
        'export const b = 1, c = 2;',
        '/** @internal */',
        'export class D {}',
        '/** Public. */',
        'export class E {}',
        '/** @internal */',
        'function f(): void {}',
        '/** @internal */',
        'export type G = string;',
        "export { H, type I } from './h.js';",
        "export * from './j.js';",
      ].join('\n'),
      ts.ScriptTarget.Latest,
      true,
    );

    expect(internalExports(file)).toEqual(['a', 'b', 'c', 'D', 'G']);
    expect(namedExports(file)).toEqual(['H', 'I']);
  });

  it('contracts are interfaces', () => {
    const files = folderFiles('contracts');

    expect(files.length).toBeGreaterThan(0);
    expect(
      files.flatMap((file) => runtimeExports(parse(file)).map((kind) => `${relative(root, file)}: ${kind}`)),
    ).toEqual([]);
  });

  it('the enums folder holds only enums, each named after its file', () => {
    const files = folderFiles('enums');

    expect(files.length).toBeGreaterThan(0);
    expect(
      files.filter((file) => {
        const shapes = enumShapes(parse(file));

        return shapes.length !== 1 || shapes[0] !== pascalName(file);
      }),
    ).toEqual([]);
  });

  it('enums live only in the enums folder', () => {
    const outside = sourceFiles(srcDir).filter((file) => !file.startsWith(join(srcDir, 'enums/')));

    expect(outside.filter((file) => enumShapes(parse(file)).length > 0).map((file) => relative(root, file))).toEqual(
      [],
    );
  });

  it('src/ has no import cycles', () => {
    expect(srcImportGraph().size).toBeGreaterThan(0);
    expect(importCycles(srcImportGraph())).toEqual([]);
  });

  it('the cycle check finds cycles through runtime imports only', () => {
    const file = ts.createSourceFile(
      'x.ts',
      [
        "import { a } from './a.js';",
        "import type { B } from './b.js';",
        "import { type C } from './c.js';",
        "import d, { type D } from './d.js';",
        "import './e.js';",
        "export { f } from './f.js';",
        "export type { G } from './g.js';",
        "export * from './h.js';",
      ].join('\n'),
      ts.ScriptTarget.Latest,
      true,
    );

    expect(runtimeImports(file)).toEqual(['./a.js', './d.js', './e.js', './f.js', './h.js']);
    expect(
      importCycles(
        new Map([
          ['b', ['c']],
          ['a', ['b']],
          ['c', ['a', 'd']],
          ['d', ['d']],
          ['e', ['a']],
        ]),
      ),
    ).toEqual(['a -> b -> c -> a', 'd -> d']);
  });

  it('only the server layers load the HTTP modules, and each outer layer is loaded only from outside the core', () => {
    expect(layerViolations()).toEqual([]);
  });

  it('the layer check sees HTTP modules and the middleware from outside', () => {
    expect(layerViolation('actions/ban-ip.ts', 'node:http')).toBe('HTTP module outside src/middleware/');
    expect(layerViolation('firewall.ts', 'https')).toBe('HTTP module outside src/middleware/');
    expect(layerViolation('actions/ban-ip.ts', '../middleware/shield.js')).toBe(
      'src/middleware/ imported from outside it',
    );
    expect(layerViolation('captcha/raster/png.ts', '../../middleware/pages.js')).toBe(
      'src/middleware/ imported from outside it',
    );
    expect(layerViolation('middleware/shield.ts', 'node:http')).toBeNull();
    expect(layerViolation('middleware/shield.ts', './pages.js')).toBeNull();
    expect(layerViolation('index.ts', './middleware/shield.js')).toBeNull();
    expect(layerViolation('actions/ban-ip.ts', '../firewall.js')).toBeNull();
    expect(layerViolation('actions/ban-ip.ts', 'node:crypto')).toBeNull();
    expect(layerViolation('panel/panel.ts', 'node:http')).toBeNull();
    expect(layerViolation('panel/shell.ts', '../middleware/pages.js')).toBeNull();
    expect(layerViolation('cli/admin.ts', '../panel/accounts.js')).toBeNull();
    expect(layerViolation('index.ts', './panel/panel.js')).toBeNull();
    expect(layerViolation('cli/admin.ts', 'node:http')).toBe('HTTP module outside src/middleware/');
    expect(layerViolation('cli/admin.ts', '../middleware/request.js')).toBe('src/middleware/ imported from outside it');
    expect(layerViolation('contracts/clock.ts', '../panel/account.js')).toBe('src/panel/ imported from outside it');
    expect(layerViolation('middleware/shield.ts', '../panel/panel.js')).toBe('src/panel/ imported from outside it');
    expect(layerViolation('index.ts', './cli/main.js')).toBe('src/cli/ imported from outside it');
    expect(layerViolation('index.ts', './cli/shieldon-cli.js')).toBeNull();
    expect(layerViolation('config/shieldon.ts', '../panel/panel.js')).toBeNull();
    expect(layerViolation('config/shieldon.ts', '../middleware/shield.js')).toBeNull();
    expect(layerViolation('cli/admin.ts', '../config/shieldon.js')).toBeNull();
    expect(layerViolation('config/shieldon.ts', 'node:http')).toBe('HTTP module outside src/middleware/');
    expect(layerViolation('config/shieldon.ts', '../cli/main.js')).toBe('src/cli/ imported from outside it');
    expect(layerViolation('panel/panel.ts', '../config/shieldon.js')).toBe('src/config/ imported from outside it');
    expect(layerViolation('firewall.ts', './config/shieldon.js')).toBe('src/config/ imported from outside it');
    expect(layerViolation('panel/panel.ts', '../cli/main.js')).toBe('src/cli/ imported from outside it');
  });

  it('actions are classes with a run() method, one per file and named after it', () => {
    const files = folderFiles('actions');

    expect(files.length).toBeGreaterThan(0);
    expect(
      files.flatMap((file) => {
        const why = actionShape(parse(file));

        return why === null ? [] : [`${relative(root, file)}: ${why}`];
      }),
    ).toEqual([]);
  });

  it('the action check sees a missing, misnamed or runless class', () => {
    const shape = (source: string): string | null =>
      actionShape(ts.createSourceFile('src/actions/ban-ip.ts', source, ts.ScriptTarget.Latest, true));

    expect(shape('export class BanIp { async run(): Promise<void> {} }')).toBeNull();
    expect(shape('export class BanIp { run(): void {} }\nexport function expiry(): null { return null; }')).toBeNull();
    expect(shape('export function banIp(): void {}')).toBe('0 exported classes');
    expect(shape('export class BanIp { run(): void {} }\nexport class Other {}')).toBe('2 exported classes');
    expect(shape('export class Ban { run(): void {} }')).toBe('class Ban not named after its file');
    expect(shape('export class BanIp { private run(): void {} }')).toBe('BanIp has no public run()');
    expect(shape('export class BanIp { static run(): void {} }')).toBe('BanIp has no public run()');
    expect(shape('export class BanIp { invoke(): void {} }')).toBe('BanIp has no public run()');
  });

  it('src/ has no debugging leftovers', () => {
    expect(
      sourceFiles(srcDir).flatMap((file) => leftovers(parse(file)).map((found) => `${relative(root, file)}: ${found}`)),
    ).toEqual([]);
  });

  it('the leftover check sees console calls and debugger statements, not their names in text', () => {
    const file = ts.createSourceFile(
      'x.ts',
      [
        "console.log('x');",
        'function f(): void { debugger; }',
        "const text = 'console.log debugger'; // console.error()",
        'const c = { console: 1 }.console;',
      ].join('\n'),
      ts.ScriptTarget.Latest,
      true,
    );

    expect(leftovers(file)).toEqual(['console.log', 'debugger']);
  });

  it('events are readonly value objects', () => {
    expect(folderFiles('events').flatMap((file) => mutableProperties(parse(file)))).toEqual([]);
  });

  it('the AST checks see what they look for', () => {
    const file = ts.createSourceFile(
      'x.ts',
      [
        'export const Foo = { A: 1 } as const;',
        'export type Foo = (typeof Foo)[keyof typeof Foo];',
        'export interface Bar { x: number }',
        'export class Baz { y = 1; readonly z = 2; static w = 3; constructor(public q: number, readonly r: number, s: number) {} }',
        'export function qux(): void {}',
        'const hidden = 1;',
        'export { hidden };',
        "export * from './elsewhere.js';",
        "export type { T } from './types.js';",
        "export { type U } from './types.js';",
        'export default hidden;',
      ].join('\n'),
      ts.ScriptTarget.Latest,
      true,
    );

    expect(enumShapes(file)).toEqual(['Foo']);
    expect(runtimeExports(file)).toEqual([
      'FirstStatement',
      'ClassDeclaration',
      'FunctionDeclaration',
      'ExportDeclaration',
      'ExportDeclaration',
      'ExportAssignment',
    ]);
    expect(mutableProperties(file)).toEqual(['Baz.y', 'Baz.q']);
    expect(pascalName('src/enums/access-resource.ts')).toBe('AccessResource');
  });
});

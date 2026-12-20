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
});

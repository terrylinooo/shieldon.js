/**
 * The names of the vitest tests of a source file, read with the
 * TypeScript parser, so a name that only appears in a comment or in some
 * other string does not count as a ported test.
 */
import ts from 'typescript';

/** The functions that declare a test. */
const TEST_FUNCTIONS = new Set(['it', 'test']);

/** The modifiers a test may carry: `it.each(table)(...)`, `it.skipIf(condition)(...)`. */
const MODIFIERS = new Set([
  'each',
  'for',
  'only',
  'skip',
  'todo',
  'fails',
  'concurrent',
  'sequential',
  'skipIf',
  'runIf',
]);

/** Whether `callee` is `it`, `test`, or one of them with modifiers (`it.fails`, `it.each(table)`). */
function isTestCallee(callee: ts.Expression): boolean {
  if (ts.isIdentifier(callee)) {
    return TEST_FUNCTIONS.has(callee.text);
  }

  if (ts.isPropertyAccessExpression(callee)) {
    return MODIFIERS.has(callee.name.text) && isTestCallee(callee.expression);
  }

  if (ts.isCallExpression(callee)) {
    return isTestCallee(callee.expression);
  }

  return false;
}

/**
 * The first string argument of every `it(...)`, `test(...)` and
 * `it.each(table)(...)` call. A name of a table test is also given
 * without its format placeholders (" (%s)", " (%j, %j)", " %s"), as the Pest test it
 * ports carries no such suffix.
 */
export function vitestNames(source: string): string[] {
  const file = ts.createSourceFile('test.ts', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const names: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isTestCallee(node.expression)) {
      const first = node.arguments[0];

      if (first !== undefined && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) {
        names.push(first.text);

        const bare = first.text
          .replace(/\s*\(\s*%[sdifjo#%$](?:\s*,\s*%[sdifjo#%$])*\s*\)/g, '')
          .replace(/\s*%[sdifjo#%$]/g, '')
          .trim();

        if (bare !== first.text) {
          names.push(bare);
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(file);

  return names;
}

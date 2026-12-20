/**
 * Reading the column values drivers return, which differ by driver (a
 * BIGINT is a number in node:sqlite and mysql2, a string in pg).
 *
 * @internal Not exported from the package root.
 */

const NUMERIC = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s*$/;

/** PHP `is_scalar($v) ? (string) $v : ''`. */
export function text(value: unknown): string {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
    case 'bigint':
      return String(value);
    case 'boolean':
      return value ? '1' : '';
    default:
      return '';
  }
}

/** PHP `is_numeric($v) ? (int) $v : 0`. */
export function int(value: unknown): number {
  if (typeof value === 'bigint') {
    return Number(value);
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.trunc(value) : 0;
  }

  return typeof value === 'string' && NUMERIC.test(value) ? Math.trunc(Number(value)) : 0;
}

/** null stays null, anything else int(). */
export function nullableInt(value: unknown): number | null {
  return value === null || value === undefined ? null : int(value);
}

/**
 * The case of an enum a stored value names (PHP `Foo::from()`).
 *
 * @throws {RangeError} when it names none, as PHP's ValueError.
 */
export function enumFrom<const E extends Readonly<Record<string, string>>>(
  enumObject: E,
  name: string,
  value: unknown,
): E[keyof E] {
  const found = Object.values(enumObject).find((candidate) => candidate === value);

  if (found === undefined) {
    throw new RangeError(`"${text(value)}" is not a valid backing value for enum ${name}`);
  }

  return found as E[keyof E];
}

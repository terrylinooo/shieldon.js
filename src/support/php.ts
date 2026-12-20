/**
 * PHP string and type semantics the port has to reproduce byte for byte,
 * where JavaScript's own functions differ: trim() strips only ASCII
 * whitespace and NUL, strtolower() and strtoupper() touch only ASCII
 * letters (PHP 8.2), rawurlencode() follows RFC 3986.
 *
 * @internal Not exported from the package root.
 */

/** The characters PHP's trim(), ltrim() and rtrim() strip by default. */
const PHP_WHITESPACE = ' \t\n\r\0\x0B';

/** PHP ltrim(). */
export function ltrim(text: string, characters: string = PHP_WHITESPACE): string {
  let start = 0;

  while (start < text.length && characters.includes(text.charAt(start))) {
    start++;
  }

  return text.slice(start);
}

/** PHP rtrim(). */
export function rtrim(text: string, characters: string = PHP_WHITESPACE): string {
  let end = text.length;

  while (end > 0 && characters.includes(text.charAt(end - 1))) {
    end--;
  }

  return text.slice(0, end);
}

/** PHP trim(). */
export function trim(text: string, characters: string = PHP_WHITESPACE): string {
  return rtrim(ltrim(text, characters), characters);
}

/** PHP 8.2 strtolower(): ASCII letters only, whatever the locale. */
export function asciiLower(text: string): string {
  return text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

/** PHP 8.2 strtoupper(): ASCII letters only, whatever the locale. */
export function asciiUpper(text: string): string {
  return text.replace(/[a-z]+/g, (letters) => letters.toUpperCase());
}

/**
 * PHP rawurlencode(): every UTF-8 byte but `A-Z a-z 0-9 - _ . ~`
 * percent-encoded (RFC 3986). A lone UTF-16 surrogate, which has no UTF-8
 * form, is encoded as U+FFFD (`%EF%BF%BD`) rather than thrown on.
 */
export function rawUrlEncode(text: string): string {
  let encoded = '';

  for (const byte of new TextEncoder().encode(text)) {
    const character = String.fromCharCode(byte);
    encoded += /^[A-Za-z0-9\-_.~]$/.test(character)
      ? character
      : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }

  return encoded;
}

/**
 * The PHP get_debug_type() name of a JavaScript value, for error messages
 * that say what was given: "int", "float", "bool", "null", "string",
 * "array" (an array or a plain object, as JSON decodes to), "Closure", or
 * the class name.
 */
export function debugType(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }

  switch (typeof value) {
    case 'number':
      return Number.isInteger(value) ? 'int' : 'float';
    case 'bigint':
      return 'int';
    case 'boolean':
      return 'bool';
    case 'string':
      return 'string';
    case 'function':
      return 'Closure';
    case 'symbol':
      return 'symbol';
    default:
      break;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  if (Array.isArray(value) || prototype === Object.prototype || prototype === null) {
    return 'array';
  }

  return (value as { constructor: { name: string } }).constructor.name;
}

/**
 * Throws PHP's TypeError for a number that a PHP `int` parameter would
 * refuse: a float, NaN, an infinity, or an integer beyond 2^53.
 */
export function assertInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${name} must be an integer, ${String(value)} given.`);
  }
}

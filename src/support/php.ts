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

/**
 * PHP strtr() with an array of pairs: one pass over `text`, replacing at
 * each position the longest key that starts there; empty keys are ignored
 * and a replacement is never searched again.
 */
export function strtr(text: string, pairs: ReadonlyMap<string, string>): string {
  const keys = [...pairs.keys()].filter((key) => key !== '').sort((a, b) => b.length - a.length);
  let result = '';
  let i = 0;

  while (i < text.length) {
    const key = keys.find((candidate) => text.startsWith(candidate, i));

    if (key === undefined) {
      result += text.charAt(i);
      i++;
    } else {
      result += pairs.get(key) ?? '';
      i += key.length;
    }
  }

  return result;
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
 * PHP urlencode() (http_build_query() with PHP_QUERY_RFC1738): every
 * UTF-8 byte but `A-Z a-z 0-9 - _ .` percent-encoded, a space as "+". A
 * lone UTF-16 surrogate is encoded as U+FFFD, as in rawUrlEncode().
 */
export function urlEncode(text: string): string {
  return rawUrlEncode(text).replaceAll('~', '%7E').replaceAll('%20', '+');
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

/** Refuses bytes that are not UTF-8, and keeps a leading BOM. */
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * Bytes to be read as JSON, as text, or null when they are not UTF-8:
 * PHP's json_decode() refuses such a string (JSON_ERROR_UTF8), where a
 * lenient decode would turn the bad bytes into U+FFFD and parse. A
 * leading BOM is kept, so JSON.parse() refuses it as json_decode() does.
 */
export function jsonText(bytes: Uint8Array): string | null {
  try {
    return STRICT_UTF8.decode(bytes);
  } catch {
    return null;
  }
}

/** Keeps a leading BOM: rawurldecode() returns its bytes, it does not strip them. */
const UTF8 = new TextDecoder('utf-8', { ignoreBOM: true });

/**
 * PHP rawurldecode(): every `%XX` (two hex digits) becomes its byte, and
 * anything else (a lone "%", "+") stays. The bytes are read back as
 * UTF-8; a sequence that is not UTF-8 becomes U+FFFD, since a JavaScript
 * string cannot hold raw bytes.
 */
export function rawUrlDecode(text: string): string {
  if (!text.includes('%')) {
    return text;
  }

  const source = new TextEncoder().encode(text);
  const bytes = new Uint8Array(source.length);
  let length = 0;

  for (let i = 0; i < source.length; i++) {
    const byte = source[i] ?? 0;
    const hex = byte === 0x25 ? String.fromCharCode(source[i + 1] ?? 0, source[i + 2] ?? 0) : '';

    if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes[length++] = Number.parseInt(hex, 16);
      i += 2;
    } else {
      bytes[length++] = byte;
    }
  }

  return UTF8.decode(bytes.subarray(0, length));
}

/** PHP 8.2 stripos() !== false: whether `needle` is in `haystack`, ASCII letters compared without case. */
export function containsIgnoringCase(haystack: string, needle: string): boolean {
  return asciiLower(haystack).includes(asciiLower(needle));
}

/** PHP strcspn() as substr()'s length: the text before the first of `characters`. */
export function beforeAny(text: string, characters: string): string {
  let end = 0;

  while (end < text.length && !characters.includes(text.charAt(end))) {
    end++;
  }

  return text.slice(0, end);
}

/** PHP strlen(): the length in bytes of the UTF-8 text. */
export function byteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

/**
 * Whether a value is what PHP would decode a JSON array or object into
 * (an `array`): a JavaScript array or a plain object.
 */
export function isPhpArray(value: unknown): value is Readonly<Record<string, unknown>> | readonly unknown[] {
  if (Array.isArray(value)) {
    return true;
  }

  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

/** The values of a PHP array (a JavaScript array or plain object), or none for anything else. */
export function phpValues(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) {
    return value as unknown[];
  }

  return isPhpArray(value) ? Object.values(value) : [];
}

/** `$value[$key] ?? null` on a PHP array: an own key of an object or an array, or undefined. */
export function phpGet(value: unknown, key: string): unknown {
  return isPhpArray(value) && Object.hasOwn(value, key) ? (value as Readonly<Record<string, unknown>>)[key] : undefined;
}

/**
 * The values of a PHP list (array_is_list()) as JSON decodes one: a
 * JavaScript array, or an object whose keys are "0", "1", ... in order
 * (an empty object included); null for anything else.
 */
export function phpList(value: unknown): readonly unknown[] | null {
  if (Array.isArray(value)) {
    return value as unknown[];
  }

  if (!isPhpArray(value)) {
    return null;
  }

  const keys = Object.keys(value);

  return keys.every((key, index) => key === String(index)) ? Object.values(value) : null;
}

const PHP_INT_MAX = 2n ** 63n - 1n;
const PHP_INT_MIN = -(2n ** 63n);

/** Whether PHP keys an array by the integer for `key` ("123", "-4"), not by the string. */
export function isPhpIntKey(key: string): boolean {
  return /^(?:0|-?[1-9][0-9]*)$/.test(key) && BigInt(key) >= PHP_INT_MIN && BigInt(key) <= PHP_INT_MAX;
}

/** PHP strcmp() order, the order of sort($a, SORT_STRING): byte by byte of the UTF-8 text. */
export function byteOrder(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

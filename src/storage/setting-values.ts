import { InvalidArgumentError } from '../errors.js';
import { debugType, isPhpArray, phpValues } from '../support/php.js';

const KEY = /^[A-Za-z][A-Za-z0-9_.-]{0,190}$/;

const MAX_DEPTH = 32;

/** A lone UTF-16 surrogate, which has no UTF-8 form (PHP: invalid UTF-8). */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** get_debug_type() of a value, with the JavaScript values PHP does not have named as such. */
function typeName(value: unknown): string {
  return value === undefined ? 'undefined' : typeof value === 'bigint' ? 'bigint' : debugType(value);
}

/** How deeply arrays and objects nest in a decoded value: 0 for a scalar. */
function depthOf(value: unknown): number {
  return isPhpArray(value) ? 1 + Math.max(0, ...phpValues(value).map(depthOf)) : 0;
}

/**
 * Validation and encoding shared by the SettingsRepository implementations.
 *
 * Values are stored as JSON (as PHP writes it: slashes and Unicode
 * unescaped), and arrays and plain objects read back as arrays and plain
 * objects. A number reads back as a number: JavaScript has no separate
 * float type (PORTING.md, deviation #20).
 *
 * Public API for store implementations (Shieldon's own and third-party
 * ones), covered by semantic versioning.
 */
export class SettingValues {
  /**
   * @throws {InvalidArgumentError} when the key is not valid.
   */
  static assertKey(key: unknown): string {
    if (typeof key !== 'string' || !KEY.test(key)) {
      throw new InvalidArgumentError(
        `A setting key must be a letter followed by up to 190 of [A-Za-z0-9_.-], ${
          typeof key === 'string' ? `"${key}"` : typeName(key)
        } given.`,
      );
    }

    return key;
  }

  /**
   * Validate every key and value of a put() call.
   *
   * @returns The JSON of each value, by key.
   * @throws {InvalidArgumentError} when a key or a value is not valid.
   */
  static encodeAll(values: ReadonlyMap<string, unknown>): Map<string, string> {
    const encoded = new Map<string, string>();

    for (const [key, value] of values) {
      encoded.set(SettingValues.assertKey(key), SettingValues.encode(key, value));
    }

    return encoded;
  }

  /** The value of stored JSON, or null when it is not valid JSON or nests too deeply. */
  static decode(json: string): unknown {
    try {
      const value: unknown = JSON.parse(json);

      return depthOf(value) > MAX_DEPTH + 1 ? null : value;
    } catch {
      return null;
    }
  }

  private static encode(key: string, value: unknown): string {
    SettingValues.assertValue(key, value, 0);

    return JSON.stringify(value);
  }

  private static assertValue(key: string, value: unknown, depth: number): void {
    if (depth > MAX_DEPTH) {
      throw new InvalidArgumentError(`Setting "${key}" is nested too deeply.`);
    }

    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new InvalidArgumentError(`Setting "${key}" must be a finite number.`);
    }

    if (typeof value === 'string' && LONE_SURROGATE.test(value)) {
      throw new InvalidArgumentError(
        `Setting "${key}" cannot be stored: Malformed UTF-8 characters, possibly incorrectly encoded.`,
      );
    }

    if (isPhpArray(value)) {
      // Holes in an array read as undefined, which is refused below.
      const items = Array.isArray(value) ? Array.from(value as unknown[]) : Object.values(value);

      for (const item of items) {
        SettingValues.assertValue(key, item, depth + 1);
      }

      return;
    }

    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) {
      throw new InvalidArgumentError(`Setting "${key}" must be null, a scalar or an array, ${typeName(value)} given.`);
    }
  }
}

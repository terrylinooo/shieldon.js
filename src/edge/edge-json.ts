import { phpGet, phpList } from '../support/php.js';

/**
 * Reading and writing the JSON the edge providers speak.
 *
 * @internal Not exported from the package root.
 */
export class EdgeJson {
  /**
   * The value at `keys` in a decoded answer, or null (PHP: missing and
   * JSON null are the same).
   */
  static dig(json: unknown, ...keys: string[]): unknown {
    let value = json;

    for (const key of keys) {
      value = phpGet(value, key);

      if (value === undefined) {
        return null;
      }
    }

    return value ?? null;
  }

  /**
   * `value` as JSON, slashes unescaped (JSON.stringify never escapes them).
   *
   * @throws {TypeError} for a number that is not finite, which PHP's json_encode() refuses too.
   */
  static encode(value: unknown): string {
    return JSON.stringify(value, (_key, item: unknown) => {
      if (typeof item === 'number' && !Number.isFinite(item)) {
        throw new TypeError('A number that is not finite cannot be encoded as JSON.');
      }

      return item;
    });
  }

  /** The strings of a JSON list, or null when `value` is not a list of strings. */
  static strings(value: unknown): readonly string[] | null {
    const list = phpList(value);

    if (list === null) {
      return null;
    }

    return list.every((item): item is string => typeof item === 'string') ? list : null;
  }
}

import { SettingType } from '../enums/setting-type.js';
import { InvalidArgumentError } from '../errors.js';
import { IpRange } from '../net/ip-range.js';
import { SettingValues } from '../storage/setting-values.js';
import { asciiLower, byteLength, phpList, trim } from '../support/php.js';
import { InvalidSettingError } from './invalid-setting.js';

/** The bounds of a setting (PHP named arguments). */
export interface SettingOptions {
  /** The smallest integer allowed. */
  min?: number | null;
  /** The largest integer allowed. */
  max?: number | null;
  /** A regular expression every string must match (without the `g` or `y` flag). */
  pattern?: RegExp | null;
  /** The only strings allowed, when not empty; an admin panel offers them as options. */
  choices?: readonly string[];
}

const MAX_STRING = 2048;

const MAX_ITEMS = 10_000;

/** A service account's JSON key is a few kilobytes. */
const MAX_SECRET = 65_536;

/** What PHP's filter_var(FILTER_VALIDATE_BOOL) trims. */
const BOOL_TRIM = ' \t\r\v\n';

/** filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) on a string. */
function phpBool(value: string): boolean | null {
  const text = asciiLower(trim(value, BOOL_TRIM));

  if (['1', 'true', 'on', 'yes'].includes(text)) {
    return true;
  }

  return ['0', 'false', 'off', 'no', ''].includes(text) ? false : null;
}

/** PHP is_int(): a number without a fraction that an int holds exactly. */
function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/**
 * One editable setting: its key, its type and its bounds.
 *
 * normalize() turns a value from any source (a config file, an environment
 * string, a form) into the typed value, or refuses it, so a wrong value
 * fails where it is entered instead of weakening the firewall.
 */
export class Setting {
  readonly min: number | null;

  readonly max: number | null;

  readonly pattern: RegExp | null;

  readonly choices: readonly string[];

  /**
   * @throws {InvalidArgumentError} when the key is not a valid setting key, or a bound is not an integer.
   */
  constructor(
    readonly key: string,
    readonly type: SettingType,
    options: SettingOptions = {},
  ) {
    SettingValues.assertKey(key);
    this.min = options.min ?? null;
    this.max = options.max ?? null;

    for (const bound of [this.min, this.max]) {
      if (bound !== null && !isInt(bound)) {
        throw new InvalidArgumentError(`Setting "${key}" must have integer bounds.`);
      }
    }

    if (options.pattern?.global === true || options.pattern?.sticky === true) {
      throw new InvalidArgumentError(`Setting "${key}" needs a pattern without the g or y flag.`);
    }

    this.pattern = options.pattern ?? null;
    this.choices = Object.freeze([...(options.choices ?? [])]);
    Object.freeze(this);
  }

  /**
   * The typed value.
   *
   * @param name How error messages name the setting, such as "shieldon.filters.cookie.limit"; by default 'Setting "<key>"'.
   * @throws {InvalidSettingError} when the value does not fit the setting.
   */
  normalize(value: unknown, name: string | null = null): unknown {
    return new Normalizer(this, name ?? `Setting "${this.key}"`).typed(value);
  }
}

/** normalize() for one call: the setting and how its messages name it. */
class Normalizer {
  constructor(
    private readonly setting: Setting,
    private readonly name: string,
  ) {}

  typed(value: unknown): unknown {
    switch (this.setting.type) {
      case SettingType.Bool:
        return this.bool(value);
      case SettingType.Int:
        return this.int(value);
      case SettingType.NullableInt:
        return value === null ? null : this.int(value);
      case SettingType.String:
        return this.string(value);
      case SettingType.NullableString:
        return value === null || value === '' ? null : this.string(value);
      case SettingType.Strings:
        return this.strings(value);
      case SettingType.IpRanges:
        return this.ipRanges(value);
      case SettingType.Names:
        return this.names(value);
      case SettingType.Secret:
        return this.secret(value);
    }
  }

  private bool(value: unknown): boolean {
    const typed = typeof value === 'string' ? phpBool(value) : value;

    if (typeof typed !== 'boolean') {
      throw this.invalid('true or false');
    }

    return typed;
  }

  private int(value: unknown): number {
    let typed = value;

    if (typeof value === 'string' && /^-?\d{1,18}$/.test(value)) {
      const number = Number(value);

      // (int) "-0" is 0; a JavaScript number has a -0 of its own.
      typed = number === 0 ? 0 : number;
    }

    if (!isInt(typed)) {
      throw this.invalid(this.setting.type === SettingType.NullableInt ? 'an integer or null' : 'an integer');
    }

    const { min, max } = this.setting;

    if ((min !== null && typed < min) || (max !== null && typed > max)) {
      throw new InvalidSettingError(`${this.name} must be ${this.range()}, ${String(typed)} given.`, this.setting.key);
    }

    return typed;
  }

  private string(value: unknown): string {
    if (typeof value !== 'string' || byteLength(value) > MAX_STRING) {
      throw this.invalid(`a string of at most ${String(MAX_STRING)} bytes`);
    }

    const { pattern, choices } = this.setting;

    if ((pattern !== null && !pattern.test(value)) || (choices.length > 0 && !choices.includes(value))) {
      throw new InvalidSettingError(`${this.name} does not accept "${value}".`, this.setting.key);
    }

    return value;
  }

  private strings(value: unknown): string[] {
    const list = phpList(value);

    if (list === null || list.length > MAX_ITEMS) {
      throw this.invalid('a list of strings');
    }

    return list.map((item) => this.string(item));
  }

  private ipRanges(value: unknown): string[] {
    const ranges = this.strings(value);

    for (const range of ranges) {
      try {
        IpRange.parse(range);
      } catch (error) {
        throw new InvalidSettingError(`${this.name}: ${(error as Error).message}`, this.setting.key, {
          cause: error,
        });
      }
    }

    return ranges;
  }

  private names(value: unknown): string[] {
    const items = value === null ? [] : typeof value === 'string' ? value.split(',') : phpList(value);

    if (items === null || items.length > MAX_ITEMS) {
      throw this.invalid('a list of names, or names separated by commas');
    }

    const names: string[] = [];

    for (const item of items) {
      if (typeof item !== 'string' || byteLength(item) > MAX_STRING) {
        throw this.invalid('a list of names, or names separated by commas');
      }

      const name = asciiLower(trim(item));

      if (name !== '' && !names.includes(name)) {
        names.push(name);
      }
    }

    const { choices } = this.setting;
    const unknown = choices.length === 0 ? [] : names.filter((name) => !choices.includes(name));

    if (unknown.length > 0) {
      throw new InvalidSettingError(`${this.name} does not accept "${unknown.join('", "')}".`, this.setting.key);
    }

    return names;
  }

  /** The message never quotes the value: it is a credential. */
  private secret(value: unknown): string | null {
    if (value === null || value === '') {
      return null;
    }

    if (typeof value !== 'string' || byteLength(value) > MAX_SECRET) {
      throw this.invalid(`a string of at most ${String(MAX_SECRET)} bytes, or null`);
    }

    return value;
  }

  private range(): string {
    const { min, max } = this.setting;

    if (min !== null && max !== null) {
      return `between ${String(min)} and ${String(max)}`;
    }

    return min !== null ? `at least ${String(min)}` : `at most ${String(max)}`;
  }

  private invalid(expected: string): InvalidSettingError {
    return new InvalidSettingError(`${this.name} must be ${expected}.`, this.setting.key);
  }
}

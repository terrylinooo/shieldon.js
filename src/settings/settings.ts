import { Secret } from '../alerts/secret.js';
import type { SecretBox } from '../contracts/secret-box.js';
import { InvalidArgumentError } from '../errors.js';
import { entriesOf } from '../support/entries.js';
import { isPhpArray, phpList } from '../support/php.js';
import type { SettingsSchema } from './settings-schema.js';
import { UnreadableSecretError } from './unreadable-secret.js';

/** The static configuration, nested by key segment (`{ rules: { ip: { allow: [...] } } }`). */
export type SettingsTree = Readonly<Record<string, unknown>>;

/**
 * A copy of the plain objects and arrays of a tree, frozen, so the
 * settings never change under their reader, nor the caller's
 * configuration under them. Other values (class references, instances)
 * are kept as they are.
 */
function copyTree(value: unknown): unknown {
  if (Array.isArray(value)) {
    return Object.freeze((value as unknown[]).map(copyTree));
  }

  if (isPhpArray(value)) {
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyTree(item)])));
  }

  return value;
}

/** Follows a dotted key through nested plain objects and arrays. */
function find(values: unknown, key: string): { found: true; value: unknown } | { found: false } {
  let current = values;

  for (const segment of key.split('.')) {
    if (!isPhpArray(current) || !Object.hasOwn(current, segment)) {
      return { found: false };
    }

    current = (current as Readonly<Record<string, unknown>>)[segment];
  }

  return { found: true, value: current };
}

/** A copy of `values` with `value` under the dotted key, the objects on the way copied too. */
function put(values: SettingsTree, key: string, value: unknown): SettingsTree {
  const [first = '', ...rest] = key.split('.');

  if (rest.length === 0) {
    return Object.freeze({ ...values, [first]: value });
  }

  const inner = values[first];

  return Object.freeze({
    ...values,
    [first]: put(isPhpArray(inner) ? Object.fromEntries(Object.entries(inner)) : {}, rest.join('.'), value),
  });
}

/**
 * The settings in force: the static configuration with the stored
 * settings (SettingsRepository) layered over it, typed and validated.
 *
 * Every key of the schema holds a value of its type, whether it came from
 * the static configuration (where an environment string such as "60" is
 * read as 60) or from the store. Keys outside the schema are taken from
 * the static configuration as they are. Stored keys the schema does not
 * know, left by an older version or another app, are ignored.
 *
 * A stored value that fails its setting is refused with an error rather
 * than skipped: UpdateSettings never stores one, so it means the store
 * was edited by hand, and falling back silently could weaken the firewall
 * without anyone noticing.
 */
export class Settings {
  private constructor(
    private readonly values: SettingsTree,
    private readonly stored: ReadonlySet<string>,
    private readonly prefix: string,
  ) {
    Object.freeze(this);
  }

  /**
   * @param staticValues The static configuration, nested (`{ rules: { ip: { ... } } }`).
   * @param stored Stored settings by dotted key (SettingsRepository.all()).
   * @param prefix Put before keys in error messages, such as "shieldon.".
   * @throws {InvalidArgumentError} when a value does not fit its setting (an InvalidSettingError).
   */
  static resolve(
    staticValues: SettingsTree,
    stored: ReadonlyMap<string, unknown> | Readonly<Record<string, unknown>>,
    schema: SettingsSchema,
    prefix = '',
  ): Settings {
    const storedMap = new Map(entriesOf(stored));
    let values = copyTree(staticValues) as SettingsTree;
    const applied = new Set<string>();

    for (const [key, setting] of schema.all()) {
      const name = prefix === '' ? null : `${prefix}${key}`;

      if (storedMap.has(key)) {
        values = put(
          values,
          key,
          copyTree(setting.normalize(storedMap.get(key), name === null ? null : `${name} (stored)`)),
        );
        applied.add(key);
        continue;
      }

      const found = find(staticValues, key);

      if (found.found) {
        values = put(values, key, copyTree(setting.normalize(found.value, name)));
      }
    }

    const settings = new Settings(values, applied, prefix);
    schema.assertConsistent((key) => settings.get(key));

    return settings;
  }

  /** A setting by dotted key, or `defaultValue` when it is not set. */
  get(key: string, defaultValue: unknown = null): unknown {
    const found = find(this.values, key);

    return found.found ? found.value : defaultValue;
  }

  /**
   * The settings under a dotted key, for example "filters.frequency".
   *
   * @throws {InvalidArgumentError} when the key holds something other than an object or array.
   */
  section(key: string): Readonly<Record<string, unknown>> | readonly unknown[] {
    const value = this.get(key, {});

    if (!isPhpArray(value)) {
      throw this.invalid(key, 'an array');
    }

    return value;
  }

  /** Every setting, nested. */
  all(): SettingsTree {
    return this.values;
  }

  /** Whether the value of a key comes from the store rather than the static configuration. */
  isStored(key: string): boolean {
    return this.stored.has(key);
  }

  /**
   * A credential (`SettingType.Secret`): the static value as it is, or
   * the stored one opened by `box`, since UpdateSettings stores it
   * sealed. Null when it is not set.
   *
   * @throws {UnreadableSecretError} (rejects) when the stored value cannot be opened, or there is no `box` to open it.
   * @throws {InvalidArgumentError} (rejects) when the key holds something other than a string.
   */
  async secret(key: string, box: SecretBox | null): Promise<Secret | null> {
    const value = this.get(key);

    if (value === null) {
      return null;
    }

    if (typeof value !== 'string') {
      throw this.invalid(key, 'a string or null');
    }

    if (!this.isStored(key)) {
      return new Secret(value);
    }

    if (box === null) {
      throw UnreadableSecretError.noBox(key);
    }

    try {
      return new Secret(await box.open(value));
    } catch (error) {
      throw error instanceof UnreadableSecretError ? error.forKey(key) : error;
    }
  }

  /** @throws {InvalidArgumentError} when the value is not a boolean. */
  bool(key: string, defaultValue: boolean): boolean {
    const value = this.get(key, defaultValue);

    if (typeof value !== 'boolean') {
      throw this.invalid(key, 'true or false');
    }

    return value;
  }

  /** @throws {InvalidArgumentError} when the value is not an integer. */
  int(key: string, defaultValue: number): number {
    const value = this.get(key, defaultValue);

    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      throw this.invalid(key, 'an integer');
    }

    return value;
  }

  /** @throws {InvalidArgumentError} when the value is neither an integer nor null. */
  nullableInt(key: string, defaultValue: number | null = null): number | null {
    const value = this.get(key, defaultValue);

    if (value !== null && (typeof value !== 'number' || !Number.isSafeInteger(value))) {
      throw this.invalid(key, 'an integer or null');
    }

    return value;
  }

  /** @throws {InvalidArgumentError} when the value is not a list of strings. */
  strings(key: string): string[] {
    const list = phpList(this.get(key, []));

    if (!list?.every((item) => typeof item === 'string')) {
      throw this.invalid(key, 'a list of strings');
    }

    return [...list];
  }

  private invalid(key: string, expected: string): InvalidArgumentError {
    return new InvalidArgumentError(
      this.prefix === '' ? `Setting "${key}" must be ${expected}.` : `${this.prefix}${key} must be ${expected}.`,
    );
  }
}

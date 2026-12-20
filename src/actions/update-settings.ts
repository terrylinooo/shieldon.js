import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { SecretBox } from '../contracts/secret-box.js';
import type { SettingsRepository } from '../contracts/settings-repository.js';
import { SettingType } from '../enums/setting-type.js';
import { SettingsUpdated } from '../events/settings-updated.js';
import { InvalidSettingError } from '../settings/invalid-setting.js';
import { Settings, type SettingsTree } from '../settings/settings.js';
import type { SettingsSchema } from '../settings/settings-schema.js';
import { entriesOf } from '../support/entries.js';

/**
 * Called with the settings that would be in force and the keys changed,
 * before anything is written; throws (or rejects with) an
 * InvalidArgumentError to refuse them.
 */
export type SettingsCheck = (settings: Settings, changed: string[]) => void | Promise<void>;

/** What UpdateSettings works with besides the store and the schema (PHP named arguments). */
export interface UpdateSettingsOptions {
  /** The static configuration the stored settings are layered over, nested. */
  static?: SettingsTree;
  events?: EventDispatcherInterface | null;
  check?: SettingsCheck | null;
  /** Seals the credentials (`SettingType.Secret`); without one they are refused. */
  secrets?: SecretBox | null;
}

/**
 * An administrator changes settings at run time (a settings page).
 *
 * Only keys of the schema are accepted, each normalized to its type, and
 * the result is resolved over the static configuration before anything is
 * written, so a value that would break the firewall on the next request
 * (a range typed wrong, escalation windows the wrong way round) is refused
 * here instead. What only the application can tell, such as whether the
 * CAPTCHA driver named exists and has its keys, is left to `check`.
 * Forgetting a key brings its static value back.
 *
 * A credential (`SettingType.Secret`) is stored sealed by `secrets`, never
 * in clear: without a SecretBox it is refused. The settings returned and
 * given to `check` hold it sealed too; Settings.secret() opens it.
 */
export class UpdateSettings {
  private readonly staticValues: SettingsTree;

  private readonly events: EventDispatcherInterface | null;

  private readonly check: SettingsCheck | null;

  private readonly secrets: SecretBox | null;

  constructor(
    private readonly settings: SettingsRepository,
    private readonly schema: SettingsSchema,
    options: UpdateSettingsOptions = {},
  ) {
    this.staticValues = options.static ?? {};
    this.events = options.events ?? null;
    this.check = options.check ?? null;
    this.secrets = options.secrets ?? null;
    Object.freeze(this);
  }

  /**
   * Store `values` and forget `forget`, and return the settings now in force.
   *
   * @param values New values by dotted key.
   * @param forget Keys to remove from the store.
   * @throws {InvalidArgumentError} (rejects) when a key is not editable, a value does not fit, or the result is
   *   inconsistent (an InvalidSettingError naming the setting at fault when there is one), or `check` refuses the change.
   */
  async run(
    values: ReadonlyMap<string, unknown> | Readonly<Record<string, unknown>>,
    forget: readonly string[] = [],
  ): Promise<Settings> {
    const normalized = new Map<string, unknown>();

    for (const [key, value] of entriesOf(values)) {
      const setting = this.schema.setting(key);
      const typed = setting.normalize(value);

      normalized.set(
        key,
        setting.type === SettingType.Secret && typeof typed === 'string' ? await this.seal(key, typed) : typed,
      );
    }

    for (const key of forget) {
      this.schema.setting(key);

      if (normalized.has(key)) {
        throw new InvalidSettingError(`Setting "${key}" cannot be both stored and forgotten.`, key);
      }
    }

    const next = new Map(await this.settings.all());

    for (const [key, value] of normalized) {
      next.set(key, value);
    }

    for (const key of forget) {
      next.delete(key);
    }

    const resolved = Settings.resolve(this.staticValues, next, this.schema);

    if (normalized.size === 0 && forget.length === 0) {
      return resolved;
    }

    await this.check?.(resolved, [...new Set([...normalized.keys(), ...forget])]);

    if (normalized.size > 0) {
      await this.settings.put(normalized);
    }

    if (forget.length > 0) {
      await this.settings.forget(...forget);
    }

    await this.events?.dispatch(new SettingsUpdated([...normalized.keys()], forget));

    return resolved;
  }

  /**
   * @throws {InvalidSettingError} when there is no SecretBox to seal it with.
   */
  private async seal(key: string, secret: string): Promise<string> {
    if (this.secrets === null) {
      throw new InvalidSettingError(
        `Setting "${key}" is a secret and is stored only encrypted, which needs a SecretBox.`,
        key,
      );
    }

    return this.secrets.seal(secret);
  }
}

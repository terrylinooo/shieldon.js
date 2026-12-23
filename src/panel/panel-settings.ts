import type { SecretBox } from '../contracts/secret-box.js';
import { BuiltinStages } from '../pipeline/builtin-stages.js';
import { DefaultCatalogue } from '../probes/default-catalogue.js';
import type { Settings } from '../settings/settings.js';
import type { SettingsLoader } from '../settings/settings-loader.js';
import { SettingsSchema } from '../settings/settings-schema.js';

/** The CAPTCHA drivers this package ships, by the names the settings take. */
const CAPTCHA_DRIVERS = ['image', 'pow', 'slider', 'recaptcha', 'recaptcha_v3', 'turnstile'] as const;

/**
 * The run-time settings the panel shows (PHP `SettingsLoader` with
 * `SettingsController`'s catalogue), read with the firewall's own
 * SettingsLoader, so the panel and the firewall see the same settings,
 * and the credentials opened with the panel's secret box.
 *
 * @internal Not exported from the package root.
 */
export class PanelSettings {
  static readonly CAPTCHA_DRIVERS: readonly string[] = CAPTCHA_DRIVERS;

  /** The names `edge.drivers` is likely to take. */
  static readonly EDGE_DRIVERS: readonly string[] = Object.keys(SettingsSchema.EDGE_PROVIDERS);

  readonly schema: SettingsSchema;

  constructor(
    /** Reads the settings in force, as the firewall reads them. */
    readonly loader: SettingsLoader,
    /** Opens the stored credentials; null when there is no key to open them with (a stored one is then unreadable). */
    readonly secrets: SecretBox | null,
  ) {
    this.schema = loader.schema;
  }

  /**
   * The settings in force.
   *
   * @throws {InvalidArgumentError} (rejects) when a static or stored value does not fit its setting.
   */
  load(): Promise<Settings> {
    return this.loader.load();
  }

  /** The static configuration alone: what forgetting a stored value brings back. */
  defaults(): Settings {
    return this.loader.defaults();
  }

  /** A credential in force, opened; null when it is not set. */
  async secret(settings: Settings, key: string): Promise<string | null> {
    return (await settings.secret(key, this.secrets))?.reveal() ?? null;
  }

  /** The built-in stage whose option `key` is ("rule_list" for bans.*), by the prefixes each declares; null for none. */
  static stageOf(key: string): string | null {
    for (const stage of BuiltinStages.CLASSES) {
      const description = stage.describe();

      if (description.settings.some((prefix) => key.startsWith(prefix))) {
        return description.id;
      }
    }

    return null;
  }

  /**
   * The probe groups a setting can switch (PHP `ProbeSettings::groupChoices()`):
   * those on by default for `probes.disabled_groups`, those of
   * DefaultCatalogue.OFF for `probes.enabled_groups`, and any name it
   * holds that the catalogue lacks, so it can be unticked.
   */
  static groupChoices(settings: Settings, key: 'probes.disabled_groups' | 'probes.enabled_groups'): string[] {
    const off = key === 'probes.enabled_groups';
    const groups = Object.keys(DefaultCatalogue.GROUPS).filter((group) => DefaultCatalogue.OFF.includes(group) === off);

    return [...new Set([...groups, ...settings.strings(key)])];
  }
}

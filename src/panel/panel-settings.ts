import type { SecretBox } from '../contracts/secret-box.js';
import type { SettingsRepository } from '../contracts/settings-repository.js';
import { SettingType } from '../enums/setting-type.js';
import { BuiltinStages } from '../pipeline/builtin-stages.js';
import { DefaultCatalogue } from '../probes/default-catalogue.js';
import { Setting } from '../settings/setting.js';
import { Settings, type SettingsTree } from '../settings/settings.js';
import { SettingsSchema } from '../settings/settings-schema.js';
import { isPhpArray } from '../support/php.js';

/**
 * The values of the run-time settings when nothing is stored: those of
 * the PHP package's config/shieldon.php, which the contract's
 * `GET /api/settings` gives as each setting's `default`.
 */
const DEFAULTS: Readonly<Record<string, unknown>> = {
  'rules.ip.allow': [],
  'rules.ip.deny': [],
  'rules.ip.deny_all': false,
  'rules.trusted_bots.deny_impostors': true,
  'rules.user_agent.deny': ['Ahrefs', 'roger', 'moz.com', 'MJ12bot', 'findlinks', 'Semrush', 'domain', 'copyright', 'archive'],
  'rules.user_agent.deny_empty': false,
  'rules.header.require': [],
  'rules.rdns.deny': ['webcrawler.link'],
  'rules.rdns.require_hostname': false,
  'rules.rdns.require_forward_match': false,
  'filters.frequency.per_second': 5,
  'filters.frequency.per_minute': 60,
  'filters.frequency.per_hour': 1000,
  'filters.frequency.per_day': 5000,
  'filters.cookie.limit': 5,
  'filters.cookie.window': 3600,
  'filters.referer.limit': 10,
  'filters.referer.window': 3600,
  'filters.multi_session.limit': 5,
  'filters.multi_session.window': 3600,
  'filters.session_limit.limit': 1000,
  'filters.session_limit.period': 300,
  'bans.temporary_seconds': 3600,
  'bans.escalation.enabled': false,
  'bans.escalation.attempts': 10,
  'bans.escalation.within': 5,
  'bans.escalation.reset_after': 1800,
  'honeypot.ban_seconds': 86400,
  'honeypot.ban_cross_site': false,
  'probes.disabled_groups': [],
  'probes.enabled_groups': [],
  'probes.patterns': [],
  'probes.exceptions': [],
  'probes.ban_seconds': 86400,
  'probes.ban_after': 3,
  'probes.ban_window': 600,
  'probes.ban_cross_site': false,
  'captcha.driver': 'image',
  'pages.contact_url': null,
  'pages.show_reason': false,
  'logs.retention_days': 30,
  'notifications.events': ['ban_escalated', 'approval_requested'],
  'edge.drivers': [],
  'edge.dry_run': false,
  'edge.max_entries': 1000,
  'edge.never_block': [],
  'edge.skip_trusted_bots': true,
  'edge.sync_on_change': true,
  'edge.providers.aws.scope': 'REGIONAL',
  'edge.providers.google.location': 'global',
  'edge.providers.azure.policy_type': 'front_door',
  'edge.providers.azure.ipv6': false,
};

/** The events an alert can be sent for: Core's, and the approval requests of the PHP package's agents. */
const NOTIFICATION_EVENTS = [
  'ban_escalated',
  'temporary_ban',
  'manual_ban',
  'honeypot_ban',
  'probe_ban',
  'stage_ban',
  'approval_requested',
] as const;

/** The CAPTCHA drivers this package ships, by the names the settings take. */
const CAPTCHA_DRIVERS = ['image', 'pow', 'slider', 'recaptcha', 'recaptcha_v3', 'turnstile'] as const;

/** A copy of `tree` with `over` laid over it, object by object; any other value of `over` replaces. */
function merge(tree: Readonly<Record<string, unknown>>, over: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...tree };

  for (const [key, value] of Object.entries(over)) {
    const inner = merged[key];

    merged[key] =
      isPhpArray(value) && !Array.isArray(value) && isPhpArray(inner) && !Array.isArray(inner)
        ? merge(inner as Readonly<Record<string, unknown>>, value as Readonly<Record<string, unknown>>)
        : value;
  }

  return merged;
}

/** The dotted keys of DEFAULTS, nested. */
function nest(flat: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.entries(flat).reduce<Record<string, unknown>>((tree, [key, value]) => {
    const leaf = key
      .split('.')
      .reverse()
      .reduce<unknown>((inner, segment) => ({ [segment]: inner }), value) as Record<string, unknown>;

    return merge(tree, leaf);
  }, {});
}

/**
 * The run-time settings the panel shows (PHP `SettingsLoader` with
 * `SettingsController`'s catalogue): Core's SettingsSchema with the
 * alert for approval requests, the static configuration (the defaults of
 * the PHP package's config/shieldon.php, with the app's `staticSettings`
 * over them) and the stored settings over that.
 *
 * @internal Not exported from the package root.
 */
export class PanelSettings {
  /** The settings' values when nothing is stored and the app gives none, nested. */
  static readonly DEFAULTS: SettingsTree = Object.freeze(nest(DEFAULTS));

  static readonly CAPTCHA_DRIVERS: readonly string[] = CAPTCHA_DRIVERS;

  /** The names `edge.drivers` is likely to take. */
  static readonly EDGE_DRIVERS: readonly string[] = Object.keys(SettingsSchema.EDGE_PROVIDERS);

  readonly schema: SettingsSchema;

  /** The static configuration: DEFAULTS with the app's own over them. */
  readonly static: SettingsTree;

  constructor(
    private readonly repository: SettingsRepository,
    /** Opens the stored credentials. */
    readonly secrets: SecretBox,
    staticSettings: SettingsTree = {},
  ) {
    this.schema = SettingsSchema.defaults().with(
      new Setting('notifications.events', SettingType.Strings, { choices: NOTIFICATION_EVENTS }),
    );
    this.static = Object.freeze(merge(PanelSettings.DEFAULTS, staticSettings));
  }

  /**
   * The settings in force.
   *
   * @throws {InvalidArgumentError} (rejects) when a static or stored value does not fit its setting.
   */
  async load(): Promise<Settings> {
    return Settings.resolve(this.static, await this.repository.all(), this.schema);
  }

  /** The static configuration alone: what forgetting a stored value brings back. */
  defaults(): Settings {
    return Settings.resolve(this.static, {}, this.schema);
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

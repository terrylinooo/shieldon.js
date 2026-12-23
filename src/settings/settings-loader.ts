import type { SettingsRepository } from '../contracts/settings-repository.js';
import { SettingType } from '../enums/setting-type.js';
import { isPhpArray } from '../support/php.js';
import { Setting } from './setting.js';
import { Settings, type SettingsTree } from './settings.js';
import { SettingsSchema } from './settings-schema.js';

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
  'rules.user_agent.deny': [
    'Ahrefs',
    'roger',
    'moz.com',
    'MJ12bot',
    'findlinks',
    'Semrush',
    'domain',
    'copyright',
    'archive',
  ],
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

/** A copy of `tree` with `over` laid over it, object by object; any other value of `over` replaces. */
function merge(
  tree: Readonly<Record<string, unknown>>,
  over: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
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
 * The settings in force, read the same way by the firewall's pipeline
 * (ArrangedPipeline) and the admin panel (PHP `SettingsLoader`): Core's
 * SettingsSchema with the alert for approval requests, the static
 * configuration (the defaults of the PHP package's config/shieldon.php,
 * with the app's own static settings over them, object by object) and
 * the settings stored at run time over that.
 *
 * Nothing is cached here: each load() reads the store, so a change
 * stored by any process is in force on the next read. A store that
 * caches (one an app writes over a shared cache) is as fresh as its cache.
 */
export class SettingsLoader {
  /** The settings' values when nothing is stored and the app gives none, nested. */
  static readonly DEFAULTS: SettingsTree = Object.freeze(nest(DEFAULTS));

  readonly schema: SettingsSchema;

  /** The static configuration: DEFAULTS with the app's own over them. */
  readonly static: SettingsTree;

  constructor(
    /** Where the settings are stored at run time. */
    readonly repository: SettingsRepository,
    /** The app's static settings (the PHP package's config/shieldon.php), nested. */
    staticSettings: SettingsTree = {},
  ) {
    this.schema = SettingsSchema.defaults().with(
      new Setting('notifications.events', SettingType.Strings, { choices: NOTIFICATION_EVENTS }),
    );
    this.static = Object.freeze(merge(SettingsLoader.DEFAULTS, staticSettings));
    Object.freeze(this);
  }

  /** The stored settings as the store gives them, sorted by key. */
  stored(): Promise<ReadonlyMap<string, unknown>> {
    return this.repository.all();
  }

  /**
   * The settings in force with `stored` over the static configuration.
   *
   * @throws {InvalidArgumentError} when a static or stored value does not fit its setting.
   */
  resolve(stored: ReadonlyMap<string, unknown>): Settings {
    return Settings.resolve(this.static, stored, this.schema);
  }

  /**
   * The settings in force, read afresh.
   *
   * @throws {InvalidArgumentError} (rejects) when a static or stored value does not fit its setting.
   */
  async load(): Promise<Settings> {
    return this.resolve(await this.stored());
  }

  /** The static configuration alone: what forgetting a stored value brings back. */
  defaults(): Settings {
    return this.resolve(new Map());
  }
}

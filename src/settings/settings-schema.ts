import { BanIp } from '../actions/ban-ip.js';
import { PruneExpired } from '../actions/prune-expired.js';
import { SettingType } from '../enums/setting-type.js';
import { BanRequest } from '../inspection/ban-request.js';
import { StageDescription } from '../inspection/stage-description.js';
import { ProbeCatalogue } from '../probes/probe-catalogue.js';
import { ProbePattern } from '../probes/probe-pattern.js';
import { byKey } from '../support/entries.js';
import { InvalidSettingError } from './invalid-setting.js';
import { Setting } from './setting.js';

/**
 * PHP `/\S/` without the `u` flag: a character other than the ASCII
 * white space PCRE's `\s` matches (JavaScript's `\S` also refuses
 * Unicode spaces such as U+00A0).
 */
const NON_BLANK = /[^\t\n\v\f\r ]/;

/**
 * The fields of each built-in edge provider, under
 * `edge.providers.<provider>.<field>`, as EdgeProviders.fromSettings()
 * reads them (`<provider>_<field>`).
 */
const EDGE_PROVIDERS = Object.freeze({
  cloudflare: Object.freeze({
    api_token: SettingType.Secret,
    account_id: SettingType.NullableString,
    list_id: SettingType.NullableString,
  }),
  aws: Object.freeze({
    access_key_id: SettingType.NullableString,
    secret_access_key: SettingType.Secret,
    session_token: SettingType.Secret,
    region: SettingType.NullableString,
    scope: SettingType.NullableString,
    ipv4_set_name: SettingType.NullableString,
    ipv4_set_id: SettingType.NullableString,
    ipv6_set_name: SettingType.NullableString,
    ipv6_set_id: SettingType.NullableString,
  }),
  google: Object.freeze({
    credentials: SettingType.Secret,
    project_id: SettingType.NullableString,
    location: SettingType.NullableString,
    ipv4_group: SettingType.NullableString,
    ipv6_group: SettingType.NullableString,
  }),
  azure: Object.freeze({
    tenant_id: SettingType.NullableString,
    client_id: SettingType.NullableString,
    client_secret: SettingType.Secret,
    subscription_id: SettingType.NullableString,
    resource_group: SettingType.NullableString,
    policy_name: SettingType.NullableString,
    policy_type: SettingType.NullableString,
    match_variable: SettingType.NullableString,
    ipv6: SettingType.Bool,
  }),
});

/**
 * Which settings may be edited at run time (stored in a SettingsRepository,
 * for example from an admin panel), and what each accepts.
 *
 * Keys follow the layout of the static configuration, so a stored value
 * replaces the static one under the same key. Anything that names a class,
 * a connection, a file or a route stays static on purpose: a panel must
 * not be able to load code or move data. The edge firewalls' credentials
 * are the one kind of credential that may be stored (`SettingType.Secret`),
 * sealed, so an administrator can set up an edge without a deploy. Apps
 * can add their own settings with with().
 */
export class SettingsSchema {
  /** The fields of each built-in edge provider, by provider. */
  static readonly EDGE_PROVIDERS: Readonly<Record<string, Readonly<Record<string, SettingType>>>> = EDGE_PROVIDERS;

  /** The most bans pushed to one provider that may be set. */
  static readonly MAX_EDGE_ENTRIES = 1_000_000;

  private readonly settings: ReadonlyMap<string, Setting>;

  private readonly ordered: readonly (readonly [string, string])[];

  /**
   * @param ordered Pairs of integer keys where the first must not exceed the second.
   */
  constructor(settings: Iterable<Setting>, ordered: readonly (readonly [string, string])[] = []) {
    const byKeyMap = new Map<string, Setting>();

    for (const setting of settings) {
      byKeyMap.set(setting.key, setting);
    }

    this.settings = new Map([...byKeyMap].sort(byKey));
    this.ordered = Object.freeze(ordered.map(([lower, upper]) => Object.freeze([lower, upper] as const)));
    Object.freeze(this);
  }

  /** The settings Shieldon's own stages, pages and listeners read. */
  static defaults(): SettingsSchema {
    const positive = (key: string): Setting => new Setting(key, SettingType.Int, { min: 1 });
    const limit = (key: string): Setting => new Setting(key, SettingType.NullableInt, { min: 1 });
    const bool = (key: string): Setting => new Setting(key, SettingType.Bool);
    const fragments = (key: string): Setting => new Setting(key, SettingType.Strings, { pattern: NON_BLANK });

    return new SettingsSchema(
      [
        new Setting('rules.ip.allow', SettingType.IpRanges),
        new Setting('rules.ip.deny', SettingType.IpRanges),
        bool('rules.ip.deny_all'),
        bool('rules.trusted_bots.deny_impostors'),
        fragments('rules.user_agent.deny'),
        bool('rules.user_agent.deny_empty'),
        new Setting('rules.header.require', SettingType.Strings, { pattern: /^[A-Za-z0-9-]{1,64}$/ }),
        fragments('rules.rdns.deny'),
        bool('rules.rdns.require_hostname'),
        bool('rules.rdns.require_forward_match'),
        limit('filters.frequency.per_second'),
        limit('filters.frequency.per_minute'),
        limit('filters.frequency.per_hour'),
        limit('filters.frequency.per_day'),
        positive('filters.cookie.limit'),
        positive('filters.cookie.window'),
        positive('filters.referer.limit'),
        positive('filters.referer.window'),
        positive('filters.multi_session.limit'),
        positive('filters.multi_session.window'),
        positive('filters.session_limit.limit'),
        positive('filters.session_limit.period'),
        // How long a client that requests a decoy URL is banned; null or 0 for good.
        new Setting('honeypot.ban_seconds', SettingType.NullableInt, { min: 0, max: BanIp.MAX_SECONDS }),
        // Whether a browser's request made for another site bans too (Tripwire).
        bool('honeypot.ban_cross_site'),
        // The scanner probes (ProbeRule): the changes from the catalogue's
        // defaults, groups on by default switched off and groups of
        // DefaultCatalogue.OFF switched on (a name the catalogue lacks
        // changes nothing, so taking a group out of the configuration never
        // breaks the settings; a group it gains keeps its default), the
        // administrator's own patterns and exceptions, and the ban.
        new Setting('probes.disabled_groups', SettingType.Strings, { pattern: ProbeCatalogue.GROUP_NAME }),
        new Setting('probes.enabled_groups', SettingType.Strings, { pattern: ProbeCatalogue.GROUP_NAME }),
        new Setting('probes.patterns', SettingType.Strings, { pattern: ProbePattern.SYNTAX }),
        new Setting('probes.exceptions', SettingType.Strings, { pattern: ProbePattern.SYNTAX }),
        new Setting('probes.ban_seconds', SettingType.NullableInt, { min: 0, max: BanIp.MAX_SECONDS }),
        new Setting('probes.ban_after', SettingType.Int, { min: 1, max: BanRequest.MAX_AFTER }),
        new Setting('probes.ban_window', SettingType.Int, { min: 1, max: BanRequest.MAX_WITHIN }),
        bool('probes.ban_cross_site'),
        limit('bans.temporary_seconds'),
        bool('bans.escalation.enabled'),
        positive('bans.escalation.attempts'),
        positive('bans.escalation.within'),
        positive('bans.escalation.reset_after'),
        new Setting('captcha.driver', SettingType.String, { pattern: /^[a-z][a-z0-9_]{0,31}$/ }),
        // Not checked here: the pages leave a bad link out and log it, so
        // a typo never turns them into an error page.
        new Setting('pages.contact_url', SettingType.NullableString),
        bool('pages.show_reason'),
        new Setting('logs.retention_days', SettingType.NullableInt, { min: 1, max: PruneExpired.MAX_LOG_DAYS }),
        new Setting('notifications.events', SettingType.Strings, {
          choices: ['ban_escalated', 'temporary_ban', 'manual_ban', 'honeypot_ban', 'probe_ban', 'stage_ban'],
        }),
        // Not limited to the built-in drivers: the edge setup reports a
        // name it does not know, so a typo never fails a request.
        new Setting('edge.drivers', SettingType.Names),
        bool('edge.dry_run'),
        new Setting('edge.max_entries', SettingType.Int, { min: 1, max: SettingsSchema.MAX_EDGE_ENTRIES }),
        new Setting('edge.never_block', SettingType.IpRanges),
        bool('edge.skip_trusted_bots'),
        bool('edge.sync_on_change'),
        // The pipeline's order and the stages switched on or off against
        // the configuration (PipelineLayout), stored by a Rule components
        // page. An id only picks among the stages the configuration and
        // the panel offer: none is loaded by its name.
        new Setting('pipeline.order', SettingType.Strings, { pattern: StageDescription.ANY_ID }),
        new Setting('pipeline.enabled', SettingType.Strings, { pattern: StageDescription.ANY_ID }),
        new Setting('pipeline.disabled', SettingType.Strings, { pattern: StageDescription.ANY_ID }),
        ...SettingsSchema.edgeProviders(),
      ],
      [['bans.escalation.within', 'bans.escalation.reset_after']],
    );
  }

  /**
   * The fields of the edge providers. Their values are checked by the
   * drivers when they are built, not here, so a value the drivers read
   * loosely (a scope in lower case) keeps working.
   */
  private static edgeProviders(): Setting[] {
    return Object.entries(EDGE_PROVIDERS).flatMap(([provider, fields]) =>
      Object.entries(fields).map(([field, type]) => new Setting(`edge.providers.${provider}.${field}`, type)),
    );
  }

  /** This schema with more settings, replacing any with the same key. */
  with(...settings: Setting[]): SettingsSchema {
    return new SettingsSchema([...this.settings.values(), ...settings], this.ordered);
  }

  has(key: string): boolean {
    return this.settings.has(key);
  }

  /**
   * @throws {InvalidSettingError} when the key is not an editable setting; it has no key, as there is no such setting.
   */
  setting(key: string): Setting {
    const setting = this.settings.get(key);

    if (setting === undefined) {
      throw new InvalidSettingError(`"${key}" is not a setting that can be changed at run time.`);
    }

    return setting;
  }

  /** Every setting by key, sorted by key. */
  all(): ReadonlyMap<string, Setting> {
    return this.settings;
  }

  /**
   * Check the rules that span several settings.
   *
   * @param value Reads the resolved value of a key.
   * @throws {InvalidSettingError} when a rule is broken, keyed by the lower setting.
   */
  assertConsistent(value: (key: string) => unknown): void {
    for (const [lower, upper] of this.ordered) {
      const low = value(lower);
      const high = value(upper);

      if (typeof low === 'number' && typeof high === 'number' && low > high) {
        throw new InvalidSettingError(`Setting "${lower}" must not be greater than "${upper}".`, lower);
      }
    }
  }
}

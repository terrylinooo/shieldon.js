import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import type { EdgeStateRepository } from '../contracts/edge-state-repository.js';
import { EdgeEntry } from '../edge/edge-entry.js';
import { EdgeLog } from '../edge/edge-log.js';
import { EdgeProviders } from '../edge/edge-providers.js';
import type { EdgeSafety } from '../edge/edge-safety.js';
import { edgeSafetyFor } from '../edge/edge-setup.js';
import { InvalidEdgeSettingError } from '../edge/invalid-edge-setting.js';
import { EdgeExclusion } from '../enums/edge-exclusion.js';
import { RuleType } from '../enums/rule-type.js';
import type { Stage } from '../inspection/stage.js';
import { SettingType } from '../enums/setting-type.js';
import type { Rule } from '../rules/rule.js';
import type { Settings } from '../settings/settings.js';
import { SettingsSchema } from '../settings/settings-schema.js';
import { isPhpArray } from '../support/php.js';
import type { PanelSettings } from './panel-settings.js';

/** The built-in drivers and the service each speaks to (PHP `EdgeSetup::DRIVERS`). */
const DRIVERS: Readonly<Record<string, string>> = {
  cloudflare: 'Cloudflare',
  aws: 'AWS WAF',
  google: 'Google Cloud Armor',
  azure: 'Azure WAF',
};

/** Other names a driver is listed by. */
const ALIASES: Readonly<Record<string, string>> = { gcp: 'google' };

/** Where a permanent ban stands with the edge firewalls, as the rules list shows it. */
export interface RuleEdgeState {
  state: 'synced' | 'partial' | 'excluded' | 'pending';
  reason: string | null;
  providers: Record<string, 'synced' | 'excluded' | 'pending'>;
}

/**
 * Where one permanent ban stands with one provider (PHP
 * `EdgeStatus::forProvider()`): whether the provider held its entry after
 * its last sync, why it is kept off (an EdgeExclusion value; null when it
 * is pushed), and its entry as the provider stores it (null when the
 * provider cannot hold it).
 */
export interface ProviderEdgeState {
  /** The provider's name. */
  name: string;
  held: boolean;
  reason: string | null;
  cidr: string | null;
}

/** Where one permanent ban stands with one provider, with the ban. */
export interface BanEdgeState extends ProviderEdgeState {
  rule: Rule;
}

/** The drivers that could be built, and a safe message for each listed driver that could not. */
export interface BuiltProviders {
  built: Map<string, EdgeBlocklist>;
  problems: Record<string, string>;
}

/**
 * EdgeLog.describe(), with the setting at fault named by its key
 * ("cloudflare_api_token" is edge.providers.cloudflare.api_token).
 *
 * @internal Not exported from the package root.
 */
export function describeEdgeError(error: unknown): string {
  const message = EdgeLog.describe(error);

  if (error instanceof InvalidEdgeSettingError && error.key !== null) {
    const name = Object.keys(DRIVERS).find((driver) => error.key?.startsWith(`${driver}_`) === true);
    const key =
      name === undefined
        ? error.key === 'allowed'
          ? 'rules.ip.allow'
          : `edge.${error.key}`
        : `edge.providers.${name}.${error.key.slice(name.length + 1)}`;

    return `${message} (${key})`;
  }

  return message;
}

/**
 * The edge firewalls as the settings in force set them up, for the
 * panel's read-only pages (PHP `EdgeSetup` and `EdgeStatus`): the drivers
 * listed in `edge.drivers`, built by EdgeProviders.fromSettings() from
 * `edge.providers.*` with their stored credentials opened, the safety
 * exclusions, and where each permanent ban stands after the last sync.
 * Building a driver makes no network call; only a provider's read() does
 * (the System page's network checks).
 *
 * @internal Not exported from the package root.
 */
export class PanelEdge {
  static readonly DRIVERS: Readonly<Record<string, string>> = DRIVERS;

  constructor(
    private readonly settings: PanelSettings,
    readonly state: EdgeStateRepository,
    private readonly http: EdgeHttp,
    /** The trusted-proxy preset of the app's VisitorFactory, for the Edge page; null for none. */
    readonly trustedProxy: string | null = null,
    /** The stages the firewall runs, for the crawlers its trusted-crawler stage verified; none by default. */
    private readonly stages: () => Promise<readonly Stage[]> = () => Promise.resolve([]),
  ) {}

  /** The drivers named in `edge.drivers`, lower case, once each; "gcp" is "google". */
  static drivers(settings: Settings): string[] {
    const list: string[] = [];

    for (const given of settings.strings('edge.drivers')) {
      const lower = given.trim().toLowerCase();
      const name = ALIASES[lower] ?? lower;

      if (name !== '' && !list.includes(name)) {
        list.push(name);
      }
    }

    return list;
  }

  /** The drivers listed that could be built, and a message for each that could not. */
  async providers(settings: Settings): Promise<BuiltProviders> {
    const problems: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    const drivers = PanelEdge.drivers(settings);

    for (const name of drivers) {
      if (DRIVERS[name] === undefined) {
        problems[name] = `"${name}" is not an edge driver; use ${Object.keys(DRIVERS).join(', ')}.`;
        continue;
      }

      try {
        Object.assign(values, await this.values(settings, name));
      } catch (error) {
        problems[name] = describeEdgeError(error);
      }
    }

    const built = await EdgeProviders.fromSettings(this.http, values, (error, name) => {
      problems[name] = describeEdgeError(error);
    });

    return { built, problems };
  }

  /**
   * The provider `name` (or its alias) built from `settings`, listed in
   * `edge.drivers` or not (PHP `EdgeSetup::provider()`). Building it makes
   * no network call.
   *
   * @throws {InvalidEdgeSettingError} when `name` is no driver, or its settings are empty.
   * @throws {Error} (rejects) when its settings are malformed, or a stored credential cannot be opened.
   */
  async provider(settings: Settings, name: string): Promise<EdgeBlocklist> {
    const driver = ALIASES[name] ?? name;
    const label = DRIVERS[driver];

    if (label === undefined) {
      throw new InvalidEdgeSettingError(`"${driver}" is not an edge driver; use ${Object.keys(DRIVERS).join(', ')}.`);
    }

    const failures: Error[] = [];
    const built = await EdgeProviders.fromSettings(this.http, await this.values(settings, driver), (error) => {
      failures.push(error);
    });

    if (failures[0] !== undefined) {
      throw failures[0];
    }

    const edge = built.get(driver);

    if (edge === undefined) {
      throw new InvalidEdgeSettingError(
        `The ${label} edge has no credentials: set them on the panel's Edge firewalls page or in the app's static settings (edge.providers.${driver}).`,
      );
    }

    return edge;
  }

  /**
   * The exclusions in force, as the firewall's sync applies them
   * (edgeSafetyFor()): special-purpose ranges, `edge.never_block`, the
   * allow list and, while `edge.skip_trusted_bots` is on and the
   * trusted-crawler stage runs, the crawlers it verified.
   */
  async safety(settings: Settings): Promise<EdgeSafety> {
    return edgeSafetyFor(settings, await this.stages());
  }

  /**
   * Where each permanent ban of `rules` stands (PHP `EdgeStatus::forRules()`):
   * held by every provider after its last sync ("synced"), by some
   * ("partial"), kept off the edge for a reason ("excluded", with the
   * EdgeExclusion value), or not there yet ("pending"). Null for a rule
   * that is never pushed, and for every rule when no edge is listed.
   */
  async forRules(rules: readonly Rule[], settings: Settings): Promise<Map<string, RuleEdgeState | null>> {
    const states = new Map<string, RuleEdgeState | null>(rules.map((rule) => [rule.ip, null]));
    const drivers = PanelEdge.drivers(settings);
    const bans = drivers.length === 0 ? [] : rules.filter((rule) => rule.type === RuleType.Deny);

    for (const { rule, states: forDriver } of await this.classify(bans, drivers, settings)) {
      let reason: string | null = null;
      const providers: RuleEdgeState['providers'] = {};

      for (const { name, held, reason: why } of forDriver) {
        reason ??= why;
        providers[name] = held ? 'synced' : why !== null ? 'excluded' : 'pending';
      }

      const all = Object.values(providers);
      const synced = all.filter((state) => state === 'synced').length;

      states.set(rule.ip, {
        state: synced === all.length ? 'synced' : synced > 0 ? 'partial' : all.includes('pending') ? 'pending' : 'excluded',
        reason,
        providers,
      });
    }

    return states;
  }

  /**
   * Where each of `bans` (Deny rules) stands with the provider `name`
   * alone, in their order (PHP `EdgeStatus::forProvider()`): whether it
   * held the entry after its last sync, why the ban is kept off it and
   * the entry as it is pushed (null when the provider cannot hold it).
   * The caller checks that `name` is listed.
   */
  async forBans(name: string, bans: readonly Rule[], settings: Settings): Promise<BanEdgeState[]> {
    return (await this.classify(bans, [name], settings)).flatMap(({ rule, states }) =>
      states.map((state) => ({ ...state, rule })),
    );
  }

  /** Each of `bans`, in their order, with where it stands with each of `drivers`, in theirs. */
  private async classify(
    bans: readonly Rule[],
    drivers: readonly string[],
    settings: Settings,
  ): Promise<{ rule: Rule; states: ProviderEdgeState[] }[]> {
    if (bans.length === 0) {
      return [];
    }

    // Each entry as each built driver stores it (null: it cannot hold
    // it), as the sync pushes it; a driver that could not be built
    // takes it as it is.
    const { built } = await this.providers(settings);
    const cidrs = new Set<string>();
    const own = bans.map((rule) => {
      const entry = EdgeEntry.fromRule(rule);

      return {
        rule,
        entries: drivers.map((name) => {
          const edge = built.get(name);
          const pushed = edge === undefined ? entry : edge.normalize(entry);

          cidrs.add((pushed ?? entry).cidr);

          return { name, entry: pushed };
        }),
      };
    });
    const holders = await this.state.holders([...cidrs]);
    const safety = await this.safety(settings);
    const classified: { rule: Rule; states: ProviderEdgeState[] }[] = [];

    for (const { rule, entries } of own) {
      const states: ProviderEdgeState[] = [];

      for (const { name, entry } of entries) {
        states.push(
          entry === null
            ? { name, held: false, reason: EdgeExclusion.Unsupported, cidr: null }
            : {
                name,
                held: (holders.get(entry.cidr) ?? []).includes(name),
                reason: await safety.exclusion(entry),
                cidr: entry.cidr,
              },
        );
      }

      classified.push({ rule, states });
    }

    return classified;
  }

  /**
   * A provider's settings as EdgeProviders.fromSettings() reads them
   * ("cloudflare_api_token"), its stored credentials opened.
   *
   * @throws {UnreadableSecretError} when a stored credential cannot be opened.
   */
  private async values(settings: Settings, name: string): Promise<Record<string, unknown>> {
    const values: Record<string, unknown> = {};
    const fields = SettingsSchema.EDGE_PROVIDERS[name] ?? {};
    const section = settings.get(`edge.providers.${name}`, {});

    if (isPhpArray(section) && !Array.isArray(section)) {
      for (const [key, value] of Object.entries(section)) {
        values[`${name}_${key}`] = value;
      }
    }

    for (const [field, type] of Object.entries(fields)) {
      if (type === SettingType.Secret) {
        values[`${name}_${field}`] = await this.settings.secret(settings, `edge.providers.${name}.${field}`);
      }
    }

    return values;
  }
}

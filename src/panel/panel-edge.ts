import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import type { EdgeStateRepository } from '../contracts/edge-state-repository.js';
import { EdgeEntry } from '../edge/edge-entry.js';
import { EdgeLog } from '../edge/edge-log.js';
import { EdgeProviders } from '../edge/edge-providers.js';
import { EdgeSafety } from '../edge/edge-safety.js';
import { InvalidEdgeSettingError } from '../edge/invalid-edge-setting.js';
import { EdgeExclusion } from '../enums/edge-exclusion.js';
import { RuleType } from '../enums/rule-type.js';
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
   * The exclusions in force: special-purpose ranges, `edge.never_block`
   * and the allow list (each an address or range: the settings' schema
   * checked them).
   */
  static safety(settings: Settings): EdgeSafety {
    return new EdgeSafety({
      neverBlock: settings.strings('edge.never_block'),
      allowed: settings.strings('rules.ip.allow'),
    });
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

    if (bans.length === 0) {
      return states;
    }

    // Each entry as each built driver stores it (null: it cannot hold
    // it), as the sync pushes it; a driver that could not be built takes
    // it as it is.
    const { built } = await this.providers(settings);
    const own = new Map<string, Map<string, EdgeEntry | null>>();
    const cidrs = new Set<string>();

    for (const rule of bans) {
      const entry = EdgeEntry.fromRule(rule);
      const forDriver = new Map<string, EdgeEntry | null>();

      for (const name of drivers) {
        const edge = built.get(name);
        const pushed = edge === undefined ? entry : edge.normalize(entry);

        forDriver.set(name, pushed);
        cidrs.add((pushed ?? entry).cidr);
      }

      own.set(rule.ip, forDriver);
    }

    const holders = await this.state.holders([...cidrs]);
    const safety = PanelEdge.safety(settings);

    for (const [ip, forDriver] of own) {
      let reason: string | null = null;
      const providers: RuleEdgeState['providers'] = {};

      for (const [name, entry] of forDriver) {
        const why = entry === null ? EdgeExclusion.Unsupported : await safety.exclusion(entry);
        const held = entry !== null && (holders.get(entry.cidr) ?? []).includes(name);

        reason ??= why;
        providers[name] = held ? 'synced' : why !== null ? 'excluded' : 'pending';
      }

      const states_ = Object.values(providers);
      const synced = states_.filter((state) => state === 'synced').length;

      states.set(ip, {
        state:
          synced === states_.length
            ? 'synced'
            : synced > 0
              ? 'partial'
              : states_.includes('pending')
                ? 'pending'
                : 'excluded',
        reason,
        providers,
      });
    }

    return states;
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

import type { AppRoutes } from '../contracts/app-routes.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { HostnameResolver } from '../contracts/hostname-resolver.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { SystemResolver } from '../dns/system-resolver.js';
import { InvalidArgumentError } from '../errors.js';
import type { TrapFile } from '../honeypot/trap-file.js';
import type { TrapSet } from '../honeypot/trap-set.js';
import { CookieFilter } from '../inspection/filters/cookie-filter.js';
import { FrequencyFilter } from '../inspection/filters/frequency-filter.js';
import { MultiSessionFilter } from '../inspection/filters/multi-session-filter.js';
import { RefererFilter } from '../inspection/filters/referer-filter.js';
import { SessionLimitFilter } from '../inspection/filters/session-limit-filter.js';
import { HeaderRule } from '../inspection/rules/header-rule.js';
import { HoneypotRule } from '../inspection/rules/honeypot-rule.js';
import { IpRule } from '../inspection/rules/ip-rule.js';
import { ProbeRule } from '../inspection/rules/probe-rule.js';
import { RdnsRule } from '../inspection/rules/rdns-rule.js';
import { RuleListRule } from '../inspection/rules/rule-list-rule.js';
import { TrustedBot } from '../inspection/rules/trusted-bot.js';
import { TrustedBotRule } from '../inspection/rules/trusted-bot-rule.js';
import { UserAgentRule } from '../inspection/rules/user-agent-rule.js';
import type { Stage } from '../inspection/stage.js';
import { DefaultCatalogue } from '../probes/default-catalogue.js';
import { ProbeCatalogue } from '../probes/probe-catalogue.js';
import { Escalation } from '../rules/escalation.js';
import type { Settings } from '../settings/settings.js';
import { isPhpArray } from '../support/php.js';
import { BuiltinStages } from './builtin-stages.js';

/** What Shieldon's own stages are built with besides the settings. */
export interface BuiltinStageDependencies {
  /** The stored rules, for the stored rules' stage (`rule_list`). */
  rules: RuleRepository;
  /** The filters' and the trusted crawlers' counters. */
  counters: CounterStore;
  clock: Clock;
  /** The DNS lookups of `rdns` and `trusted_bots`: a SystemResolver by default (wrap it in a CachedResolver to cache). */
  resolver?: HostnameResolver;
  /** The honeypot's traps; without them the honeypot lets every request through, as without a trap file. */
  traps?: TrapFile | TrapSet | null;
  /** The app's routes, which win over a scanner probe's pattern; none by default. */
  routes?: AppRoutes | null;
}

/** A stage that never decides: the honeypot without traps. */
const PASSING: Stage = Object.freeze({ inspect: () => null });

/** 0 or null (empty on the panel) bans for good. */
function banSeconds(seconds: number | null): number | null {
  return seconds === null || seconds === 0 ? null : seconds;
}

/**
 * A list of strings of one app crawler's definition: none when not given.
 *
 * @throws {InvalidArgumentError} when it is given and is not a list of strings.
 */
function botList(
  definition: Readonly<Record<string, unknown>> | readonly unknown[],
  name: string,
  key: string,
): string[] {
  const value: unknown = Array.isArray(definition) ? undefined : (definition as Readonly<Record<string, unknown>>)[key];

  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new InvalidArgumentError(`rules.trusted_bots.bots.${name}.${key} must be a list of strings.`);
  }

  return [...value];
}

/**
 * Builds Shieldon's own stages from their sections of the settings in
 * force (PHP `StageFactory`, with the container's bindings it is given):
 * the static settings with the settings stored at run time over them. The
 * firewall's pipeline (ArrangedPipeline), the panel's dry run and its
 * probe tester build them here, so each sees the same stage.
 */
export class BuiltinStageFactory {
  readonly traps: TrapFile | TrapSet | null;

  readonly routes: AppRoutes | null;

  private readonly given: BuiltinStageDependencies;

  /** The resolver, made on the first stage that needs one. */
  private resolver: HostnameResolver | null;

  constructor(dependencies: BuiltinStageDependencies) {
    this.given = dependencies;
    this.traps = dependencies.traps ?? null;
    this.routes = dependencies.routes ?? null;
    this.resolver = dependencies.resolver ?? null;
  }

  /**
   * The built-in stage of `id`, built from `settings`.
   *
   * @param crawlersChecked Whether the trusted crawlers' stage runs before it (the honeypot and the probes then spare them a long ban).
   * @throws {InvalidArgumentError} when `id` is not a built-in stage, or a setting does not fit.
   */
  build(id: string, settings: Settings, crawlersChecked: boolean): Stage {
    const { rules, counters, clock } = this.given;
    const ipv6Prefix = settings.int('ipv6_prefix', 64);

    switch (id) {
      case BuiltinStages.IP:
        return new IpRule({
          allow: settings.strings('rules.ip.allow'),
          deny: settings.strings('rules.ip.deny'),
          denyAll: settings.bool('rules.ip.deny_all', false),
        });
      case BuiltinStages.RULE_LIST:
        return new RuleListRule(
          rules,
          clock,
          settings.bool('bans.escalation.enabled', false)
            ? new Escalation({
                attempts: settings.int('bans.escalation.attempts', 10),
                within: settings.int('bans.escalation.within', 5),
                resetAfter: settings.int('bans.escalation.reset_after', 1800),
              })
            : null,
        );
      case BuiltinStages.TRUSTED_BOTS:
        return new TrustedBotRule(this.dns(), counters, clock, {
          bots: this.trustedBots(settings),
          denyImpostors: settings.bool('rules.trusted_bots.deny_impostors', true),
          lookupsPerClient: settings.int('rules.trusted_bots.lookups_per_client', 10),
          lookupsTotal: settings.nullableInt('rules.trusted_bots.lookups_total', 100),
          ipv6Prefix,
          rememberVerified: settings.int('rules.trusted_bots.remember_verified', 3600),
          rememberImpostors: settings.int('rules.trusted_bots.remember_impostors', 300),
        });
      case BuiltinStages.HONEYPOT:
        return this.traps === null
          ? PASSING
          : new HoneypotRule(this.traps, {
              banSeconds: banSeconds(settings.nullableInt('honeypot.ban_seconds', 86400)),
              crawlers: this.crawlers(settings, crawlersChecked),
              banCrossSite: settings.bool('honeypot.ban_cross_site', false),
            });
      case BuiltinStages.PROBES:
        return new ProbeRule(this.probeCatalogue(settings), {
          banSeconds: banSeconds(settings.nullableInt('probes.ban_seconds', 86400)),
          banAfter: settings.int('probes.ban_after', 3),
          banWindow: settings.int('probes.ban_window', 600),
          crawlers: this.crawlers(settings, crawlersChecked),
          banCrossSite: settings.bool('probes.ban_cross_site', false),
          routes: this.routes,
        });
      case 'user_agent':
        return new UserAgentRule({
          deny: settings.strings('rules.user_agent.deny'),
          denyEmpty: settings.bool('rules.user_agent.deny_empty', false),
        });
      case 'header':
        return new HeaderRule({
          deny: BuiltinStageFactory.headerDeny(settings),
          require: settings.strings('rules.header.require'),
        });
      case 'rdns':
        return new RdnsRule(this.dns(), {
          deny: settings.strings('rules.rdns.deny'),
          requireHostname: settings.bool('rules.rdns.require_hostname', false),
          requireForwardMatch: settings.bool('rules.rdns.require_forward_match', false),
        });
      case BuiltinStages.FREQUENCY:
        return new FrequencyFilter(counters, clock, {
          perSecond: settings.nullableInt('filters.frequency.per_second'),
          perMinute: settings.nullableInt('filters.frequency.per_minute'),
          perHour: settings.nullableInt('filters.frequency.per_hour'),
          perDay: settings.nullableInt('filters.frequency.per_day'),
          ipv6Prefix,
        });
      case 'cookie':
        return new CookieFilter(counters, clock, {
          name: BuiltinStageFactory.string(settings, 'filters.cookie.name', 'ssjd'),
          value: BuiltinStageFactory.string(settings, 'filters.cookie.value', '1'),
          limit: settings.int('filters.cookie.limit', 5),
          window: settings.int('filters.cookie.window', 3600),
          ipv6Prefix,
        });
      case 'referer':
        return new RefererFilter(counters, clock, {
          limit: settings.int('filters.referer.limit', 10),
          window: settings.int('filters.referer.window', 3600),
          ipv6Prefix,
        });
      case 'multi_session':
        return new MultiSessionFilter(counters, {
          limit: settings.int('filters.multi_session.limit', 5),
          window: settings.int('filters.multi_session.window', 3600),
          ipv6Prefix,
        });
      case BuiltinStages.SESSION_LIMIT:
        return new SessionLimitFilter(counters, {
          limit: settings.int('filters.session_limit.limit', 1000),
          period: settings.int('filters.session_limit.period', 300),
          ipv6Prefix,
        });
      default:
        throw new InvalidArgumentError(`"${id}" is not one of Shieldon's own stages.`);
    }
  }

  /**
   * What the probes stage checks: the administrator's own patterns
   * (ProbeCatalogue.CUSTOM) first, then the groups of probeGroups() not
   * switched off (offProbeGroups()), in their order, and the exceptions.
   *
   * @throws {InvalidProbePatternError} when a pattern does not fit.
   */
  probeCatalogue(settings: Settings): ProbeCatalogue {
    const off = BuiltinStageFactory.offProbeGroups(settings);
    const groups: Record<string, readonly string[]> = { [ProbeCatalogue.CUSTOM]: settings.strings('probes.patterns') };

    for (const [name, patterns] of Object.entries(BuiltinStageFactory.probeGroups(settings))) {
      if (!off.includes(name)) {
        groups[name] = patterns;
      }
    }

    return new ProbeCatalogue(groups, settings.strings('probes.exceptions'));
  }

  /**
   * Every group the stage may check, switched off or not, by name:
   * `probes.catalogue` of the app's static settings (DefaultCatalogue.GROUPS
   * unless it replaces them), then `probes.extra`, whose group of a name
   * the catalogue has adds its patterns to that group.
   *
   * @throws {InvalidArgumentError} when either does not map group names to lists of patterns.
   */
  static probeGroups(settings: Settings): Record<string, string[]> {
    const groups: Record<string, string[]> = {};

    for (const key of ['catalogue', 'extra']) {
      const given = settings.get(`probes.${key}`, key === 'catalogue' ? DefaultCatalogue.GROUPS : {});

      if (!isPhpArray(given) || Array.isArray(given)) {
        throw new InvalidArgumentError(`probes.${key} must map group names to lists of patterns.`);
      }

      for (const [name, patterns] of Object.entries(given)) {
        if (!ProbeCatalogue.GROUP_NAME.test(name) || name === ProbeCatalogue.CUSTOM) {
          throw new InvalidArgumentError(
            `probes.${key} must map group names (lower case letters, digits and "_", starting with a letter; not "${ProbeCatalogue.CUSTOM}") to lists of patterns, "${name}" given.`,
          );
        }

        if (!Array.isArray(patterns) || !patterns.every((pattern) => typeof pattern === 'string')) {
          throw new InvalidArgumentError(`probes.${key}.${name} must be a list of patterns.`);
        }

        groups[name] = [...(groups[name] ?? []), ...patterns];
      }
    }

    return groups;
  }

  /**
   * The groups switched off: DefaultCatalogue.OFF less
   * `probes.enabled_groups`, and `probes.disabled_groups`.
   */
  static offProbeGroups(settings: Settings): string[] {
    const enabled = settings.strings('probes.enabled_groups');

    return [
      ...new Set([
        ...DefaultCatalogue.OFF.filter((group) => !enabled.includes(group)),
        ...settings.strings('probes.disabled_groups'),
      ]),
    ];
  }

  /** The resolver given, or a SystemResolver made once. */
  private dns(): HostnameResolver {
    this.resolver ??= new SystemResolver();

    return this.resolver;
  }

  /** `rules.header.deny`: fragments by header name. */
  private static headerDeny(settings: Settings): Record<string, string | string[]> {
    const deny: Record<string, string | string[]> = {};
    const section = settings.section('rules.header.deny');

    if (Array.isArray(section)) {
      throw new InvalidArgumentError('rules.header.deny must map header names to fragments.');
    }

    for (const [name, fragments] of Object.entries(section)) {
      deny[name] = typeof fragments === 'string' ? fragments : settings.strings(`rules.header.deny.${name}`);
    }

    return deny;
  }

  /**
   * A string setting, `defaultValue` when not set.
   *
   * @throws {InvalidArgumentError} when it is set to something else than a string.
   */
  private static string(settings: Settings, key: string, defaultValue: string): string {
    const value = settings.get(key, defaultValue);

    if (typeof value !== 'string') {
      throw new InvalidArgumentError(`The setting ${key} must be a string.`);
    }

    return value;
  }

  /**
   * The crawlers a stage that bans spares a long ban: the trusted
   * crawlers while their stage runs before it and denies impostors, none
   * otherwise.
   */
  private crawlers(settings: Settings, crawlersChecked: boolean): TrustedBot[] {
    return crawlersChecked && settings.bool('rules.trusted_bots.deny_impostors', true)
      ? this.trustedBots(settings)
      : [];
  }

  /**
   * The crawlers of `rules.trusted_bots` (PHP `StageFactory::trustedBots()`):
   * Shieldon's defaults unless `defaults` is false, then the app's own
   * `bots`, each a name mapped to its `user_agents` and `domains`.
   *
   * @throws {InvalidArgumentError} when `bots` does not map names to definitions, or a definition's lists are not lists of strings.
   */
  private trustedBots(settings: Settings): TrustedBot[] {
    const bots = settings.bool('rules.trusted_bots.defaults', true) ? TrustedBot.defaults() : [];
    const given = settings.section('rules.trusted_bots.bots');

    for (const [name, definition] of Object.entries(given)) {
      if (Array.isArray(given) || !isPhpArray(definition)) {
        throw new InvalidArgumentError('rules.trusted_bots.bots must map bot names to arrays.');
      }

      bots.push(new TrustedBot(name, botList(definition, name, 'user_agents'), botList(definition, name, 'domains')));
    }

    return bots;
  }
}

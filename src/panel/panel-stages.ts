import type { AppRoutes } from '../contracts/app-routes.js';
import { InvalidArgumentError } from '../errors.js';
import type { TrapFile } from '../honeypot/trap-file.js';
import type { TrapSet } from '../honeypot/trap-set.js';
import { HeaderRule } from '../inspection/rules/header-rule.js';
import { HoneypotRule } from '../inspection/rules/honeypot-rule.js';
import { IpRule } from '../inspection/rules/ip-rule.js';
import { ProbeRule } from '../inspection/rules/probe-rule.js';
import { TrustedBot } from '../inspection/rules/trusted-bot.js';
import { UserAgentRule } from '../inspection/rules/user-agent-rule.js';
import type { Stage } from '../inspection/stage.js';
import { BuiltinStages } from '../pipeline/builtin-stages.js';
import { DefaultCatalogue } from '../probes/default-catalogue.js';
import { ProbeCatalogue } from '../probes/probe-catalogue.js';
import type { Settings } from '../settings/settings.js';
import { isPhpArray } from '../support/php.js';

/** A stage that never decides: the honeypot without a trap file. */
const PASSING: Stage = { inspect: () => null };

/** 0 or null (empty on the panel) bans for good. */
function banSeconds(seconds: number | null): number | null {
  return seconds === null || seconds === 0 ? null : seconds;
}

/**
 * A list of strings of one app crawler's definition: none when not given.
 *
 * @throws {InvalidArgumentError} when it is given and is not a list of strings.
 */
function botList(definition: Readonly<Record<string, unknown>> | readonly unknown[], name: string, key: string): string[] {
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
 * Builds Shieldon's own stages that are checked in memory (the IP, user
 * agent and header rules, the honeypot and the scanner probes) from the
 * settings in force, for the panel's dry run and probe tester (PHP
 * `StageFactory`, those parts). The stages that count, store or look up
 * DNS are never built here: the dry run skips them.
 *
 * @internal Not exported from the package root.
 */
export class PanelStages {
  constructor(
    private readonly settings: Settings,
    /** The app's honeypot traps; null when it has none (the stage then does nothing, as without a trap file). */
    private readonly traps: TrapFile | TrapSet | null,
    /** The app's routes, which win over a probe's pattern; null for none. */
    private readonly routes: AppRoutes | null,
  ) {}

  /**
   * The stage of a built-in id checked in memory, built from the
   * settings; null for any other id.
   *
   * @param crawlersChecked Whether the trusted crawlers' stage runs before it (the honeypot and the probes then spare them a long ban).
   */
  build(id: string, crawlersChecked: boolean): Stage | null {
    const settings = this.settings;

    switch (id) {
      case BuiltinStages.IP:
        return new IpRule({
          allow: settings.strings('rules.ip.allow'),
          deny: settings.strings('rules.ip.deny'),
          denyAll: settings.bool('rules.ip.deny_all', false),
        });
      case 'user_agent':
        return new UserAgentRule({
          deny: settings.strings('rules.user_agent.deny'),
          denyEmpty: settings.bool('rules.user_agent.deny_empty', false),
        });
      case 'header':
        return new HeaderRule({ deny: this.headerDeny(), require: settings.strings('rules.header.require') });
      case BuiltinStages.HONEYPOT:
        return this.traps === null
          ? PASSING
          : new HoneypotRule(this.traps, {
              banSeconds: banSeconds(settings.nullableInt('honeypot.ban_seconds', 86400)),
              crawlers: this.crawlers(crawlersChecked),
              banCrossSite: settings.bool('honeypot.ban_cross_site', false),
            });
      case BuiltinStages.PROBES:
        return new ProbeRule(this.probeCatalogue(), {
          banSeconds: banSeconds(settings.nullableInt('probes.ban_seconds', 86400)),
          banAfter: settings.int('probes.ban_after', 3),
          banWindow: settings.int('probes.ban_window', 600),
          crawlers: this.crawlers(crawlersChecked),
          banCrossSite: settings.bool('probes.ban_cross_site', false),
          routes: this.routes,
        });
      default:
        return null;
    }
  }

  /**
   * What the probes stage checks: the administrator's own patterns
   * (ProbeCatalogue.CUSTOM) first, then the groups of probeGroups() not
   * switched off (offProbeGroups()), in their order, and the exceptions.
   *
   * @throws {InvalidProbePatternError} when a pattern does not fit.
   */
  probeCatalogue(): ProbeCatalogue {
    const off = this.offProbeGroups();
    const groups: Record<string, readonly string[]> = { [ProbeCatalogue.CUSTOM]: this.settings.strings('probes.patterns') };

    for (const [name, patterns] of Object.entries(this.probeGroups())) {
      if (!off.includes(name)) {
        groups[name] = patterns;
      }
    }

    return new ProbeCatalogue(groups, this.settings.strings('probes.exceptions'));
  }

  /**
   * Every group the stage may check, switched off or not, by name:
   * `probes.catalogue` of the app's static settings (DefaultCatalogue.GROUPS
   * unless it replaces them), then `probes.extra`, whose group of a name
   * the catalogue has adds its patterns to that group.
   *
   * @throws {InvalidArgumentError} when either does not map group names to lists of patterns.
   */
  probeGroups(): Record<string, string[]> {
    const groups: Record<string, string[]> = {};

    for (const key of ['catalogue', 'extra']) {
      const given = this.settings.get(`probes.${key}`, key === 'catalogue' ? DefaultCatalogue.GROUPS : {});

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
  offProbeGroups(): string[] {
    const enabled = this.settings.strings('probes.enabled_groups');

    return [
      ...new Set([
        ...DefaultCatalogue.OFF.filter((group) => !enabled.includes(group)),
        ...this.settings.strings('probes.disabled_groups'),
      ]),
    ];
  }

  /** `rules.header.deny` of the app's static settings: fragments by header name. */
  private headerDeny(): Record<string, string | string[]> {
    const deny: Record<string, string | string[]> = {};
    const section = this.settings.section('rules.header.deny');

    if (Array.isArray(section)) {
      throw new InvalidArgumentError('rules.header.deny must map header names to fragments.');
    }

    for (const [name, fragments] of Object.entries(section)) {
      deny[name] = typeof fragments === 'string' ? fragments : this.settings.strings(`rules.header.deny.${name}`);
    }

    return deny;
  }

  /**
   * The crawlers a stage that bans spares a long ban: the trusted
   * crawlers while their stage runs before it and denies impostors, none
   * otherwise.
   */
  private crawlers(crawlersChecked: boolean): TrustedBot[] {
    return crawlersChecked && this.settings.bool('rules.trusted_bots.deny_impostors', true) ? this.trustedBots() : [];
  }

  /**
   * The crawlers of `rules.trusted_bots` (PHP `StageFactory::trustedBots()`):
   * Shieldon's defaults unless `defaults` is false, then the app's own
   * `bots`, each a name mapped to its `user_agents` and `domains`.
   *
   * @throws {InvalidArgumentError} when `bots` does not map names to definitions, or a definition's lists are not lists of strings.
   */
  private trustedBots(): TrustedBot[] {
    const bots = this.settings.bool('rules.trusted_bots.defaults', true) ? TrustedBot.defaults() : [];
    const given = this.settings.section('rules.trusted_bots.bots');

    for (const [name, definition] of Object.entries(given)) {
      if (Array.isArray(given) || !isPhpArray(definition)) {
        throw new InvalidArgumentError('rules.trusted_bots.bots must map bot names to arrays.');
      }

      bots.push(new TrustedBot(name, botList(definition, name, 'user_agents'), botList(definition, name, 'domains')));
    }

    return bots;
  }
}

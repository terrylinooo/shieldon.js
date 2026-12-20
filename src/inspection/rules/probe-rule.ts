import type { AppRoutes } from '../../contracts/app-routes.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import type { ProbeCatalogue } from '../../probes/probe-catalogue.js';
import { BanRequest } from '../ban-request.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Tripwire } from '../tripwire.js';
import type { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import type { TrustedBot } from './trusted-bot.js';

/** The settings of a ProbeRule (PHP named arguments). */
export interface ProbeRuleOptions {
  /** How long a client that keeps probing is banned; null for good. Default 86400. */
  banSeconds?: number | null;
  /** How many probes from one client within `banWindow` seconds ban it; 1 bans at the first. Default 3. */
  banAfter?: number;
  /** The window the probes are counted in, in seconds. Default 600. */
  banWindow?: number;
  /** TrustedBot instances whose unverified claim gets a short ban only (Tripwire); none by default. */
  crawlers?: Iterable<TrustedBot>;
  /** Whether a browser's request made for another site bans too (Tripwire). */
  banCrossSite?: boolean;
  /** The app's routes, which win over any pattern. */
  routes?: AppRoutes | null;
}

/**
 * Denies a request for a path vulnerability scanners try (/.env, /.git/,
 * /wp-login.php, /phpmyadmin/, /backup.sql, /shell.php...), whatever the
 * method, and asks for a ban of the client that keeps doing it.
 *
 * The paths are the catalogue's (ProbeCatalogue): the groups the
 * platform's configuration switches on, the administrator's own patterns
 * and exceptions. A path the app serves is never a probe, whatever a
 * pattern says: with `routes`, a request a route of the app answers (not
 * a fallback, not a catch-all) passes. Without it, only the exceptions
 * say which paths are the app's.
 *
 * Each probe is denied. The ban waits for `banAfter` probes from the
 * client within `banWindow` seconds (BanRequest.waitingFor(), counted by
 * RequestedBans over the current window and the one before, an IPv6
 * client by its network): a person who follows one stale link, or types
 * one wrong address, is not banned, while a scanner tries dozens of
 * paths in a minute. The ban lasts `banSeconds` (null for good). The rest
 * is the honeypot's (Tripwire).
 *
 * Run it after the stages that allow (the IP allow list, the stored
 * rules, the trusted crawlers), as the honeypot: who they let in skips
 * it.
 */
export class ProbeRule implements Stage {
  private readonly tripwire: Tripwire;
  private readonly routes: AppRoutes | null;

  /**
   * @param catalogue The groups switched on, the administrator's patterns and exceptions.
   *
   * @throws {InvalidArgumentError} when a ban setting is out of range or a crawler is not a TrustedBot.
   */
  constructor(
    private readonly catalogue: ProbeCatalogue,
    options: ProbeRuleOptions = {},
  ) {
    const banSeconds = options.banSeconds === undefined ? 86400 : options.banSeconds;

    this.tripwire = new Tripwire(new BanRequest(banSeconds, options.banAfter ?? 3, options.banWindow ?? 600), {
      crawlers: options.crawlers ?? [],
      banCrossSite: options.banCrossSite ?? false,
    });
    this.routes = options.routes ?? null;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'probes',
      name: 'Scanner probes',
      description:
        "Denies a request for a path vulnerability scanners try (.env and other dotfiles, WordPress, phpMyAdmin, backups, web shells and more, in groups you switch on), whatever the method, when no route of your app answers it: your own routes always win. After 3 such requests within 10 minutes (by default) the address is banned for a day. A browser's request made for another site, such as an image on someone else's page, is denied but not banned unless you switch that on. Keep it below the IP allow list, the stored rules and the trusted crawlers, which let their visitors skip it. Checked in memory.",
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
      settings: ['probes.'],
      bans: true,
    });
  }

  inspect(visitor: Visitor): Verdict | null {
    const match = this.catalogue.find(visitor.normalizedPath);

    if (match === null || !match.isProbe() || (this.routes?.answering(visitor) ?? null) !== null) {
      return null;
    }

    return this.tripwire.trip(visitor, Reason.ScanProbe, `${match.path} (${match.group}: ${match.pattern})`);
  }
}

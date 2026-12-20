import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { TrapSet } from '../../honeypot/trap-set.js';
import type { TrapFile } from '../../honeypot/trap-file.js';
import { assertInt } from '../../support/php.js';
import { BanRequest, MAX_BAN_SECONDS } from '../ban-request.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Tripwire } from '../tripwire.js';
import type { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import type { TrustedBot } from './trusted-bot.js';

/** The settings of a HoneypotRule (PHP named arguments). */
export interface HoneypotRuleOptions {
  /** How long a client that requests a trap is banned; null for good. Default 86400. */
  banSeconds?: number | null;
  /** TrustedBot instances whose unverified claim gets a short ban only; none by default. */
  crawlers?: Iterable<TrustedBot>;
  /** Whether a browser's request made for another site bans too (Tripwire). */
  banCrossSite?: boolean;
}

/**
 * Bans clients that request a decoy URL (a trap, see TrapSet).
 *
 * The traps are made by the trap generator and put into the site's
 * scripts by its front-end build, where no person sees them and no page
 * links to them. Scanners that pull URLs out of scripts, and bots that
 * try them, are the only ones asking. Such a request is denied and asks
 * the Firewall for a ban of `banSeconds` (null for good) through the
 * verdict (BanRequest, stored by RequestedBans); the stage itself stores
 * nothing, so the panel's dry run can run it.
 *
 * The paths are public, so the honeypot shares the scanner probes'
 * defences (Tripwire): a browser's request made for another site is
 * denied but not banned unless `banCrossSite`, a script's fetch from the
 * site itself and a request without Sec-Fetch headers are banned, and a
 * client that claims to be one of `crawlers` but reached this stage
 * unverified is banned for CLAIMED_CRAWLER_SECONDS at most.
 *
 * Run it after the stages that allow: an address on the IP allow list,
 * one allowed on the Rules page and a verified crawler skip it. No
 * crawler is exempt unless given: pass them only when the trusted
 * crawlers' stage runs above this one and denies impostors.
 *
 * With no traps (the file is missing or does not hold a valid trap set),
 * it lets everyone through. Given a TrapSet, inspect() answers at once;
 * given a TrapFile, it answers with a promise (one stat() of the file,
 * and a parse when it changed).
 */
export class HoneypotRule implements Stage {
  /** The longest ban of a client that claims to be a trusted crawler. */
  static readonly CLAIMED_CRAWLER_SECONDS = Tripwire.CLAIMED_CRAWLER_SECONDS;

  private readonly tripwire: Tripwire;

  /**
   * @param traps The trap file, read when a request reaches the stage, or the traps themselves.
   *
   * @throws {InvalidArgumentError} when `banSeconds` is out of range or a crawler is not a TrustedBot.
   */
  constructor(
    private readonly traps: TrapFile | TrapSet,
    options: HoneypotRuleOptions = {},
  ) {
    const banSeconds = options.banSeconds === undefined ? 86400 : options.banSeconds;

    if (banSeconds !== null) {
      assertInt(banSeconds, 'banSeconds');

      if (banSeconds < 1 || banSeconds > MAX_BAN_SECONDS) {
        throw new InvalidArgumentError(
          `A honeypot ban must last between 1 and ${String(MAX_BAN_SECONDS)} seconds (null for good), ${String(banSeconds)} given.`,
        );
      }
    }

    this.tripwire = new Tripwire(new BanRequest(banSeconds), {
      crawlers: options.crawlers ?? [],
      banCrossSite: options.banCrossSite ?? false,
    });
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'honeypot',
      name: 'Honeypot',
      description:
        "Bans a client that requests one of the decoy URLs your front-end build hides in its scripts (made by TrapGenerator, written with TrapFile.write()), whatever the method: no person follows them, so only scanners and bots that pull URLs out of scripts ask for them. The request is denied and the address banned for a day by default; a browser's request made for another site, such as an image on someone else's page, is denied but not banned unless you switch that on. Keep it below the allow list, the stored rules and the trusted crawlers, which let their visitors skip it; a client claiming to be a crawler it could not verify is banned for 10 minutes at most. Does nothing until the trap file exists. Checked in memory.",
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
      settings: ['honeypot.'],
      bans: true,
    });
  }

  inspect(visitor: Visitor): Verdict | null | Promise<Verdict | null> {
    if (this.traps instanceof TrapSet) {
      return this.check(this.traps, visitor);
    }

    return this.traps.load().then((traps) => this.check(traps, visitor));
  }

  private check(traps: TrapSet | null, visitor: Visitor): Verdict | null {
    const trap = traps?.match(visitor) ?? null;

    return trap === null ? null : this.tripwire.trip(visitor, Reason.Honeypot, trap.path);
  }
}

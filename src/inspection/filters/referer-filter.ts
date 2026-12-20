import type { Clock } from '../../contracts/clock.js';
import type { CounterStore } from '../../contracts/counter-store.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { IpAddress } from '../../net/ip-address.js';
import { assertInt, trim } from '../../support/php.js';
import type { Resettable } from '../resettable.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import { Window } from './window.js';

/** The settings of a RefererFilter (PHP named arguments). */
export interface RefererFilterOptions {
  /** Requests without a Referer a client may make within `window` seconds. Default 10. */
  limit?: number;
  /** Default 3600. */
  window?: number;
  ipv6Prefix?: number;
}

/**
 * Challenges clients that keep requesting pages without a Referer.
 *
 * People arrive without a Referer, then follow links that send one; a
 * scraper that fetches URLs directly never does. Requests without a Referer
 * are counted per client; more than `limit` within `window` seconds are
 * challenged.
 *
 * Unlike 2.x, there is no "seconds since the last visit" exemption: that
 * needed a timestamp per IP and a second write on every request.
 */
export class RefererFilter implements Stage, Resettable {
  private readonly window: Window;
  private readonly limit: number;
  private readonly ipv6Prefix: number;

  /**
   * @throws {InvalidArgumentError} when a number is below one.
   */
  constructor(counters: CounterStore, clock: Clock, options: RefererFilterOptions = {}) {
    const { limit = 10, window = 3600, ipv6Prefix = 64 } = options;
    IpAddress.assertIpv6Prefix(ipv6Prefix);
    assertInt(limit, 'limit');

    if (limit < 1) {
      throw new InvalidArgumentError(`The referer limit must be at least 1, ${String(limit)} given.`);
    }

    this.window = new Window(counters, clock, window);
    this.limit = limit;
    this.ipv6Prefix = ipv6Prefix;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'referer',
      name: 'Referer',
      description:
        'Challenges clients that keep requesting pages without a Referer header, as scrapers fetching URLs directly do. One counter write per request without one.',
      kind: StageKind.Filter,
      verdicts: [Action.Challenge],
      cost: StageCost.Counters,
      settings: ['filters.referer.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    if (trim(visitor.header('referer') ?? '') !== '') {
      return null;
    }

    const [hits, retryAfter] = await this.window.hit('referer', IpAddress.clientKey(visitor.ip, this.ipv6Prefix));

    if (hits <= this.limit) {
      return null;
    }

    return Verdict.challenge(Reason.MissingReferer, {
      context: { limit: this.limit, period: this.window.seconds, retry_after: retryAfter },
    });
  }

  reset(visitor: Visitor): Promise<void> {
    return this.window.forget('referer', IpAddress.clientKey(visitor.ip, this.ipv6Prefix));
  }
}

import type { CounterStore } from '../../contracts/counter-store.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { IpAddress } from '../../net/ip-address.js';
import { assertInt } from '../../support/php.js';
import type { Resettable } from '../resettable.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';

/** The settings of a MultiSessionFilter (PHP named arguments). */
export interface MultiSessionFilterOptions {
  /** Sessions a client may hold within `window` seconds. Default 5. */
  limit?: number;
  /** Default 3600. */
  window?: number;
  ipv6Prefix?: number;
}

/**
 * Challenges clients that open many sessions.
 *
 * A browser keeps its session cookie; a bot that drops cookies starts a new
 * session on every request. Sessions active within the last `window`
 * seconds are tracked per client; a session beyond the first `limit` is
 * challenged. Visitors without a session are left alone (the 2.x
 * "session" filter).
 *
 * Many people behind one NAT share an address, so keep the limit generous
 * or leave this filter off for such audiences.
 *
 * Passing a challenge empties the client's pool (reset()), as it starts
 * the counting filters over: the session that solved the CAPTCHA joins
 * first, and a client that keeps dropping its cookie is challenged again
 * after `limit` more sessions.
 */
export class MultiSessionFilter implements Stage, Resettable {
  private readonly limit: number;
  private readonly window: number;
  private readonly ipv6Prefix: number;

  /**
   * @throws {InvalidArgumentError} when a number is below one.
   */
  constructor(
    private readonly counters: CounterStore,
    options: MultiSessionFilterOptions = {},
  ) {
    const { limit = 5, window = 3600, ipv6Prefix = 64 } = options;
    IpAddress.assertIpv6Prefix(ipv6Prefix);
    assertInt(limit, 'limit');
    assertInt(window, 'window');

    if (limit < 1 || window < 1) {
      throw new InvalidArgumentError('The session limit and window must be at least 1.');
    }

    this.limit = limit;
    this.window = window;
    this.ipv6Prefix = ipv6Prefix;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'multi_session',
      name: 'Sessions per client',
      description:
        "Challenges a client that opens more sessions than allowed, as bots dropping their cookies do. Needs the session id the middleware's sessionId option reads from the app's sessions; people behind one shared address share the limit. One counter write per request with a session.",
      kind: StageKind.Filter,
      verdicts: [Action.Challenge],
      cost: StageCost.Counters,
      settings: ['filters.multi_session.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    if (visitor.sessionId === null || visitor.sessionId === '') {
      return null;
    }

    const position = await this.counters.touch(this.pool(visitor), visitor.sessionId, this.window);

    if (position <= this.limit) {
      return null;
    }

    return Verdict.challenge(Reason.TooManySessions, { context: { limit: this.limit, period: this.window } });
  }

  reset(visitor: Visitor): Promise<void> {
    return this.counters.forgetPool(this.pool(visitor));
  }

  private pool(visitor: Visitor): string {
    return `shieldon:sessions:${IpAddress.clientKey(visitor.ip, this.ipv6Prefix)}`;
  }
}

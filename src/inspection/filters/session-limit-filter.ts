import type { CounterStore } from '../../contracts/counter-store.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { IpAddress } from '../../net/ip-address.js';
import { assertInt } from '../../support/php.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';

/** The settings of a SessionLimitFilter (PHP named arguments). */
export interface SessionLimitFilterOptions {
  /** Visitors online at once. Default 1000. */
  limit?: number;
  /** Seconds a visitor stays online after their last request. Default 300. */
  period?: number;
  ipv6Prefix?: number;
}

/**
 * Caps how many visitors are online at once; the rest wait in a queue.
 *
 * A visitor is online from their first request until `period` seconds
 * after their last. Visitors are admitted in arrival order: the first
 * `limit` are let through, later ones get a queue verdict whose `position`
 * context says how many visitors are ahead of them. As online visitors
 * leave, queued ones move up.
 *
 * Visitors are identified by session id, or by client (an IPv4 address or
 * an IPv6 network of `ipv6Prefix` bits) when they have none. A new session
 * id (after login, for instance) joins at the end.
 *
 * A session id is whatever the application's session layer hands out, and
 * frameworks start a fresh session for every request without a session
 * cookie. A bot that drops cookies therefore takes a new seat on every
 * request and can fill the pool from a handful of addresses, queueing every
 * real visitor; 2.x behaved the same. Run this filter behind the frequency
 * filter, and size the frequency limits with that in mind.
 *
 * 2.x let in only `limit` - 1 visitors; this filter lets in exactly `limit`.
 */
export class SessionLimitFilter implements Stage {
  private readonly limit: number;
  private readonly period: number;
  private readonly ipv6Prefix: number;

  /**
   * @throws {InvalidArgumentError} when a number is below one.
   */
  constructor(
    private readonly counters: CounterStore,
    options: SessionLimitFilterOptions = {},
  ) {
    const { limit = 1000, period = 300, ipv6Prefix = 64 } = options;
    IpAddress.assertIpv6Prefix(ipv6Prefix);
    assertInt(limit, 'limit');
    assertInt(period, 'period');

    if (limit < 1 || period < 1) {
      throw new InvalidArgumentError('The online limit and period must be at least 1.');
    }

    this.limit = limit;
    this.period = period;
    this.ipv6Prefix = ipv6Prefix;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'session_limit',
      name: 'Online visitors',
      description:
        'Lets a set number of visitors be online at once; the others wait in a queue and move up as visitors leave. Keep the frequency filter in front: a bot that drops its cookie takes a seat per request. One counter write per request.',
      kind: StageKind.Filter,
      verdicts: [Action.Queue],
      cost: StageCost.Counters,
      settings: ['filters.session_limit.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    const member =
      visitor.sessionId !== null && visitor.sessionId !== ''
        ? `session:${visitor.sessionId}`
        : `ip:${IpAddress.clientKey(visitor.ip, this.ipv6Prefix)}`;

    const position = await this.counters.touch('shieldon:online', member, this.period);

    if (position <= this.limit) {
      return null;
    }

    return Verdict.queue(Reason.OnlineLimitReached, { position: position - this.limit, limit: this.limit });
  }
}

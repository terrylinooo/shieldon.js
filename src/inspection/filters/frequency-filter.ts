import type { Clock } from '../../contracts/clock.js';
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
import { Window } from './window.js';

/** The limits of a FrequencyFilter; a limit left out or null is off (PHP named arguments). */
export interface FrequencyFilterOptions {
  perSecond?: number | null;
  perMinute?: number | null;
  perHour?: number | null;
  perDay?: number | null;
  ipv6Prefix?: number;
}

interface Limit {
  window: Window;
  limit: number;
  reason: Reason;
}

/**
 * Challenges clients that request pages too often.
 *
 * Each limit counts requests per client in a fixed window (a second, a
 * minute, an hour, a day); a request over any limit is challenged. Null
 * turns a limit off. Every request is counted in every window, so the
 * cost is one atomic increment per enabled limit.
 *
 * When several limits trip, the verdict reports the one that blocks the
 * client longest, so its `retry_after` is when every tripped window has
 * closed. Windows share the epoch as their origin, so that is the longest
 * tripped window. Context: `limit`, `period` (seconds) and `retry_after`
 * (seconds until that window closes).
 */
export class FrequencyFilter implements Stage, Resettable {
  private readonly limits: readonly Limit[];
  private readonly ipv6Prefix: number;

  /**
   * @throws {InvalidArgumentError} when a limit is below one.
   */
  constructor(counters: CounterStore, clock: Clock, options: FrequencyFilterOptions = {}) {
    const { ipv6Prefix = 64 } = options;
    IpAddress.assertIpv6Prefix(ipv6Prefix);

    const limits: Limit[] = [];

    for (const [seconds, limit, reason] of [
      [1, options.perSecond, Reason.SecondlyLimit],
      [60, options.perMinute, Reason.MinutelyLimit],
      [3600, options.perHour, Reason.HourlyLimit],
      [86400, options.perDay, Reason.DailyLimit],
    ] as const) {
      if (limit === undefined || limit === null) {
        continue;
      }

      assertInt(limit, 'limit');

      if (limit < 1) {
        throw new InvalidArgumentError(`Frequency limits must be at least 1 or null, ${String(limit)} given.`);
      }

      limits.push({ window: new Window(counters, clock, seconds), limit, reason });
    }

    this.limits = Object.freeze(limits);
    this.ipv6Prefix = ipv6Prefix;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'frequency',
      name: 'Request frequency',
      description:
        'Challenges a client (an IPv4 address or an IPv6 network) that sends more requests a second, a minute, an hour or a day than allowed. One counter write per limit on every request.',
      kind: StageKind.Filter,
      verdicts: [Action.Challenge],
      cost: StageCost.Counters,
      settings: ['filters.frequency.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    const client = IpAddress.clientKey(visitor.ip, this.ipv6Prefix);
    let tripped: { reason: Reason; limit: number; period: number; retryAfter: number } | null = null;

    // Every window is counted, even after one trips, so each stays accurate.
    for (const { window, limit, reason } of this.limits) {
      const [hits, retryAfter] = await window.hit('frequency', client);

      if (hits > limit && (tripped === null || retryAfter >= tripped.retryAfter)) {
        tripped = { reason, limit, period: window.seconds, retryAfter };
      }
    }

    if (tripped === null) {
      return null;
    }

    return Verdict.challenge(tripped.reason, {
      context: { limit: tripped.limit, period: tripped.period, retry_after: tripped.retryAfter },
    });
  }

  async reset(visitor: Visitor): Promise<void> {
    const client = IpAddress.clientKey(visitor.ip, this.ipv6Prefix);

    for (const { window } of this.limits) {
      await window.forget('frequency', client);
    }
  }
}

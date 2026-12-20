import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { Action } from '../enums/action.js';
import { RuleType } from '../enums/rule-type.js';
import { InvalidArgumentError } from '../errors.js';
import { LogQuery } from '../logs/log-query.js';
import { enumCases } from '../support/enum.js';
import { assertInt } from '../support/php.js';
import { limited } from '../support/promise.js';
import { DailyCount } from './daily-count.js';
import { DashboardStats } from './dashboard-stats.js';

const DAY = 86_400;

/**
 * The figures on the admin panel's dashboard: the active rules by type,
 * what the firewall did in the last day and the last `days` days, and how
 * many requests it stopped in each of those days.
 *
 * Days are the 24-hour spans ending with the current second, not calendar
 * days, so no time zone is involved: the panel labels them in the reader's
 * own. Every figure is one count on the stores, 3 + 2 x actions + `days`
 * in all (about twenty for a week, a hundred and more for MAX_DAYS), sent
 * CONCURRENCY at a time, so this belongs in the panel, never on the
 * request path.
 */
export class Dashboard {
  static readonly MAX_DAYS = 90;

  /** How many counts are sent at once, so a big period does not take every connection of a pool. */
  static readonly CONCURRENCY = 8;

  /**
   * @throws {InvalidArgumentError} when `days` is not between 1 and MAX_DAYS.
   */
  constructor(
    private readonly rules: RuleRepository,
    private readonly logs: LogRepository,
    private readonly clock: Clock,
    private readonly days = 7,
  ) {
    assertInt(days, 'days');

    if (days < 1 || days > Dashboard.MAX_DAYS) {
      throw new InvalidArgumentError(
        `The dashboard covers between 1 and ${String(Dashboard.MAX_DAYS)} days, ${String(days)} given.`,
      );
    }
  }

  async run(): Promise<DashboardStats> {
    const now = this.clock.now();
    // "until" is exclusive: end a second after now so the entries of
    // this very second are counted too.
    const end = Timestamp.of(now) + 1;
    const start = end - this.days * DAY;
    const days: number[] = [];

    for (let since = start; since < end; since += DAY) {
      days.push(since);
    }

    const types = enumCases(RuleType);
    const actions = enumCases(Action);
    const counts = await limited(
      [
        ...types.map((type) => () => this.rules.count(type)),
        ...actions.map((action) => () => this.count(end - DAY, end, action)),
        ...actions.map((action) => () => this.count(start, end, action)),
        ...days.map((since) => () => this.count(since, since + DAY)),
      ],
      Dashboard.CONCURRENCY,
    );
    const take = (length: number): number[] => counts.splice(0, length);
    const keyed = <K extends string>(keys: readonly K[]): Record<K, number> => {
      const values = take(keys.length);

      return Object.fromEntries(keys.map((key, index) => [key, values[index]])) as Record<K, number>;
    };

    const rules = keyed(types);
    const lastDay = keyed(actions);
    const period = keyed(actions);
    const daily = take(days.length).map((count, index) => new DailyCount(Timestamp.at(days[index] ?? 0), count));

    return new DashboardStats(now, this.days, rules, lastDay, period, daily);
  }

  private count(since: number, until: number, action: Action | null = null): Promise<number> {
    return this.logs.count(new LogQuery({ action, since: Timestamp.at(since), until: Timestamp.at(until) }));
  }
}

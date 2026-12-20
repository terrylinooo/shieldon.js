import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { InvalidArgumentError } from '../errors.js';
import { ExpiredPruned } from '../events/expired-pruned.js';

/**
 * The scheduled clean-up: delete rules that have expired and log entries
 * older than the retention. Never on the request path.
 */
export class PruneExpired {
  /** A hundred years: enough for any retention, small enough to subtract. */
  static readonly MAX_LOG_DAYS = 36_500;

  constructor(
    private readonly rules: RuleRepository,
    private readonly logs: LogRepository,
    private readonly clock: Clock,
    private readonly events: EventDispatcherInterface | null = null,
  ) {
    Object.freeze(this);
  }

  /**
   * @param logDays Days of logs to keep; null keeps them all.
   * @throws {InvalidArgumentError} (rejects) when `logDays` is below one or above MAX_LOG_DAYS.
   */
  async run(logDays: number | null): Promise<ExpiredPruned> {
    if (logDays !== null && !(Number.isSafeInteger(logDays) && logDays >= 1 && logDays <= PruneExpired.MAX_LOG_DAYS)) {
      throw new InvalidArgumentError(
        `Logs must be kept between 1 and ${String(PruneExpired.MAX_LOG_DAYS)} days, ${String(logDays)} given.`,
      );
    }

    const now = this.clock.now();
    const rules = await this.rules.prune(now);
    const logs = logDays === null ? 0 : await this.logs.prune(Timestamp.at(Timestamp.of(now) - logDays * 86400));
    const pruned = new ExpiredPruned(rules, logs);

    await this.events?.dispatch(pruned);

    return pruned;
  }
}

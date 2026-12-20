import { Timestamp } from '../clock/timestamp.js';
import type { Action } from '../enums/action.js';
import type { Reason } from '../enums/reason.js';
import { InvalidArgumentError } from '../errors.js';
import { IpAddress } from '../net/ip-address.js';
import { Paging } from '../storage/paging.js';
import type { LogEntry } from './log-entry.js';

/** The filters and the page of a LogQuery (PHP named arguments); every one optional. */
export interface LogQueryOptions {
  ip?: string | null;
  action?: Action | null;
  reason?: Reason | null;
  /** Inclusive, to the second. */
  since?: Date | null;
  /** Exclusive, to the second. */
  until?: Date | null;
  /** Default 50, between 1 and Paging.MAX_LIMIT. */
  limit?: number;
  /** Default 0. */
  offset?: number;
}

/**
 * Which log entries to read, and which page of them.
 *
 * Every filter is optional. `since` is inclusive and `until` exclusive, to
 * the second.
 */
export class LogQuery {
  /** The IP address in canonical form, or null for every address. */
  readonly ip: string | null;

  readonly action: Action | null;

  readonly reason: Reason | null;

  readonly since: Date | null;

  readonly until: Date | null;

  readonly limit: number;

  readonly offset: number;

  /**
   * @throws {InvalidArgumentError} when the IP is not valid, the limit is
   *   not between 1 and Paging.MAX_LIMIT or the offset is negative.
   */
  constructor(options: LogQueryOptions = {}) {
    const ip = options.ip ?? null;
    const canonical = ip === null ? null : IpAddress.canonical(ip);

    if (ip !== null && canonical === null) {
      throw new InvalidArgumentError(`"${ip}" is not a valid IP address.`);
    }

    const since = options.since ?? null;
    const until = options.until ?? null;
    this.ip = canonical;
    this.action = options.action ?? null;
    this.reason = options.reason ?? null;
    this.since = since === null ? null : Timestamp.truncate(since);
    this.until = until === null ? null : Timestamp.truncate(until);
    this.limit = options.limit ?? 50;
    this.offset = options.offset ?? 0;
    Paging.assert(this.limit, this.offset);
    Object.freeze(this);
  }

  /**
   * Whether an entry passes the filters. Stores that cannot filter in
   * their query language use this.
   */
  matches(entry: LogEntry): boolean {
    const at = Timestamp.of(entry.occurredAt);

    return (
      (this.ip === null || this.ip === entry.ip) &&
      (this.action === null || this.action === entry.action) &&
      (this.reason === null || this.reason === entry.reason) &&
      (this.since === null || at >= Timestamp.of(this.since)) &&
      (this.until === null || at < Timestamp.of(this.until))
    );
  }
}

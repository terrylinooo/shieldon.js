import type { LogEntry } from '../logs/log-entry.js';
import type { LogQuery } from '../logs/log-query.js';

/**
 * The record of what the firewall did to whom (2.x action logs).
 *
 * Entries are written off the request path (after the response, or by a
 * queue worker), never awaited by the visitor. Every method is
 * asynchronous: stores do I/O.
 */
export interface LogRepository {
  append(entry: LogEntry): Promise<void>;

  /** Entries matching the query, newest first, with their ids. */
  query(query: LogQuery): Promise<readonly LogEntry[]>;

  /** The number of entries matching the query, ignoring its limit and offset. */
  count(query: LogQuery): Promise<number>;

  /** Delete every entry that occurred before `cutoff`. Resolves to how many were deleted. */
  prune(cutoff: Date): Promise<number>;
}

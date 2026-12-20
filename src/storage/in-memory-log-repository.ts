import { Timestamp } from '../clock/timestamp.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { LogEntry } from '../logs/log-entry.js';
import type { LogQuery } from '../logs/log-query.js';
import { settle } from '../support/promise.js';

/** Newest first, then by id, highest first (PHP `[$b->occurredAt, $b->id] <=> [$a->occurredAt, $a->id]`). */
function newestFirst(a: LogEntry, b: LogEntry): number {
  return b.occurredAt.getTime() - a.occurredAt.getTime() || (b.id ?? 0) - (a.id ?? 0);
}

/**
 * A LogRepository that lives in the current Node process. Meant for tests;
 * entries are lost when the process ends.
 */
export class InMemoryLogRepository implements LogRepository {
  /** Entries by id, oldest first. */
  private entries = new Map<number, LogEntry>();

  private nextId = 1;

  append(entry: LogEntry): Promise<void> {
    return settle(() => {
      const id = this.nextId++;
      this.entries.set(id, entry.withId(id));
    });
  }

  query(query: LogQuery): Promise<readonly LogEntry[]> {
    return settle(() =>
      this.matching(query)
        .sort(newestFirst)
        .slice(query.offset, query.offset + query.limit),
    );
  }

  count(query: LogQuery): Promise<number> {
    return settle(() => this.matching(query).length);
  }

  prune(cutoff: Date): Promise<number> {
    return settle(() => {
      const before = this.entries.size;
      const at = Timestamp.of(cutoff);
      this.entries = new Map([...this.entries].filter(([, entry]) => Timestamp.of(entry.occurredAt) >= at));

      return before - this.entries.size;
    });
  }

  private matching(query: LogQuery): LogEntry[] {
    return [...this.entries.values()].filter((entry) => query.matches(entry));
  }
}

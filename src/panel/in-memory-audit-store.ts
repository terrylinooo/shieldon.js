import { InvalidArgumentError } from '../errors.js';
import { auditRecord, type AuditQuery } from './audit-query.js';
import type { PanelAuditEntry, PanelAuditRecord, PanelAuditStore } from './panel-audit.js';

/**
 * The audit log in this process's memory, numbered from 1: lost on a
 * restart and not shared between processes. The panel's default; give it
 * a SqlAuditStore (Shieldon.panelOptions() does on a SQL database) to keep
 * the log. It keeps the newest `capacity` entries (10 000 by default) and
 * drops the oldest past that, so failed sign-ins from many addresses
 * cannot grow the process's memory without bound.
 *
 * @experimental Until the panel's audit log ships in full.
 */
export class InMemoryAuditStore implements PanelAuditStore {
  private readonly records: PanelAuditRecord[] = [];

  /** The next entry's id: ids are never reused, after a prune too. */
  private next = 1;

  /** How many entries it keeps by default. */
  static readonly CAPACITY = 10_000;

  /** @throws {InvalidArgumentError} when `capacity` is not a whole number of at least 1. */
  constructor(private readonly capacity: number = InMemoryAuditStore.CAPACITY) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new InvalidArgumentError('The audit log keeps a whole number of entries, at least 1.');
    }
  }

  record(entry: PanelAuditEntry): Promise<void> {
    this.records.push(auditRecord(this.next++, entry));

    if (this.records.length > this.capacity) {
      this.records.splice(0, this.records.length - this.capacity);
    }

    return Promise.resolve();
  }

  query(query: AuditQuery): Promise<PanelAuditRecord[]> {
    return Promise.resolve(
      this.records
        .filter((record) => query.matches(record))
        .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
        .slice(query.offset, query.offset + query.limit),
    );
  }

  count(query: AuditQuery): Promise<number> {
    return Promise.resolve(this.records.filter((record) => query.matches(record)).length);
  }

  prune(before: number): Promise<number> {
    const kept = this.records.filter((record) => record.createdAt >= before);
    const pruned = this.records.length - kept.length;

    this.records.splice(0, this.records.length, ...kept);

    return Promise.resolve(pruned);
  }
}

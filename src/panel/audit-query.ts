import { auditEventResource, type AuditEvent } from '../enums/audit-event.js';
import { Paging } from '../storage/paging.js';
import type { PanelAuditEntry, PanelAuditRecord } from './panel-audit.js';

/** The filters and the page of an AuditQuery; every one optional. */
export interface AuditQueryOptions {
  /** Part of the name an entry was recorded under, in any case. */
  actor?: string | null;
  /** The resource of the events ("rules"). */
  resource?: string | null;
  event?: AuditEvent | null;
  /** Unix seconds, inclusive. */
  since?: number | null;
  /** Unix seconds, exclusive. */
  until?: number | null;
  /** 50 by default, between 1 and Paging.MAX_LIMIT. */
  limit?: number;
  offset?: number;
}

/** The longest texts an entry keeps, in characters (PHP `AuditStore::add()`). */
const LIMITS = { actorId: 64, actorName: 191, target: 255, ip: 45, userAgent: 512 } as const;

function cut(text: string, length: number): string;
function cut(text: string | null, length: number): string | null;
function cut(text: string | null, length: number): string | null {
  return text === null ? null : Array.from(text).slice(0, length).join('');
}

/**
 * An entry as the stores keep it: numbered, with its resource, its texts
 * cut to the lengths the PHP store keeps.
 *
 * @internal Not exported from the package root.
 */
export function auditRecord(id: number, entry: PanelAuditEntry): PanelAuditRecord {
  return {
    id,
    event: entry.event,
    resource: auditEventResource(entry.event),
    actor: {
      type: entry.actor.type,
      id: cut(entry.actor.id, LIMITS.actorId),
      name: cut(entry.actor.name, LIMITS.actorName),
    },
    target: cut(entry.target, LIMITS.target),
    before: entry.before,
    after: entry.after,
    ip: cut(entry.ip, LIMITS.ip),
    userAgent: cut(entry.userAgent, LIMITS.userAgent),
    createdAt: entry.createdAt,
  };
}

/**
 * Which audit log entries to read, and which page of them (PHP
 * `AuditQuery`). `since` is inclusive and `until` exclusive.
 *
 * @experimental Until the panel's audit log ships in full.
 */
export class AuditQuery {
  /** Trimmed; null for every actor, as an empty one is. */
  readonly actor: string | null;

  readonly resource: string | null;

  readonly event: AuditEvent | null;

  readonly since: number | null;

  readonly until: number | null;

  readonly limit: number;

  readonly offset: number;

  /**
   * @throws {InvalidArgumentError} when the limit is not between 1 and Paging.MAX_LIMIT or the offset is negative.
   */
  constructor(options: AuditQueryOptions = {}) {
    const actor = options.actor?.trim() ?? '';

    this.actor = actor === '' ? null : actor;
    this.resource = options.resource ?? null;
    this.event = options.event ?? null;
    this.since = options.since ?? null;
    this.until = options.until ?? null;
    this.limit = options.limit ?? 50;
    this.offset = options.offset ?? 0;
    Paging.assert(this.limit, this.offset);
    Object.freeze(this);
  }

  /** Whether a stored entry passes the filters, for a store that cannot filter in its query language. */
  matches(record: PanelAuditRecord): boolean {
    return (
      (this.actor === null || record.actor.name.toLowerCase().includes(this.actor.toLowerCase())) &&
      (this.resource === null || record.resource === this.resource) &&
      (this.event === null || record.event === this.event) &&
      (this.since === null || record.createdAt >= this.since) &&
      (this.until === null || record.createdAt < this.until)
    );
  }
}

import { AuditActorType } from '../enums/audit-actor-type.js';
import { AuditEvent } from '../enums/audit-event.js';
import type { Database } from '../storage/sql/database.js';
import { Paging } from '../storage/paging.js';
import { int, text } from '../storage/sql/rows.js';
import type { SqlRow, SqlValue } from '../storage/sql/sql-connection.js';
import { enumTryFrom } from '../support/enum.js';
import { auditRecord, type AuditQuery } from './audit-query.js';
import type { PanelAuditEntry, PanelAuditRecord, PanelAuditStore } from './panel-audit.js';
import { panelTable } from './panel-sql-schema.js';

const COLUMNS = [
  'actor_type',
  'actor_id',
  'actor_name',
  'event',
  'resource',
  'target',
  'before_json',
  'after_json',
  'ip',
  'user_agent',
  'created_at',
] as const;

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : text(value);
}

/** A JSON object of the table, or null for none or anything else. */
function decode(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined) {
    return null;
  }

  try {
    const decoded: unknown = JSON.parse(text(value));

    return typeof decoded === 'object' && decoded !== null && !Array.isArray(decoded)
      ? (decoded as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function fromRow(row: SqlRow): PanelAuditRecord {
  return {
    id: int(row['id']),
    actor: {
      type: enumTryFrom(AuditActorType, row['actor_type']) ?? AuditActorType.Guest,
      id: nullableText(row['actor_id']),
      name: text(row['actor_name']),
    },
    // An event this version does not know (a newer one wrote it) reads as it is.
    event: (enumTryFrom(AuditEvent, row['event']) ?? text(row['event'])) as AuditEvent,
    resource: text(row['resource']),
    target: nullableText(row['target']),
    before: decode(row['before_json']),
    after: decode(row['after_json']),
    ip: nullableText(row['ip']),
    userAgent: nullableText(row['user_agent']),
    createdAt: int(row['created_at']),
  };
}

/**
 * The audit log in a SQL database, in the `panel_audit` table
 * PanelSqlSchema creates (PHP `AuditStore`, `shieldon_audit`). `before`
 * and `after` are JSON; times are Unix seconds.
 *
 * @experimental Until the panel's audit log ships in full.
 */
export class SqlAuditStore implements PanelAuditStore {
  constructor(private readonly db: Database) {}

  async record(entry: PanelAuditEntry): Promise<void> {
    const record = auditRecord(0, entry);
    const values: SqlValue[] = [
      record.actor.type,
      record.actor.id,
      record.actor.name,
      record.event,
      record.resource,
      record.target,
      record.before === null ? null : JSON.stringify(record.before),
      record.after === null ? null : JSON.stringify(record.after),
      record.ip,
      record.userAgent,
      record.createdAt,
    ];

    await this.db.run(
      `INSERT INTO ${this.table()} (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`,
      values,
    );
  }

  async query(query: AuditQuery): Promise<PanelAuditRecord[]> {
    // Checked again: they are spliced into the SQL.
    Paging.assert(query.limit, query.offset);
    const [where, params] = SqlAuditStore.filter(query);
    const rows = await this.db.all(
      `SELECT id, ${COLUMNS.join(', ')} FROM ${this.table()} WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ${String(query.limit)} OFFSET ${String(query.offset)}`,
      params,
    );

    return rows.map(fromRow);
  }

  async count(query: AuditQuery): Promise<number> {
    const [where, params] = SqlAuditStore.filter(query);

    return int(await this.db.value(`SELECT COUNT(*) FROM ${this.table()} WHERE ${where}`, params));
  }

  async prune(before: number): Promise<number> {
    const { changes } = await this.db.run(`DELETE FROM ${this.table()} WHERE created_at < ?`, [before]);

    return changes;
  }

  private static filter(query: AuditQuery): [string, SqlValue[]] {
    const conditions = ['1 = 1'];
    const params: SqlValue[] = [];
    // Part of the name, in any case, as text: "!", "%" and "_" are
    // escaped, with an escape character every database takes.
    const actor =
      query.actor === null ? null : `%${query.actor.toLowerCase().replace(/[!%_]/g, (character) => `!${character}`)}%`;
    const filters: [string, SqlValue][] = [
      ["LOWER(actor_name) LIKE ? ESCAPE '!'", actor],
      ['resource = ?', query.resource],
      ['event = ?', query.event],
      ['created_at >= ?', query.since],
      ['created_at < ?', query.until],
    ];

    for (const [condition, value] of filters) {
      if (value !== null) {
        conditions.push(condition);
        params.push(value);
      }
    }

    return [conditions.join(' AND '), params];
  }

  private table(): string {
    return panelTable(this.db, 'panel_audit');
  }
}

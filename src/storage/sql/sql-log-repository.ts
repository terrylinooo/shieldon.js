import { Timestamp } from '../../clock/timestamp.js';
import type { LogRepository } from '../../contracts/log-repository.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { LogEntry } from '../../logs/log-entry.js';
import type { LogQuery } from '../../logs/log-query.js';
import { Paging } from '../paging.js';
import type { Database } from './database.js';
import type { SqlRow, SqlValue } from './sql-connection.js';
import { enumFrom, int, text } from './rows.js';

const COLUMNS = ['ip', 'action', 'reason', 'detail', 'method', 'path', 'user_agent', 'occurred_at'] as const;

/**
 * A LogRepository in a SQL database.
 */
export class SqlLogRepository implements LogRepository {
  constructor(private readonly db: Database) {}

  async append(entry: LogEntry): Promise<void> {
    await this.db.run(
      `INSERT INTO ${this.table()} (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`,
      [
        entry.ip,
        entry.action,
        entry.reason,
        entry.detail,
        entry.method,
        entry.path,
        entry.userAgent,
        Timestamp.of(entry.occurredAt),
      ],
    );
  }

  async query(query: LogQuery): Promise<readonly LogEntry[]> {
    // LogQuery checked these already; checked again here because they are
    // spliced into the SQL and a JavaScript caller may pass a look-alike.
    Paging.assert(query.limit, query.offset);
    const [where, params] = SqlLogRepository.filter(query);
    const rows = await this.db.all(
      `SELECT id, ${COLUMNS.join(', ')} FROM ${this.table()} WHERE ${where} ORDER BY occurred_at DESC, id DESC LIMIT ${String(query.limit)} OFFSET ${String(query.offset)}`,
      params,
    );

    return rows.map((row) => SqlLogRepository.entry(row));
  }

  async count(query: LogQuery): Promise<number> {
    const [where, params] = SqlLogRepository.filter(query);

    return int(await this.db.value(`SELECT COUNT(*) FROM ${this.table()} WHERE ${where}`, params));
  }

  async prune(cutoff: Date): Promise<number> {
    const { changes } = await this.db.run(`DELETE FROM ${this.table()} WHERE occurred_at < ?`, [Timestamp.of(cutoff)]);

    return changes;
  }

  private static filter(query: LogQuery): [string, SqlValue[]] {
    const conditions = ['1 = 1'];
    const params: SqlValue[] = [];
    const filters: [string, SqlValue][] = [
      ['ip = ?', query.ip],
      ['action = ?', query.action],
      ['reason = ?', query.reason],
      ['occurred_at >= ?', query.since === null ? null : Timestamp.of(query.since)],
      ['occurred_at < ?', query.until === null ? null : Timestamp.of(query.until)],
    ];

    for (const [condition, value] of filters) {
      if (value !== null) {
        conditions.push(condition);
        params.push(value);
      }
    }

    return [conditions.join(' AND '), params];
  }

  private static entry(row: SqlRow): LogEntry {
    return new LogEntry(
      text(row['ip']),
      enumFrom(Action, 'Action', text(row['action'])),
      row['reason'] === null ? null : enumFrom(Reason, 'Reason', text(row['reason'])),
      Timestamp.at(int(row['occurred_at'])),
      {
        detail: row['detail'] === null ? null : text(row['detail']),
        method: text(row['method']),
        path: text(row['path']),
        userAgent: text(row['user_agent']),
        id: int(row['id']),
      },
    );
  }

  private table(): string {
    return this.db.table('logs');
  }
}

import { SystemClock } from '../../clock/system-clock.js';
import { Timestamp } from '../../clock/timestamp.js';
import type { Clock } from '../../contracts/clock.js';
import type { RuleRepository } from '../../contracts/rule-repository.js';
import { Dialect, dialectUpsert } from '../../enums/dialect.js';
import { Reason } from '../../enums/reason.js';
import { RuleType } from '../../enums/rule-type.js';
import { Rule } from '../../rules/rule.js';
import { Paging } from '../paging.js';
import type { Database } from './database.js';
import { RuleSql } from './rule-sql.js';
import { enumFrom, int, nullableInt, text } from './rows.js';
import type { SqlRow, SqlValue } from './sql-connection.js';

const COLUMNS = ['ip', 'type', 'reason', 'created_at', 'expires_at', 'attempts', 'last_attempt_at'] as const;

/**
 * A RuleRepository in a SQL database. find() is one primary key lookup.
 */
export class SqlRuleRepository implements RuleRepository {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock = new SystemClock(),
  ) {}

  async find(ip: string): Promise<Rule | null> {
    const [row] = await this.db.all(
      `SELECT ${COLUMNS.join(', ')} FROM ${this.table()} WHERE ip = ? AND ${RuleSql.ACTIVE}`,
      [ip, this.now()],
    );

    return row === undefined ? null : SqlRuleRepository.rule(row);
  }

  async save(rule: Rule): Promise<void> {
    await this.db.run(dialectUpsert(this.db.dialect, this.table(), COLUMNS, ['ip'], COLUMNS.slice(1)), [
      rule.ip,
      rule.type,
      rule.reason,
      Timestamp.of(rule.createdAt),
      rule.expiresAt === null ? null : Timestamp.of(rule.expiresAt),
      rule.attempts,
      rule.lastAttemptAt === null ? null : Timestamp.of(rule.lastAttemptAt),
    ]);
  }

  async delete(ip: string, ...types: RuleType[]): Promise<boolean> {
    const filter = types.length === 0 ? '' : ` AND type IN (${types.map(() => '?').join(', ')})`;
    const { changes } = await this.db.run(`DELETE FROM ${this.table()} WHERE ip = ?${filter}`, [ip, ...types]);

    return changes > 0;
  }

  async recordAttempt(ip: string, within: number, resetAfter: number): Promise<number> {
    const now = this.now();
    const update = RuleSql.recordAttempt(this.table());
    const params = RuleSql.recordAttemptParams(ip, now, within, resetAfter);

    if (this.db.dialect === Dialect.PostgreSql) {
      return int(await this.db.value(`${update} RETURNING attempts`, params));
    }

    return int(
      await this.db.atomically(async (db) => {
        await db.run(update, params);

        // The update holds the row lock until commit, so this reads its result.
        return db.value(`SELECT attempts FROM ${this.table()} WHERE ip = ? AND ${RuleSql.ACTIVE}`, [ip, now]);
      }),
    );
  }

  async escalate(ip: string): Promise<boolean> {
    const { changes } = await this.db.run(RuleSql.escalate(this.table()), RuleSql.escalateParams(ip, this.now()));

    return changes > 0;
  }

  async lift(ip: string): Promise<boolean> {
    const { changes } = await this.db.run(
      `DELETE FROM ${this.table()} WHERE ip = ? AND type = ? AND ${RuleSql.ACTIVE}`,
      [ip, RuleType.TemporaryDeny, this.now()],
    );

    return changes > 0;
  }

  async list(type: RuleType | null = null, limit = 50, offset = 0): Promise<readonly Rule[]> {
    Paging.assert(limit, offset);
    const [where, params] = this.filter(type);
    const rows = await this.db.all(
      `SELECT ${COLUMNS.join(', ')} FROM ${this.table()} WHERE ${where} ORDER BY created_at DESC, ip ASC LIMIT ${String(limit)} OFFSET ${String(offset)}`,
      params,
    );

    return rows.map((row) => SqlRuleRepository.rule(row));
  }

  async count(type: RuleType | null = null): Promise<number> {
    const [where, params] = this.filter(type);

    return int(await this.db.value(`SELECT COUNT(*) FROM ${this.table()} WHERE ${where}`, params));
  }

  async edgeBans(manual: boolean, limit: number, after: Rule | null = null): Promise<readonly Rule[]> {
    Paging.assert(limit, 0);
    const filter = this.filter(RuleType.Deny);
    let where = filter[0] + (manual ? ' AND reason = ?' : ' AND reason <> ? AND expires_at IS NULL');
    const params = [...filter[1], Reason.ManualBan];

    if (after !== null) {
      where += ' AND (created_at < ? OR (created_at = ? AND ip > ?))';
      const at = Timestamp.of(after.createdAt);
      params.push(at, at, after.ip);
    }

    const rows = await this.db.all(
      `SELECT ${COLUMNS.join(', ')} FROM ${this.table()} WHERE ${where} ORDER BY created_at DESC, ip ASC LIMIT ${String(limit)}`,
      params,
    );

    return rows.map((row) => SqlRuleRepository.rule(row));
  }

  async countEdgeBans(): Promise<number> {
    const [where, params] = this.filter(RuleType.Deny);

    return int(
      await this.db.value(
        `SELECT COUNT(*) FROM ${this.table()} WHERE ${where} AND (reason = ? OR expires_at IS NULL)`,
        [...params, Reason.ManualBan],
      ),
    );
  }

  async prune(cutoff: Date): Promise<number> {
    const { changes } = await this.db.run(
      `DELETE FROM ${this.table()} WHERE expires_at IS NOT NULL AND expires_at <= ?`,
      [Timestamp.of(cutoff)],
    );

    return changes;
  }

  private filter(type: RuleType | null): [string, SqlValue[]] {
    return type === null ? [RuleSql.ACTIVE, [this.now()]] : [`${RuleSql.ACTIVE} AND type = ?`, [this.now(), type]];
  }

  private static rule(row: SqlRow): Rule {
    return new Rule(
      text(row['ip']),
      enumFrom(RuleType, 'RuleType', text(row['type'])),
      enumFrom(Reason, 'Reason', text(row['reason'])),
      Timestamp.at(int(row['created_at'])),
      Timestamp.nullable(nullableInt(row['expires_at'])),
      int(row['attempts']),
      Timestamp.nullable(nullableInt(row['last_attempt_at'])),
    );
  }

  private table(): string {
    return this.db.table('rules');
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }
}

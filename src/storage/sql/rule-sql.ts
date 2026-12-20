import { RuleType } from '../../enums/rule-type.js';
import type { SqlValue } from './sql-connection.js';

/**
 * The SQL of the rule repository's atomic writes, as PHP shares it between
 * PdoRuleRepository and the Laravel EloquentRuleRepository. Every value is
 * a bound parameter; the table name comes already quoted (and prefixed)
 * from the caller.
 *
 * @internal Not exported from the package root.
 */
export class RuleSql {
  /** The condition for a rule that has not expired; binds the current time. */
  static readonly ACTIVE = '(expires_at IS NULL OR expires_at > ?)';

  /**
   * RuleRepository.recordAttempt() in one statement, which decides from
   * the stored values so concurrent attempts each count. MySQL evaluates
   * SET left to right, so attempts must come before last_attempt_at
   * changes. Bind recordAttemptParams().
   */
  static recordAttempt(table: string): string {
    return `UPDATE ${table} SET
                attempts = CASE
                    WHEN ? - COALESCE(last_attempt_at, created_at) <= ? THEN attempts + 1
                    WHEN ? - COALESCE(last_attempt_at, created_at) > ? THEN 0
                    ELSE attempts
                END,
                last_attempt_at = ?
            WHERE ip = ? AND ${RuleSql.ACTIVE}`;
  }

  static recordAttemptParams(ip: string, now: number, within: number, resetAfter: number): SqlValue[] {
    return [now, within, now, resetAfter, now, ip, now];
  }

  /**
   * RuleRepository.escalate(): the active temporary ban of an address
   * becomes Rule.escalated(), and nothing else changes, in one conditional
   * statement. Bind escalateParams().
   */
  static escalate(table: string): string {
    return `UPDATE ${table} SET type = ?, expires_at = NULL, created_at = ?, attempts = 0, last_attempt_at = ?
            WHERE ip = ? AND type = ? AND ${RuleSql.ACTIVE}`;
  }

  static escalateParams(ip: string, now: number): SqlValue[] {
    return [RuleType.Deny, now, now, ip, RuleType.TemporaryDeny, now];
  }
}

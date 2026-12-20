import type { Action } from '../enums/action.js';
import type { RuleType } from '../enums/rule-type.js';
import type { DailyCount } from './daily-count.js';

/**
 * The dashboard's figures at one moment; see Dashboard.
 */
export class DashboardStats {
  readonly generatedAt: Date;

  /**
   * @param days How many days `period` and `daily` cover.
   * @param rules Active rules by type.
   * @param lastDay Logged entries of the last 24 hours by action.
   * @param period Logged entries of the last `days` days by action.
   * @param daily Logged entries per 24 hours, oldest first.
   */
  constructor(
    generatedAt: Date,
    readonly days: number,
    readonly rules: Readonly<Record<RuleType, number>>,
    readonly lastDay: Readonly<Record<Action, number>>,
    readonly period: Readonly<Record<Action, number>>,
    readonly daily: readonly DailyCount[],
  ) {
    this.generatedAt = new Date(generatedAt.getTime());
    Object.freeze(rules);
    Object.freeze(lastDay);
    Object.freeze(period);
    Object.freeze(daily);
    Object.freeze(this);
  }
}

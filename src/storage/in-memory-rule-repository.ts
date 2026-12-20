import { SystemClock } from '../clock/system-clock.js';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { Reason } from '../enums/reason.js';
import { RuleType } from '../enums/rule-type.js';
import type { Rule } from '../rules/rule.js';
import { settle } from '../support/promise.js';
import { Paging } from './paging.js';

/** Newest first, then by address (PHP `[$b->createdAt, $a->ip] <=> [$a->createdAt, $b->ip]`). */
function newestFirst(a: Rule, b: Rule): number {
  return b.createdAt.getTime() - a.createdAt.getTime() || compareStrings(a.ip, b.ip);
}

/** PHP's `<=>` on two strings: byte order, which is code unit order for these ASCII addresses. */
function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A RuleRepository that lives in the current Node process. Meant for
 * tests; rules are lost when the process ends.
 */
export class InMemoryRuleRepository implements RuleRepository {
  private rules = new Map<string, Rule>();

  constructor(private readonly clock: Clock = new SystemClock()) {}

  find(ip: string): Promise<Rule | null> {
    return settle(() => this.active(ip));
  }

  save(rule: Rule): Promise<void> {
    return settle(() => {
      this.rules.set(rule.ip, rule);
    });
  }

  delete(ip: string, ...types: RuleType[]): Promise<boolean> {
    return settle(() => {
      const rule = this.rules.get(ip);

      if (rule === undefined || (types.length > 0 && !types.includes(rule.type))) {
        return false;
      }

      return this.rules.delete(ip);
    });
  }

  recordAttempt(ip: string, within: number, resetAfter: number): Promise<number> {
    return settle(() => {
      const rule = this.active(ip)?.afterAttempt(this.clock.now(), within, resetAfter);

      if (rule === undefined) {
        return 0;
      }

      this.rules.set(ip, rule);

      return rule.attempts;
    });
  }

  escalate(ip: string): Promise<boolean> {
    return settle(() => {
      const rule = this.active(ip);

      if (rule?.type !== RuleType.TemporaryDeny) {
        return false;
      }

      this.rules.set(ip, rule.escalated(this.clock.now()));

      return true;
    });
  }

  lift(ip: string): Promise<boolean> {
    return settle(() => this.active(ip)?.type === RuleType.TemporaryDeny && this.rules.delete(ip));
  }

  list(type: RuleType | null = null, limit = 50, offset = 0): Promise<readonly Rule[]> {
    return settle(() => {
      Paging.assert(limit, offset);

      return this.all(type)
        .sort(newestFirst)
        .slice(offset, offset + limit);
    });
  }

  count(type: RuleType | null = null): Promise<number> {
    return settle(() => this.all(type).length);
  }

  edgeBans(manual: boolean, limit: number, after: Rule | null = null): Promise<readonly Rule[]> {
    return settle(() => {
      Paging.assert(limit, 0);

      return this.all(RuleType.Deny)
        .filter(
          (rule) =>
            (rule.reason === Reason.ManualBan) === manual &&
            (manual || rule.expiresAt === null) &&
            (after === null || InMemoryRuleRepository.isAfter(rule, after)),
        )
        .sort(newestFirst)
        .slice(0, limit);
    });
  }

  countEdgeBans(): Promise<number> {
    return settle(
      () =>
        this.all(RuleType.Deny).filter((rule) => rule.reason === Reason.ManualBan || rule.expiresAt === null).length,
    );
  }

  prune(cutoff: Date): Promise<number> {
    return settle(() => {
      const before = this.rules.size;
      this.rules = new Map([...this.rules].filter(([, rule]) => rule.isActiveAt(cutoff)));

      return before - this.rules.size;
    });
  }

  /** Whether `rule` comes after `after` in edgeBans() order (PHP `[$after->createdAt, $rule->ip] > [$rule->createdAt, $after->ip]`). */
  private static isAfter(rule: Rule, after: Rule): boolean {
    const created = Timestamp.of(after.createdAt) - Timestamp.of(rule.createdAt);

    return created > 0 || (created === 0 && compareStrings(rule.ip, after.ip) > 0);
  }

  private active(ip: string): Rule | null {
    const rule = this.rules.get(ip);

    return rule?.isActiveAt(this.clock.now()) === true ? rule : null;
  }

  private all(type: RuleType | null): Rule[] {
    const now = this.clock.now();

    return [...this.rules.values()].filter((rule) => rule.isActiveAt(now) && (type === null || rule.type === type));
  }
}

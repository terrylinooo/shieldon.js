import type { RuleRepository } from '../../src/contracts/rule-repository.js';
import type { RuleType } from '../../src/enums/rule-type.js';
import type { Rule } from '../../src/rules/rule.js';

/**
 * A rule store that counts the rules read out of it: `read` through
 * edgeBans(), `listed` through list() (PHP ReadCountingRules).
 */
export class ReadCountingRules implements RuleRepository {
  read = 0;

  listed = 0;

  constructor(private readonly inner: RuleRepository) {}

  find(ip: string): Promise<Rule | null> {
    return this.inner.find(ip);
  }

  save(rule: Rule): Promise<void> {
    return this.inner.save(rule);
  }

  delete(ip: string, ...types: RuleType[]): Promise<boolean> {
    return this.inner.delete(ip, ...types);
  }

  recordAttempt(ip: string, within: number, resetAfter: number): Promise<number> {
    return this.inner.recordAttempt(ip, within, resetAfter);
  }

  escalate(ip: string): Promise<boolean> {
    return this.inner.escalate(ip);
  }

  lift(ip: string): Promise<boolean> {
    return this.inner.lift(ip);
  }

  async list(type: RuleType | null = null, limit = 50, offset = 0): Promise<readonly Rule[]> {
    const rules = await this.inner.list(type, limit, offset);
    this.listed += rules.length;

    return rules;
  }

  count(type: RuleType | null = null): Promise<number> {
    return this.inner.count(type);
  }

  async edgeBans(manual: boolean, limit: number, after: Rule | null = null): Promise<readonly Rule[]> {
    const rules = await this.inner.edgeBans(manual, limit, after);
    this.read += rules.length;

    return rules;
  }

  countEdgeBans(): Promise<number> {
    return this.inner.countEdgeBans();
  }

  prune(cutoff: Date): Promise<number> {
    return this.inner.prune(cutoff);
  }
}

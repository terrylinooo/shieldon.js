import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Reason } from '../../src/enums/reason.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { ruleRepositoryContract } from '../contracts/rule-repository-contract.js';

// The PHP InMemoryStoresTest (stage 4) runs this contract with the other
// in-memory stores; the rule repository is needed by the detection stage.
let clock: FrozenClock;
let rules: InMemoryRuleRepository;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  rules = new InMemoryRuleRepository(clock);
});

describe('InMemoryRuleRepository', () => {
  ruleRepositoryContract(() => ({ rules, clock }));

  it('runs on the system clock by default', async () => {
    const live = new InMemoryRuleRepository();
    await live.save(Rule.deny('192.0.2.1', Reason.ManualBan, new Date()));

    expect((await live.find('192.0.2.1'))?.reason).toBe(Reason.ManualBan);
  });
});

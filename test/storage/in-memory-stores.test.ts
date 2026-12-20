import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Reason } from '../../src/enums/reason.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryEdgeStateRepository } from '../../src/storage/in-memory-edge-state-repository.js';
import { InMemoryLogRepository } from '../../src/storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { edgeStateRepositoryContract } from '../contracts/edge-state-repository-contract.js';
import { logRepositoryContract } from '../contracts/log-repository-contract.js';
import { ruleRepositoryContract } from '../contracts/rule-repository-contract.js';
import { settingsRepositoryContract } from '../contracts/settings-repository-contract.js';

let clock: FrozenClock;
let rules: InMemoryRuleRepository;
let logs: InMemoryLogRepository;
let settings: InMemorySettingsRepository;
let edgeState: InMemoryEdgeStateRepository;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_000);
  rules = new InMemoryRuleRepository(clock);
  logs = new InMemoryLogRepository();
  settings = new InMemorySettingsRepository();
  edgeState = new InMemoryEdgeStateRepository();
});

describe('rules', () => {
  ruleRepositoryContract(() => ({ rules, clock }));

  it('runs on the system clock by default', async () => {
    const live = new InMemoryRuleRepository();
    await live.save(Rule.deny('192.0.2.1', Reason.ManualBan, new Date()));

    expect((await live.find('192.0.2.1'))?.reason).toBe(Reason.ManualBan);
  });
});

describe('logs', () => {
  logRepositoryContract(() => ({ logs }));
});

describe('settings', () => {
  settingsRepositoryContract(() => ({ settings }));
});

describe('edge state', () => {
  edgeStateRepositoryContract(() => ({ edgeState }));
});

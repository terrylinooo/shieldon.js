/*
 * The contract's golden cases (contracts/panel/cases), replayed against
 * this panel: every case whose steps call only operations the panel
 * serves, each on a freshly loaded seed (replay.ts says how).
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readCase } from './contract.js';
import { replay } from './replay.js';
import { loadSeed } from './seed.js';
import { closeServers, contract } from './support.js';

afterEach(async () => {
  await closeServers();
});

const served = new Set((await loadSeed()).panel.operations.map((operation) => operation.operationId));

const cases = readdirSync(join(contract, 'cases'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => readCase(file.slice(0, -'.json'.length)))
  .map((recorded) => ({
    name: recorded.variant === 'default' ? recorded.operationId : `${recorded.operationId}--${recorded.variant}`,
    recorded,
    later: [...new Set(recorded.steps.map((step) => step.operationId))].filter((operation) => !served.has(operation)),
  }));

const replayed = cases.filter((item) => item.later.length === 0);

/**
 * The skipped cases of a served operation, replayed up to their first
 * step that calls a later operation: each step before it is compared as
 * recorded (the steps after it wait for their stage).
 */
const partial = cases
  .filter((item) => item.later.length > 0 && served.has(item.recorded.operationId))
  .map((item) => ({ ...item, steps: item.recorded.steps.findIndex((step) => !served.has(step.operationId)) }))
  .filter((item) => item.steps > 0);

/**
 * The cases of an operation served here that still call one served in a
 * later stage, with those operations: replayed once those are served.
 * Any other case of a served operation is replayed; the test below fails
 * when one is skipped without being listed here, or listed and no longer
 * skipped.
 */
const SKIPPED: Readonly<Record<string, readonly string[]>> = {
  confirmPassword: ['createUser'],
  'disableTwoFactor--required': ['updateTwoFactorPolicy'],
  'getShellHome--screen-dashboard': ['getDashboard', 'getEdge'],
  'getShellPage--screen-api-docs': ['getApiDocs', 'getRestOpenApi'],
  'getShellPage--screen-api-keys': ['listApiKeys'],
  'getShellPage--screen-approvals': ['listApprovals'],
  'getShellPage--screen-audit': ['listAudit'],
  'getShellPage--screen-components': ['getPipeline', 'getProbes', 'getSettings'],
  'getShellPage--screen-edge': ['getEdge', 'listEdgeRanges', 'getSettings'],
  'getShellPage--screen-edge-blocklist': ['getEdgeBlocklist'],
  'getShellPage--screen-edge-ranges': ['getEdgeRanges'],
  'getShellPage--screen-logs': ['listLogs'],
  'getShellPage--screen-rules': ['listRules'],
  'getShellPage--screen-settings': ['getSettings'],
  'getShellPage--screen-system': ['getSystem'],
  'getShellPage--screen-users': ['listUsers'],
  logout: ['getDashboard'],
  'verifyTwoFactor--recovery-code': ['listAudit'],
};

describe('the contract cases', () => {
  it('replays every case of the operations served here, but those listed as waiting for a later one', () => {
    const skipped = Object.fromEntries(
      cases
        .filter((item) => item.later.length > 0 && served.has(item.recorded.operationId))
        .map((item) => [item.name, item.later]),
    );

    expect(skipped).toEqual(SKIPPED);
    // The login page, the shell, the logo, signing in, sudo mode and the account, screens included.
    expect(replayed).toHaveLength(76);
    expect(replayed.map((item) => item.name)).toEqual(
      expect.arrayContaining(['getLoginPage--screen-login', 'getShellPage--screen-account', 'verifyTwoFactor']),
    );
  });

  for (const { name, recorded } of replayed) {
    it(name, async () => {
      expect(await replay(recorded, await loadSeed())).toEqual([]);
    });
  }
});

/**
 * The steps replayed of each skipped case: those before its first later
 * operation (`disableTwoFactor--required` starts with one, so none).
 */
const PARTIAL: Readonly<Record<string, number>> = {
  confirmPassword: 1,
  'getShellHome--screen-dashboard': 2,
  'getShellPage--screen-api-docs': 2,
  'getShellPage--screen-api-keys': 2,
  'getShellPage--screen-approvals': 2,
  'getShellPage--screen-audit': 2,
  'getShellPage--screen-components': 2,
  'getShellPage--screen-edge': 2,
  'getShellPage--screen-edge-blocklist': 2,
  'getShellPage--screen-edge-ranges': 2,
  'getShellPage--screen-logs': 2,
  'getShellPage--screen-rules': 2,
  'getShellPage--screen-settings': 2,
  'getShellPage--screen-system': 2,
  'getShellPage--screen-users': 2,
  logout: 1,
  'verifyTwoFactor--recovery-code': 2,
};

describe('the contract cases waiting for a later operation, up to its first step', () => {
  it('replays the steps before it of every listed case that has any', () => {
    expect(Object.fromEntries(partial.map((item) => [item.name, item.steps]))).toEqual(PARTIAL);
  });

  for (const { name, recorded, steps } of partial) {
    it(`${name} (${String(steps)} of ${String(recorded.steps.length)} steps)`, async () => {
      expect(await replay(recorded, await loadSeed(), steps)).toEqual([]);
    });
  }
});

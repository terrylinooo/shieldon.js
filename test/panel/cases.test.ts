/*
 * The contract's golden cases (contracts/panel/cases), replayed against
 * this panel: every case whose steps call only operations the panel
 * serves, each on a freshly loaded seed (replay.ts says how).
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { type CaseStep, readCase } from './contract.js';
import { portExpected, replay, signIn } from './replay.js';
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

/** How many cases replay whole. */
const REPLAYED = 193;

/** How many of them are the read-only pages' cases, screens included. */
const IN_SCOPE = 115;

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
  'getShellPage--screen-api-docs': ['getApiDocs', 'getRestOpenApi'],
  'getShellPage--screen-api-keys': ['listApiKeys'],
  'getShellPage--screen-approvals': ['listApprovals'],
};

/**
 * The operations of the read-only pages (P2a: the dashboard, rules, logs,
 * audit, users, settings and system; P2b: the edge firewalls, their
 * blocklists and ranges, the components and the probes), with the screen
 * cases that load them: each of their cases must replay, none may wait.
 */
const READ_ONLY = [
  'getDashboard',
  'listRules',
  'getRule',
  'listLogs',
  'listAudit',
  'listUsers',
  'getSettings',
  'getSystem',
  'runNetworkChecks',
  'getEdge',
  'testEdgeProvider',
  'getEdgeBlocklist',
  'listEdgeRanges',
  'getEdgeRanges',
  'checkEdgeRange',
  'getPipeline',
  'checkPipeline',
  'trialPipeline',
  'getProbes',
  'testProbe',
];

const READ_ONLY_SCREENS = [
  'getShellHome--screen-dashboard',
  'getShellPage--screen-rules',
  'getShellPage--screen-logs',
  'getShellPage--screen-audit',
  'getShellPage--screen-users',
  'getShellPage--screen-settings',
  'getShellPage--screen-system',
  'getShellPage--screen-edge',
  'getShellPage--screen-edge-blocklist',
  'getShellPage--screen-edge-ranges',
  'getShellPage--screen-components',
];

describe('the contract cases', () => {
  it('replays every case of the operations served here, but those listed as waiting for a later one', () => {
    const skipped = Object.fromEntries(
      cases
        .filter((item) => item.later.length > 0 && served.has(item.recorded.operationId))
        .map((item) => [item.name, item.later]),
    );

    expect(skipped).toEqual(SKIPPED);
    // The login page, the shell, the logo, signing in, sudo mode, the account, and the read-only pages, screens included.
    expect(replayed).toHaveLength(REPLAYED);
    expect(replayed.map((item) => item.name)).toEqual(
      expect.arrayContaining(['getLoginPage--screen-login', 'getShellPage--screen-account', 'verifyTwoFactor', ...READ_ONLY_SCREENS]),
    );
  });

  it('serves every read-only operation, and skips none of their cases', () => {
    for (const operationId of READ_ONLY) {
      expect(served.has(operationId), operationId).toBe(true);
    }

    const inScope = cases.filter(
      (item) => READ_ONLY.includes(item.recorded.operationId) || READ_ONLY_SCREENS.includes(item.name),
    );

    expect(inScope.filter((item) => item.later.length > 0).map((item) => item.name)).toEqual([]);
    expect(inScope).toHaveLength(IN_SCOPE);
  });

  it("compares a built-in stage's description as this port's own, and a component's as recorded", () => {
    const [step] = readCase('getPipeline').steps as [CaseStep];
    const stages = (portExpected(step).expected.body as { stages: { source: string; description: string }[] }).stages;
    const recorded = (step.expected.body as { stages: { description: string }[] }).stages;

    expect(stages.filter((stage) => stage.source === 'panel').map((stage) => stage.description)).toEqual([
      'The admin area of the old site moved; nobody should ask for it.',
      '',
    ]);
    expect(stages.filter((stage) => stage.source !== 'panel').every((stage) => stage.description === '<ecosystem>')).toBe(true);
    expect(recorded.some((stage) => stage.description.includes('shieldon:ban'))).toBe(true);
    const [settings] = readCase('getSettings').steps as [CaseStep];
    expect(portExpected(settings)).toBe(settings);
  });

  it("words the built-in stages' descriptions for this package, naming none of the PHP package's commands", async () => {
    const client = await signIn(await loadSeed(), readCase('getPipeline').actor.user);
    const [step] = readCase('getPipeline').steps as [CaseStep];
    const answer = await client.send(step.request);
    const stages = (JSON.parse(answer.text) as { stages: { id: string; source: string; description: string }[] }).stages;
    const builtin = stages.filter((stage) => stage.source === 'builtin');

    expect(builtin.map((stage) => stage.id)).toContain('rule_list');
    expect(builtin.filter((stage) => /artisan|shieldon:[a-z]|x-shieldon::|config\/shieldon\.php|Laravel|session middleware/.test(stage.description))).toEqual([]);
    expect(builtin.find((stage) => stage.id === 'honeypot')?.description).toContain('TrapGenerator');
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
  'getShellPage--screen-api-docs': 2,
  'getShellPage--screen-api-keys': 2,
  'getShellPage--screen-approvals': 2,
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

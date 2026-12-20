import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as entry from '../src/index.js';
import { VERSION, isPreRelease } from '../src/version.js';

const root = new URL('../', import.meta.url);

describe('version', () => {
  it('matches the version in package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { version: string };

    expect(VERSION).toBe(pkg.version);
  });

  it('exports exactly the public API from the package root', () => {
    // The complete list: a new root export is a semver commitment, so each
    // stage adds its names here on purpose. Internal helpers (isPreRelease,
    // parseIp, imageSize, assertInt, ...) never appear.
    expect(entry.VERSION).toBe(VERSION);
    expect(Object.keys(entry).sort()).toEqual([
      'AccessAction',
      'AccessResource',
      'Action',
      'AwsWafScope',
      'AzureMatchVariable',
      'AzureWafPolicyType',
      'Base32',
      'CachedResolver',
      'ChallengeOutcome',
      'ComponentAction',
      'ComponentMatch',
      'ConditionField',
      'ConditionOperator',
      'CountersReset',
      'EdgeExclusion',
      'EventDispatcher',
      'ExpiredPruned',
      'FindingSeverity',
      'ForwardConfirmation',
      'FrozenClock',
      'Hostname',
      'InvalidArgumentError',
      'InvalidLogoError',
      'IpAddress',
      'IpFamily',
      'IpRange',
      'IpSet',
      'Logo',
      'LogoFormat',
      'LogoProblem',
      'OrderProblem',
      'Permissions',
      'Reason',
      'RecoveryCodes',
      'Role',
      'RuleType',
      'RuntimeError',
      'SettingType',
      'SettingsUpdated',
      'ShieldonError',
      'StageCost',
      'StageKind',
      'StageSource',
      'SystemClock',
      'SystemResolver',
      'Timestamp',
      'Totp',
      'TrialOutcome',
      'TrustedEdge',
      'VERSION',
      'accessResourceActions',
      'accessResourcePermission',
      'componentActionVerdict',
      'conditionFieldOperators',
      'enumCases',
      'enumTryFrom',
      'listen',
      'logoFormatMimeType',
      'orderProblemNeedsConfirmation',
      'orderProblemSeverity',
      'roleGrant',
      'rolePreset',
      'stageCostRank',
      'trustedEdgeFromName',
      'trustedEdgeHeader',
      'trustedEdgeLabel',
      'trustedEdgeTrailingHops',
    ]);
  });

  it('treats 0.x and tagged versions as pre-releases', () => {
    expect(isPreRelease()).toBe(true);
    expect(isPreRelease('0.9.0')).toBe(true);
    expect(isPreRelease('3.0.0-beta.1')).toBe(true);
    expect(isPreRelease('3.0.0')).toBe(false);
  });
});

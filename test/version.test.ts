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
      'BanRequest',
      'Base32',
      'CachedResolver',
      'ChallengeOutcome',
      'ComponentAction',
      'ComponentMatch',
      'ConditionField',
      'ConditionOperator',
      'CookieFilter',
      'CountersReset',
      'DefaultCatalogue',
      'EdgeExclusion',
      'EdgeRanges',
      'Escalation',
      'EventDispatcher',
      'ExpiredPruned',
      'FindingSeverity',
      'ForwardConfirmation',
      'FrequencyFilter',
      'FrozenClock',
      'Glob',
      'HeaderRule',
      'HoneypotRule',
      'Hostname',
      'InMemoryCounterStore',
      'InMemoryRuleRepository',
      'InspectionPipeline',
      'InvalidArgumentError',
      'InvalidLogoError',
      'InvalidProbePatternError',
      'InvalidTrapFileError',
      'IpAddress',
      'IpFamily',
      'IpRange',
      'IpRule',
      'IpSet',
      'LogicError',
      'Logo',
      'LogoFormat',
      'LogoProblem',
      'MultiSessionFilter',
      'OrderProblem',
      'Permissions',
      'ProbeCatalogue',
      'ProbeMatch',
      'ProbePattern',
      'ProbeRule',
      'ProxyRanges',
      'RdnsRule',
      'Reason',
      'RecoveryCodes',
      'RefererFilter',
      'RequestPath',
      'RequestedBans',
      'Role',
      'Rule',
      'RuleListRule',
      'RuleType',
      'RuntimeError',
      'SessionLimitFilter',
      'SettingType',
      'SettingsUpdated',
      'ShieldonError',
      'StageCost',
      'StageDescription',
      'StageKind',
      'StageSource',
      'StaticAppRoutes',
      'SystemClock',
      'SystemResolver',
      'TemporaryBans',
      'Timestamp',
      'Totp',
      'Trap',
      'TrapFile',
      'TrapGenerator',
      'TrapSet',
      'TrialOutcome',
      'Tripwire',
      'TrustedBot',
      'TrustedBotRule',
      'TrustedEdge',
      'UserAgentRule',
      'VERSION',
      'Verdict',
      'Visitor',
      'VisitorFactory',
      'accessResourceActions',
      'accessResourcePermission',
      'componentActionVerdict',
      'conditionFieldOperators',
      'cryptoRandomizer',
      'describeStage',
      'describedStageOf',
      'enumCases',
      'enumTryFrom',
      'isResettable',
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

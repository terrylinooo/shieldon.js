import { describe, expect, it } from 'vitest';
import { AccessAction } from '../../src/enums/access-action.js';
import { AccessResource, accessResourceActions, accessResourcePermission } from '../../src/enums/access-resource.js';
import { Action } from '../../src/enums/action.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { AwsWafScope } from '../../src/enums/aws-waf-scope.js';
import { AzureMatchVariable } from '../../src/enums/azure-match-variable.js';
import { AzureWafPolicyType } from '../../src/enums/azure-waf-policy-type.js';
import { ChallengeOutcome } from '../../src/enums/challenge-outcome.js';
import { ComponentAction, componentActionVerdict } from '../../src/enums/component-action.js';
import { ComponentMatch } from '../../src/enums/component-match.js';
import { ConditionField, conditionFieldOperators } from '../../src/enums/condition-field.js';
import { ConditionOperator } from '../../src/enums/condition-operator.js';
import { EdgeExclusion } from '../../src/enums/edge-exclusion.js';
import { FindingSeverity } from '../../src/enums/finding-severity.js';
import { IpFamily } from '../../src/enums/ip-family.js';
import { LogoFormat, logoFormatMimeType } from '../../src/enums/logo-format.js';
import { LogoProblem } from '../../src/enums/logo-problem.js';
import { OrderProblem, orderProblemNeedsConfirmation, orderProblemSeverity } from '../../src/enums/order-problem.js';
import { Reason } from '../../src/enums/reason.js';
import { Role } from '../../src/enums/role.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { SettingType } from '../../src/enums/setting-type.js';
import { StageCost, stageCostRank } from '../../src/enums/stage-cost.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { StageSource } from '../../src/enums/stage-source.js';
import { TrialOutcome } from '../../src/enums/trial-outcome.js';
import {
  TrustedEdge,
  trustedEdgeFromName,
  trustedEdgeHeader,
  trustedEdgeLabel,
  trustedEdgeTrailingHops,
} from '../../src/enums/trusted-edge.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { enumCases, enumTryFrom } from '../../src/support/enum.js';

describe('enums', () => {
  it('keep the PHP backing values, in declaration order', () => {
    expect(enumCases(AccessAction)).toEqual(['view', 'create', 'update', 'delete', 'export', 'sync', 'test']);
    expect(enumCases(Action)).toEqual(['allow', 'deny', 'challenge', 'queue']);
    expect(enumCases(AlertKind)).toEqual([
      'ban_escalated',
      'temporary_ban',
      'manual_ban',
      'honeypot_ban',
      'probe_ban',
      'stage_ban',
    ]);
    expect(enumCases(AwsWafScope)).toEqual(['REGIONAL', 'CLOUDFRONT']);
    expect(enumCases(AzureMatchVariable)).toEqual(['SocketAddr', 'RemoteAddr']);
    expect(enumCases(AzureWafPolicyType)).toEqual(['front_door', 'application_gateway']);
    expect(enumCases(ChallengeOutcome)).toEqual(['passed', 'failed', 'denied']);
    expect(enumCases(ComponentAction)).toEqual(['allow', 'deny', 'challenge']);
    expect(enumCases(ComponentMatch)).toEqual(['all', 'any']);
    expect(enumCases(ConditionField)).toEqual(['path', 'method', 'header', 'user_agent', 'ip']);
    expect(enumCases(ConditionOperator)).toEqual(['equals', 'prefix', 'glob', 'contains', 'present', 'in_range']);
    expect(enumCases(EdgeExclusion)).toEqual(['reserved', 'never_block', 'allowed', 'trusted_bot', 'unsupported']);
    expect(enumCases(FindingSeverity)).toEqual(['error', 'warning']);
    expect(enumCases(IpFamily)).toEqual(['ipv4', 'ipv6']);
    expect(enumCases(LogoFormat)).toEqual(['png', 'jpeg', 'webp', 'svg']);
    expect(enumCases(LogoProblem)).toEqual(['too_large', 'unsupported', 'unsafe_svg']);
    expect(enumCases(Reason)).toHaveLength(19);
    expect(enumCases(Role)).toEqual(['owner', 'admin', 'operator', 'viewer']);
    expect(enumCases(RuleType)).toEqual(['allow', 'deny', 'temporary_deny']);
    expect(enumCases(SettingType)).toEqual([
      'bool',
      'int',
      'nullable_int',
      'string',
      'nullable_string',
      'strings',
      'ip_ranges',
      'names',
      'secret',
    ]);
    expect(enumCases(StageKind)).toEqual(['rule', 'filter', 'custom']);
    expect(enumCases(StageSource)).toEqual(['builtin', 'app', 'panel']);
    expect(enumCases(TrialOutcome)).toEqual(['off', 'skipped', 'passed', 'decided', 'not_reached']);
  });

  it('look values up as PHP tryFrom() does', () => {
    expect(enumTryFrom(RuleType, 'deny')).toBe(RuleType.Deny);
    expect(enumTryFrom(RuleType, 'DENY')).toBeNull();
    expect(enumTryFrom(RuleType, 0)).toBeNull();
  });

  it('give each access resource its actions and permission strings', () => {
    expect(accessResourceActions(AccessResource.Logs)).toEqual(['view', 'export']);
    expect(accessResourceActions(AccessResource.System)).toEqual(['view']);
    expect(accessResourcePermission(AccessResource.EdgeCredentials, AccessAction.Update)).toBe(
      'edge_credentials:update',
    );
  });

  it('turn a component action into a verdict', () => {
    expect(enumCases(ComponentAction).map(componentActionVerdict)).toEqual([
      Action.Allow,
      Action.Deny,
      Action.Challenge,
    ]);
  });

  it('list the operators of each condition field', () => {
    expect(
      Object.fromEntries(enumCases(ConditionField).map((field) => [field, conditionFieldOperators(field)])),
    ).toEqual({
      path: ['prefix', 'equals', 'glob'],
      method: ['equals'],
      header: ['present', 'equals', 'contains'],
      user_agent: ['contains', 'equals'],
      ip: ['in_range'],
    });
  });

  it('give each logo format its Content-Type', () => {
    expect(enumCases(LogoFormat).map(logoFormatMimeType)).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/svg+xml',
    ]);
  });

  it('rate the order problems', () => {
    const errors = enumCases(OrderProblem).filter((problem) => orderProblemSeverity(problem) === FindingSeverity.Error);
    const confirmations = enumCases(OrderProblem).filter(orderProblemNeedsConfirmation);

    expect(errors).toEqual(['allow_after_filter', 'manual_rules_shadowed', 'bans_skipped', 'allow_list_shadowed']);
    expect(confirmations).toEqual([
      'custom_bans_skipped',
      'custom_allow_before_ip',
      'stored_rules_off',
      'nothing_enabled',
    ]);
    expect(enumCases(OrderProblem)).toHaveLength(15);
  });

  // tests/Core/CoverageEdgesTest.php
  it('StageCost::rank orders costs from cheapest to dearest', () => {
    expect(stageCostRank(StageCost.Memory)).toBe(0);
    expect(stageCostRank(StageCost.Database)).toBe(1);
    expect(stageCostRank(StageCost.Counters)).toBe(2);
    expect(stageCostRank(StageCost.Dns)).toBe(3);
  });

  it('name the trusted edges, their headers and trailing hops', () => {
    expect(trustedEdgeFromName(' Cloudflare ')).toBe(TrustedEdge.Cloudflare);
    expect(trustedEdgeFromName('GCP')).toBe(TrustedEdge.Google);
    expect(trustedEdgeFromName('google')).toBe(TrustedEdge.Google);
    expect(() => trustedEdgeFromName(' Akamai ')).toThrow(
      new InvalidArgumentError(
        'The trusted proxy preset must be cloudflare, aws, google (or gcp) or azure, "akamai" given.',
      ),
    );
    expect(enumCases(TrustedEdge).map((edge) => [trustedEdgeHeader(edge), trustedEdgeTrailingHops(edge)])).toEqual([
      ['CF-Connecting-IP', 0],
      ['X-Forwarded-For', 0],
      ['X-Forwarded-For', 1],
      ['X-Azure-SocketIP', 0],
    ]);
    expect(enumCases(TrustedEdge).map(trustedEdgeLabel)).toEqual([
      'Cloudflare',
      'Amazon CloudFront',
      'Google Cloud Load Balancing',
      'Azure Front Door',
    ]);
  });
});

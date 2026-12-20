export { Firewall, VERSION, type FirewallOptions } from './firewall.js';

export { InvalidArgumentError, LogicError, RuntimeError, ShieldonError } from './errors.js';
export { enumCases, enumTryFrom } from './support/enum.js';

// Contracts
export type { Cache } from './contracts/cache.js';
export type { AppRoutes } from './contracts/app-routes.js';
export type { Clock } from './contracts/clock.js';
export type { CounterStore } from './contracts/counter-store.js';
export type { EventDispatcherInterface, StoppableEvent } from './contracts/event-dispatcher.js';
export type { FormPoster } from './contracts/form-poster.js';
export type { HostnameResolver } from './contracts/hostname-resolver.js';
export type { RuleRepository } from './contracts/rule-repository.js';
export type { SettingsRepository } from './contracts/settings-repository.js';

// Net
export { Hostname } from './net/hostname.js';
export { IpAddress } from './net/ip-address.js';
export { IpRange } from './net/ip-range.js';
export { IpSet } from './net/ip-set.js';

// HTTP
export { EdgeRanges, type EdgeRangesData, type ShippedRanges } from './http/edge-ranges.js';
export { ProxyRanges, type ProxyRangesOptions } from './http/proxy-ranges.js';
export { RequestPath } from './http/request-path.js';
export {
  VisitorFactory,
  type ForEdgeOptions,
  type HeaderValue,
  type RequestDescription,
  type VisitorFactoryOptions,
} from './http/visitor-factory.js';

// Inspection
export { BanRequest } from './inspection/ban-request.js';
export { describeStage, describedStageOf, type DescribedStage } from './inspection/described-stage.js';
export { InspectionPipeline } from './inspection/inspection-pipeline.js';
export { isResettable, type Resettable } from './inspection/resettable.js';
export type { Stage } from './inspection/stage.js';
export {
  StageDescription,
  type StageDescriptionOptions,
  type StageTranslation,
} from './inspection/stage-description.js';
export { Tripwire, type TripwireOptions } from './inspection/tripwire.js';
export { Verdict, type DenyOptions, type VerdictContext, type VerdictOptions } from './inspection/verdict.js';
export { Visitor, type HeaderInput, type VisitorOptions } from './inspection/visitor.js';
export { CookieFilter, type CookieFilterOptions } from './inspection/filters/cookie-filter.js';
export { FrequencyFilter, type FrequencyFilterOptions } from './inspection/filters/frequency-filter.js';
export { MultiSessionFilter, type MultiSessionFilterOptions } from './inspection/filters/multi-session-filter.js';
export { RefererFilter, type RefererFilterOptions } from './inspection/filters/referer-filter.js';
export { SessionLimitFilter, type SessionLimitFilterOptions } from './inspection/filters/session-limit-filter.js';
export { HeaderRule, type HeaderRuleOptions } from './inspection/rules/header-rule.js';
export { HoneypotRule, type HoneypotRuleOptions } from './inspection/rules/honeypot-rule.js';
export { IpRule, type IpRuleOptions } from './inspection/rules/ip-rule.js';
export { ProbeRule, type ProbeRuleOptions } from './inspection/rules/probe-rule.js';
export { RdnsRule, type RdnsRuleOptions } from './inspection/rules/rdns-rule.js';
export { RuleListRule } from './inspection/rules/rule-list-rule.js';
export { TrustedBot } from './inspection/rules/trusted-bot.js';
export { TrustedBotRule, type TrustedBotRuleOptions } from './inspection/rules/trusted-bot-rule.js';
export { UserAgentRule, type UserAgentRuleOptions } from './inspection/rules/user-agent-rule.js';

// Rules
export { Escalation, type EscalationOptions } from './rules/escalation.js';
export { RequestedBans, type RequestedBansOptions } from './rules/requested-bans.js';
export { Rule } from './rules/rule.js';
export { TemporaryBans } from './rules/temporary-bans.js';

// Probes
export { DefaultCatalogue } from './probes/default-catalogue.js';
export { InvalidProbePatternError } from './probes/invalid-probe-pattern.js';
export { ProbeCatalogue, type ProbeGroups } from './probes/probe-catalogue.js';
export { ProbeMatch } from './probes/probe-match.js';
export { ProbePattern } from './probes/probe-pattern.js';
export { StaticAppRoutes } from './probes/static-app-routes.js';

// Honeypot
export { InvalidTrapFileError } from './honeypot/invalid-trap-file.js';
export { Trap, type TrapData } from './honeypot/trap.js';
export { TrapFile } from './honeypot/trap-file.js';
export { TrapGenerator, cryptoRandomizer, type GenerateOptions, type Randomizer } from './honeypot/trap-generator.js';
export { TrapSet } from './honeypot/trap-set.js';

// Storage
export { InMemoryCounterStore } from './storage/in-memory-counter-store.js';
export { InMemoryRuleRepository } from './storage/in-memory-rule-repository.js';

// Components
export { Component, type ComponentData } from './components/component.js';
export { ComponentStage } from './components/component-stage.js';
export { Condition, type ConditionData, type ConditionOptions } from './components/condition.js';
export { Glob } from './components/glob.js';
export { InvalidComponentError } from './components/invalid-component.js';

// Pipeline
export { BuiltinStages } from './pipeline/builtin-stages.js';
export { OrderFinding } from './pipeline/order-finding.js';
export { OrderJudge } from './pipeline/order-judge.js';
export { PipelineEntry, type PipelineEntryOptions, type StageClass } from './pipeline/pipeline-entry.js';
export {
  PipelineLayout,
  type LayoutOverrides,
  type LayoutSettings,
  type StoredLayout,
} from './pipeline/pipeline-layout.js';
export { PipelineRefusedError } from './pipeline/pipeline-refused.js';
export { PipelineTrial, type TrialResult } from './pipeline/pipeline-trial.js';
export { TrialStep } from './pipeline/trial-step.js';

// Clock
export { FrozenClock } from './clock/frozen-clock.js';
export { SystemClock } from './clock/system-clock.js';
export { Timestamp } from './clock/timestamp.js';

// DNS
export { CachedResolver, type CachedResolverOptions } from './dns/cached-resolver.js';
export { ForwardConfirmation } from './dns/forward-confirmation.js';
export {
  SystemResolver,
  type ForwardLookup,
  type ReverseLookup,
  type SystemResolverOptions,
} from './dns/system-resolver.js';

// Dispatch and events
export {
  EventDispatcher,
  listen,
  type EventClass,
  type Listener,
  type ListenerEntry,
  type ListenerMap,
} from './dispatch/event-dispatcher.js';
export { BanEscalated } from './events/ban-escalated.js';
export { CountersReset } from './events/counters-reset.js';
export { ExpiredPruned } from './events/expired-pruned.js';
export { IpBanned } from './events/ip-banned.js';
export { SettingsUpdated } from './events/settings-updated.js';
export { VisitorBlocked } from './events/visitor-blocked.js';

// Access, auth, branding
export { Permissions } from './access/permissions.js';
export { Base32 } from './auth/base32.js';
export { RecoveryCodes } from './auth/recovery-codes.js';
export { Totp } from './auth/totp.js';
export { InvalidLogoError } from './branding/invalid-logo.js';
export { Logo } from './branding/logo.js';

// Enums
export { AccessAction } from './enums/access-action.js';
export { AccessResource, accessResourceActions, accessResourcePermission } from './enums/access-resource.js';
export { Action } from './enums/action.js';
export { AwsWafScope } from './enums/aws-waf-scope.js';
export { AzureMatchVariable } from './enums/azure-match-variable.js';
export { AzureWafPolicyType } from './enums/azure-waf-policy-type.js';
export { ChallengeOutcome } from './enums/challenge-outcome.js';
export { ComponentAction, componentActionVerdict } from './enums/component-action.js';
export { ComponentMatch } from './enums/component-match.js';
export { ConditionField, conditionFieldOperators } from './enums/condition-field.js';
export { ConditionOperator } from './enums/condition-operator.js';
export { EdgeExclusion } from './enums/edge-exclusion.js';
export { FindingSeverity } from './enums/finding-severity.js';
export { IpFamily } from './enums/ip-family.js';
export { LogoFormat, logoFormatMimeType } from './enums/logo-format.js';
export { LogoProblem } from './enums/logo-problem.js';
export { OrderProblem, orderProblemNeedsConfirmation, orderProblemSeverity } from './enums/order-problem.js';
export { Reason } from './enums/reason.js';
export { Role, roleGrant, rolePreset } from './enums/role.js';
export { RuleType } from './enums/rule-type.js';
export { SettingType } from './enums/setting-type.js';
export { StageCost, stageCostRank } from './enums/stage-cost.js';
export { StageKind } from './enums/stage-kind.js';
export { StageSource } from './enums/stage-source.js';
export { TrialOutcome } from './enums/trial-outcome.js';
export {
  TrustedEdge,
  trustedEdgeFromName,
  trustedEdgeHeader,
  trustedEdgeLabel,
  trustedEdgeTrailingHops,
} from './enums/trusted-edge.js';

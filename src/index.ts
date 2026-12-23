export { Firewall, VERSION, type FirewallOptions } from './firewall.js';

export { InvalidArgumentError, LogicError, RuntimeError, ShieldonError } from './errors.js';
export { enumCases, enumTryFrom } from './support/enum.js';

// Contracts
export type { Cache } from './contracts/cache.js';
export type { AlertSender } from './contracts/alert-sender.js';
export type { AlertWriter } from './contracts/alert-writer.js';
export type { AppRoutes } from './contracts/app-routes.js';
export type { Clock } from './contracts/clock.js';
export type { ComponentRepository } from './contracts/component-repository.js';
export type { CounterStore } from './contracts/counter-store.js';
export type { EdgeBlocklist } from './contracts/edge-blocklist.js';
export type { EdgeHttp } from './contracts/edge-http.js';
export type { EdgeStateRepository } from './contracts/edge-state-repository.js';
export type { EventDispatcherInterface, StoppableEvent } from './contracts/event-dispatcher.js';
export type { FormPoster } from './contracts/form-poster.js';
export type { HostnameResolver } from './contracts/hostname-resolver.js';
export type { HttpClient } from './contracts/http-client.js';
export type { LogRepository } from './contracts/log-repository.js';
export type { RuleRepository } from './contracts/rule-repository.js';
export type { SecretBox } from './contracts/secret-box.js';
export type { SettingsRepository } from './contracts/settings-repository.js';
export type { WebhookPoster } from './contracts/webhook-poster.js';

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
export type { PipelineRunner } from './inspection/pipeline-runner.js';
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
export { StoredTemporaryBans } from './rules/stored-temporary-bans.js';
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

// Logs
export { LogEntry, type LogEntryOptions } from './logs/log-entry.js';
export { LogQuery, type LogQueryOptions } from './logs/log-query.js';

// Storage
export { CacheCounterStore, type CacheCounterStoreOptions } from './storage/cache/cache-counter-store.js';
export { FileCache, type FileCacheOptions } from './storage/file-cache.js';
export { InMemoryComponentRepository } from './storage/in-memory-component-repository.js';
export { InMemoryCounterStore } from './storage/in-memory-counter-store.js';
export { InMemoryEdgeStateRepository } from './storage/in-memory-edge-state-repository.js';
export { InMemoryLogRepository } from './storage/in-memory-log-repository.js';
export { InMemoryRuleRepository } from './storage/in-memory-rule-repository.js';
export { InMemorySettingsRepository } from './storage/in-memory-settings-repository.js';
export { MapCache, type MapCacheOptions } from './storage/map-cache.js';
export { Paging } from './storage/paging.js';
export { Pool } from './storage/pool.js';
export { SettingValues } from './storage/setting-values.js';
export { Database, type TableName } from './storage/sql/database.js';
export {
  NodeSqliteConnection,
  type NodeSqliteOptions,
  type SqliteDatabase,
} from './storage/sql/node-sqlite-connection.js';
export type { SqlConnection, SqlExecutor, SqlResult, SqlRow, SqlValue } from './storage/sql/sql-connection.js';
export { SqlComponentRepository } from './storage/sql/sql-component-repository.js';
export { SqlCounterStore } from './storage/sql/sql-counter-store.js';
export { SqlEdgeStateRepository } from './storage/sql/sql-edge-state-repository.js';
export { SqlLogRepository } from './storage/sql/sql-log-repository.js';
export { SqlRuleRepository } from './storage/sql/sql-rule-repository.js';
export { SqlSchema } from './storage/sql/sql-schema.js';
export { SqlSettingsRepository } from './storage/sql/sql-settings-repository.js';

// Queries
export { DailyCount } from './queries/daily-count.js';
export { Dashboard } from './queries/dashboard.js';
export { DashboardStats } from './queries/dashboard-stats.js';

// Components
export { Component, type ComponentData } from './components/component.js';
export { ComponentStage } from './components/component-stage.js';
export { Condition, type ConditionData, type ConditionOptions } from './components/condition.js';
export { Glob } from './components/glob.js';
export { InvalidComponentError } from './components/invalid-component.js';

// Pipeline
export { ArrangedPipeline, type ArrangedPipelineOptions, type ArrangedState } from './pipeline/arranged-pipeline.js';
export { BuiltinStageFactory, type BuiltinStageDependencies } from './pipeline/builtin-stage-factory.js';
export { BuiltinStages } from './pipeline/builtin-stages.js';
export { PipelineCatalog } from './pipeline/pipeline-catalog.js';
export {
  StageRegistry,
  type RegisteredStage,
  type StageContext,
  type StageFactory,
  type StageMap,
  type StageRegistration,
  type StageSpec,
} from './pipeline/stage-registry.js';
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

// CAPTCHA
export type { CaptchaInput, CaptchaInterface } from './captcha/captcha-interface.js';
export { FetchFormPoster, type FetchFormPosterOptions } from './captcha/fetch-form-poster.js';
export { FormOptions, type FormOptionsInit } from './captcha/form-options.js';
export { hasStyles, type HasStyles } from './captcha/has-styles.js';
export { ImageCaptcha, type ImageCaptchaOptions } from './captcha/image-captcha.js';
export { ProofOfWorkCaptcha, type ProofOfWorkCaptchaOptions } from './captcha/proof-of-work-captcha.js';
export { ReCaptcha } from './captcha/re-captcha.js';
export { ReCaptchaV3, type ReCaptchaV3Options } from './captcha/re-captcha-v3.js';
export {
  SliderCaptcha,
  type EncodedSliderImage,
  type SliderCaptchaOptions,
  type SliderImage,
  type SliderImageCodec,
} from './captcha/slider-captcha.js';
export { Turnstile } from './captcha/turnstile.js';

// Alerts
export { Alert } from './alerts/alert.js';
export { AlertChannels, type AlertChannelSettings, type AlertSenderFactory } from './alerts/alert-channels.js';
export {
  AlertComposer,
  type AlertComposerOptions,
  type AlertMessageKey,
  type AlertMessages,
  type PluralRule,
} from './alerts/alert-composer.js';
export { AlertFailedError } from './alerts/alert-failed.js';
export { AlertLog, type AlertReport } from './alerts/alert-log.js';
export { AlertThrottle, type AlertThrottleOptions } from './alerts/alert-throttle.js';
export { DeferredAlerts } from './alerts/deferred-alerts.js';
export { DiscordWebhookSender, type DiscordPayload } from './alerts/discord-webhook-sender.js';
export { FetchWebhookPoster, type FetchWebhookPosterOptions } from './alerts/fetch-webhook-poster.js';
export { InvalidAlertSettingError } from './alerts/invalid-alert-setting.js';
export { Secret } from './alerts/secret.js';
export { SendBanAlerts, type SendBanAlertsOptions } from './alerts/send-ban-alerts.js';
export { SlackWebhookSender, type SlackBlock, type SlackPayload } from './alerts/slack-webhook-sender.js';
export { Suppressed } from './alerts/suppressed.js';
export { TelegramBotSender, type TelegramPayload } from './alerts/telegram-bot-sender.js';
export { ThrottleDecision } from './alerts/throttle-decision.js';

// Edge firewalls
export { AccessToken } from './edge/access-token.js';
export { AwsSigV4 } from './edge/aws-sig-v4.js';
export { AwsWafIpSets, type AwsWafIpSetsOptions } from './edge/aws-waf-ip-sets.js';
export { AzureClientCredentials } from './edge/azure-client-credentials.js';
export { AzureWafPolicy, type AzureWafPolicyOptions } from './edge/azure-waf-policy.js';
export { CloudflareIpList, type CloudflareIpListOptions } from './edge/cloudflare-ip-list.js';
export { DesiredBlocklist, type DesiredBlocklistOptions } from './edge/desired-blocklist.js';
export { DesiredSet, type EdgeExclusionCounts } from './edge/desired-set.js';
export { EdgeEntry } from './edge/edge-entry.js';
export { EdgeLog, type EdgeReport } from './edge/edge-log.js';
export { EdgeProviders, type EdgeBlocklistFactory, type EdgeProviderSettings } from './edge/edge-providers.js';
export { EdgeResponse, type EdgeJsonArray } from './edge/edge-response.js';
export { EdgeSafety, type EdgeSafetyOptions } from './edge/edge-safety.js';
export { desiredBlocklistFor, edgeSafetyFor } from './edge/edge-setup.js';
export { EdgeSyncOnChange, type EdgeSyncOnChangeOptions } from './edge/edge-sync-on-change.js';
export { EdgeSet, type EdgeSetOptions } from './edge/edge-set.js';
export { EdgeSync } from './edge/edge-sync.js';
export { EdgeSyncFailedError } from './edge/edge-sync-failed.js';
export { EdgeSyncRecord, type EdgeSyncRecordOptions } from './edge/edge-sync-record.js';
export { EdgeSyncResult, type EdgeSyncResultOptions } from './edge/edge-sync-result.js';
export { FetchEdgeHttp, type FetchEdgeHttpOptions } from './edge/fetch-edge-http.js';
export { GoogleAddressGroups, type GoogleAddressGroupsOptions } from './edge/google-address-groups.js';
export { GoogleServiceAccount } from './edge/google-service-account.js';
export { InvalidEdgeSettingError } from './edge/invalid-edge-setting.js';
export type { EdgePause } from './edge/pause.js';

// Settings
export { InvalidSettingError } from './settings/invalid-setting.js';
export { Setting, type SettingOptions } from './settings/setting.js';
export { Settings, type SettingsTree } from './settings/settings.js';
export { SettingsLoader } from './settings/settings-loader.js';
export { SettingsSchema } from './settings/settings-schema.js';
export { UnreadableSecretError } from './settings/unreadable-secret.js';

// Actions
export { AllowIp } from './actions/allow-ip.js';
export { ArrangePipeline } from './actions/arrange-pipeline.js';
export { BanIp } from './actions/ban-ip.js';
export { KeepOffEdge } from './actions/keep-off-edge.js';
export { PruneExpired } from './actions/prune-expired.js';
export { ResetCounters } from './actions/reset-counters.js';
export { ResolveChallenge } from './actions/resolve-challenge.js';
export { RevokeAllow } from './actions/revoke-allow.js';
export { SyncEdge, type SyncEdgeOptions } from './actions/sync-edge.js';
export { UnbanIp } from './actions/unban-ip.js';
export { UpdateSettings, type SettingsCheck, type UpdateSettingsOptions } from './actions/update-settings.js';

// Middleware
export { shieldonMiddleware, type NextFunction } from './middleware/connect.js';
export {
  shieldonHandler,
  type RequestListener,
  type ShieldonErrorHandler,
  type ShieldonHandlerOptions,
} from './middleware/node-handler.js';
export { PAGE_TEXTS, type PageTextKey, type PageTexts } from './middleware/pages.js';
export { Shield, verdictOf, type ChallengeLimit, type PerRequest, type ShieldonOptions } from './middleware/shield.js';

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
export { AllowRevoked } from './events/allow-revoked.js';
export { BanEscalated } from './events/ban-escalated.js';
export { CaptchaPassed } from './events/captcha-passed.js';
export { CountersReset } from './events/counters-reset.js';
export { EdgeSynced } from './events/edge-synced.js';
export { ExpiredPruned } from './events/expired-pruned.js';
export { IpAllowed } from './events/ip-allowed.js';
export { IpBanned } from './events/ip-banned.js';
export { IpUnbanned } from './events/ip-unbanned.js';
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
export { AlertKind, alertKindFromEvent } from './enums/alert-kind.js';
export { Action } from './enums/action.js';
export { AwsWafScope } from './enums/aws-waf-scope.js';
export { AuditActorType } from './enums/audit-actor-type.js';
export { AuditEvent } from './enums/audit-event.js';
export { AzureMatchVariable } from './enums/azure-match-variable.js';
export { AzureWafPolicyType } from './enums/azure-waf-policy-type.js';
export { ChallengeOutcome } from './enums/challenge-outcome.js';
export { ComponentAction, componentActionVerdict } from './enums/component-action.js';
export { ComponentMatch } from './enums/component-match.js';
export { ConditionField, conditionFieldOperators } from './enums/condition-field.js';
export { ConditionOperator } from './enums/condition-operator.js';
export { DatabaseDriver } from './enums/database-driver.js';
export { Dialect, dialectOf, dialectQuote, dialectUpsert } from './enums/dialect.js';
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
export { StoreDriver } from './enums/store-driver.js';
export { TrialOutcome } from './enums/trial-outcome.js';
export {
  TrustedEdge,
  trustedEdgeFromName,
  trustedEdgeHeader,
  trustedEdgeLabel,
  trustedEdgeTrailingHops,
} from './enums/trusted-edge.js';

// Admin panel (preview)
export type { AccountStore, NewAccount, StoredTwoFactor } from './panel/account-store.js';
export type { LogoStore } from './panel/logo-store.js';
export type { SessionStore, StoredSession } from './panel/session-store.js';
export type {
  PanelAuditActor,
  PanelAuditEntry,
  PanelAuditRecord,
  PanelAuditStore,
  PanelAuditTrail,
} from './panel/panel-audit.js';
export { AuditQuery, type AuditQueryOptions } from './panel/audit-query.js';
export { InMemoryAuditStore } from './panel/in-memory-audit-store.js';
export { SqlAuditStore } from './panel/sql-audit-store.js';
export type { PanelStorage, PanelSystemOptions, PanelVariable } from './panel/system-api.js';
export type { TwoFactorPolicyStore } from './panel/two-factor-policy-store.js';
export { Account, type AccountData } from './panel/account.js';
export { AccountError, Accounts } from './panel/accounts.js';
export { CacheSessionStore, type CacheSessionStoreOptions } from './panel/cache-session-store.js';
export { shieldonPanelHandler, shieldonPanelMiddleware, type PanelHandlerOptions } from './panel/handlers.js';
export { InMemoryAccountStore } from './panel/in-memory-account-store.js';
export { InMemorySessionStore } from './panel/in-memory-session-store.js';
export { InMemoryTwoFactorPolicyStore } from './panel/in-memory-two-factor-policy-store.js';
export { KeyedSecretBox } from './panel/keyed-secret-box.js';
export { LoadedEdgeRanges, type EdgeRangesSource } from './panel/edge-ranges-source.js';
export { Panel, type PanelOptions } from './panel/panel.js';
export { PanelAssets, type PanelAsset } from './panel/panel-assets.js';
export { PanelSqlSchema } from './panel/panel-sql-schema.js';
export { PasswordHasher, type PasswordHasherOptions } from './panel/password-hasher.js';
export type { LogoState, ShellBootstrap } from './panel/shell.js';
export { SqlAccountStore } from './panel/sql-account-store.js';
export { SqlSessionStore, type SqlSessionStoreOptions } from './panel/sql-session-store.js';
export { SqlTwoFactorPolicyStore } from './panel/sql-two-factor-policy-store.js';

// Configuration: every store from one config (README "Choosing the storage")
export { InvalidConfigError } from './config/invalid-config.js';
export {
  Shieldon,
  type ShieldonDrivers,
  type ShieldonEdgeSetup,
  type ShieldonFirewallOptions,
  type ShieldonPanelSetup,
  type ShieldonMiddlewareParts,
  type ShieldonMiddlewareSetup,
  type ShieldonStores,
} from './config/shieldon.js';
export {
  SHIELDON_ENV,
  readShieldonConfigFile,
  type DatabaseConfig,
  type PanelConfig,
  type ShieldonConfig,
  type ShieldonEnv,
  type StoreConfig,
  type TrustedProxiesConfig,
} from './config/shieldon-config.js';
export { shieldonCli, type ShieldonCliOptions } from './cli/shieldon-cli.js';

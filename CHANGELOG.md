# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses
[Semantic Versioning](https://semver.org/).

## [1.0.0] - Unreleased

The first release: the port of Shieldon 3.x Core, with a middleware for
`node:http` and connect / Express.

### Added

- Project gates: `scripts/check.sh` (format, lint, type check, architecture
  test, tests with a 100 % coverage gate, build) and the CI workflow on
  Node 22, 24 and 26.
- `PORTING.md` with the conventions, stage plan and per-file checklist of
  the port of Shieldon 3.x Core, and `test/porting.test.ts`, which checks
  every checklist row against the stage plan and naming rules.
- Stage 1 foundations, exported from the package root:
  - Net: `IpAddress`, `IpRange`, `IpSet`, `Hostname` (PHP `filter_var` and
    `inet_pton` / `inet_ntop` semantics, IPv4-mapped addresses folded).
  - Clock: the `Clock` contract, `SystemClock`, `FrozenClock`, `Timestamp`.
  - DNS: the `HostnameResolver` contract, `SystemResolver` (bounded
    `node:dns` lookups), `CachedResolver` (negative caching, shared
    in-flight lookups), `ForwardConfirmation`.
  - Dispatch and events: `EventDispatcher`, `listen()`, the
    `EventDispatcherInterface` and `StoppableEvent` contracts, and the
    `CountersReset`, `ExpiredPruned` and `SettingsUpdated` events.
  - Access and auth: `Permissions`, `Totp`, `Base32`, `RecoveryCodes`.
  - Branding: `Logo` (PNG, JPEG, WebP and script-free SVG, checked by
    content) and `InvalidLogoError`.
  - Contracts: `Cache`, `CounterStore`, `FormPoster`, `SettingsRepository`.
  - Every PHP enum of Core except `Dialect` and `AlertKind`, as const
    objects with string-literal types, plus `enumCases()` / `enumTryFrom()`.
  - Errors: `ShieldonError`, `InvalidArgumentError`, `RuntimeError`.
- Stage 2 detection, exported from the package root:
  - Http: `VisitorFactory` (builds a `Visitor` from a plain request
    description: method, path, headers, remote address, cookies; trusted
    proxies and edges), `EdgeRanges` with the shipped AWS, Azure,
    Cloudflare and Google ranges, `ProxyRanges`, `RequestPath`.
  - Inspection: `Visitor`, `Verdict`, `InspectionPipeline`, `Tripwire`,
    `BanRequest`, `StageDescription`, `describeStage()` /
    `describedStageOf()`, `isResettable()` and the `Stage`,
    `DescribedStage` and `Resettable` contracts.
  - Rules: `IpRule`, `RuleListRule`, `TrustedBot`, `TrustedBotRule`,
    `HoneypotRule`, `ProbeRule`, `UserAgentRule`, `HeaderRule`, `RdnsRule`.
  - Filters: `FrequencyFilter`, `CookieFilter`, `RefererFilter`,
    `MultiSessionFilter`, `SessionLimitFilter`.
  - Stored rules and bans: `Rule`, `Escalation`, `TemporaryBans`,
    `RequestedBans`.
  - Probes: `ProbeCatalogue`, `DefaultCatalogue`, `ProbePattern`,
    `ProbeMatch`, `StaticAppRoutes`, `InvalidProbePatternError`.
  - Honeypot: `Trap`, `TrapSet`, `TrapFile`, `TrapGenerator` (with
    `cryptoRandomizer`), `InvalidTrapFileError`.
  - Components: `Glob`.
  - Storage: `InMemoryCounterStore`, `InMemoryRuleRepository`.
  - Contracts: `AppRoutes`, `RuleRepository`.
  - Errors: `LogicError`.
- Stage 3 components, pipeline and firewall, exported from the package root:
  - `Firewall` (and `FirewallOptions`): runs the inspection pipeline,
    settles temporary and requested bans, and dispatches the events below.
  - Components: `Component`, `ComponentStage`, `Condition`,
    `InvalidComponentError` (and `ComponentData`, `ConditionData`,
    `ConditionOptions`).
  - Pipeline: `BuiltinStages`, `PipelineEntry`, `PipelineLayout`,
    `OrderJudge`, `OrderFinding`, `PipelineRefusedError`, `PipelineTrial`,
    `TrialStep` (and `StageClass`, `PipelineEntryOptions`, `StoredLayout`,
    `LayoutOverrides`, `LayoutSettings`, `TrialResult`).
  - Events: `IpBanned`, `BanEscalated`, `VisitorBlocked`.
- Stage 4 storage, logs and dashboard queries, exported from the package root:
  - Logs: `LogEntry`, `LogQuery` and the `LogRepository` contract.
  - In-memory stores: `InMemoryLogRepository`, `InMemorySettingsRepository`;
    `SettingValues`, `Paging` and `Pool` for store implementations.
  - Caches: `MapCache` (in-memory) and `FileCache` (a directory of JSON
    files; `clear()` deletes only its own files), with `MapCacheOptions`
    and `FileCacheOptions`, and `CacheCounterStore` over any `Cache`.
  - SQL stores with the PHP PDO schema: `Database`, `SqlSchema`,
    `SqlCounterStore`, `SqlRuleRepository`, `SqlLogRepository`,
    `SqlSettingsRepository`, the `SqlConnection` contract, the built-in
    `NodeSqliteConnection` (`node:sqlite`, with the `SqliteDatabase` type
    it wraps), and `Dialect` with
    `dialectOf()`, `dialectQuote()`, `dialectUpsert()`.
  - Queries: `Dashboard` (counts sent `Dashboard.CONCURRENCY` at a time),
    `DashboardStats`, `DailyCount`.
- Stage 5 CAPTCHA and challenge, exported from the package root:
  - Contracts: `CaptchaInterface` and `CaptchaInput` (`form()` and
    `verify()` may be async), `HasStyles` with `hasStyles()`, `FormOptions`
    (and `FormOptionsInit`), and `HttpClient` (the signature of `fetch`).
  - Self-hosted drivers: `ImageCaptcha` (a PNG drawn without any image
    library: a bitmap font and a PNG encoder over `node:zlib`),
    `ProofOfWorkCaptcha` and `SliderCaptcha`, each with its options type.
    `SliderCaptcha.create()` is async (it checks the backgrounds' headers)
    and the constructor is private; backgrounds must be PNG files that are
    not interlaced, and pictures are sent as 256-colour PNG, unless a
    `SliderImageCodec` (the `codec` option, with the `SliderImage` and
    `EncodedSliderImage` types) reads other formats (JPEG, GIF, WebP) and
    encodes the photo sent.
  - Provider drivers: `ReCaptcha` (v2), `ReCaptchaV3` (with
    `ReCaptchaV3Options`) and `Turnstile`, verified through any
    `FormPoster`.
  - `FetchFormPoster` (and `FetchFormPosterOptions`): a `FormPoster` over
    the global `fetch` or any `HttpClient`, with a checked timeout,
    redirects refused and a cap on the size of the answer read.
  - Actions: `ResolveChallenge`, which checks a challenged visitor's
    answer, lifts the temporary ban, resets the counting stages and
    dispatches the new `CaptchaPassed` event.
  - Browser assets: the PHP scripts and styles, shipped verbatim under
    `shieldon/assets/captcha/*` (the new `./assets/*` export and the
    `assets` folder in `files`). The drivers inline them, so nothing is
    read from disk at run time; `npm run generate:assets` rebuilds the
    inlined copies from `assets/captcha/`.
- Stage 6 alerts, exported from the package root:
  - `Alert` (with `details` as a read-only map), `AlertChannels` (and
    `AlertChannelSettings`, `AlertSenderFactory`; `fromSettings()` and
    `build()` drop a channel whose settings are malformed and report it),
    `AlertComposer` (and `AlertComposerOptions`, `AlertMessageKey`,
    `AlertMessages`, `PluralRule`).
  - Throttling: `AlertThrottle` (and `AlertThrottleOptions`),
    `ThrottleDecision`, `Suppressed`.
  - Listeners: `SendBanAlerts` (and `SendBanAlertsOptions`;
    `throttled()`, `unthrottled()`, `flush()` for a scheduled job) and
    `DeferredAlerts`, which sends after the response.
  - Senders: `SlackWebhookSender`, `DiscordWebhookSender`,
    `TelegramBotSender` (with their payload types), over any
    `WebhookPoster`; `FetchWebhookPoster` (and
    `FetchWebhookPosterOptions`) over the global `fetch` or any
    `HttpClient`, with a timeout and redirects refused.
  - `Secret`, which keeps webhook URLs and tokens out of logs, inspection
    and JSON; `AlertLog` (and `AlertReport`); `AlertFailedError`,
    `InvalidAlertSettingError`.
  - `AlertKind` and `alertKindFromEvent()`, and the `AlertSender`,
    `AlertWriter` and `WebhookPoster` contracts.
- Stage 7 edge firewalls, exported from the package root:
  - Sync: `EdgeSync` (pushes the blocklist to every configured provider
    and records each run), `DesiredBlocklist` (and
    `DesiredBlocklistOptions`), `DesiredSet` (and `EdgeExclusionCounts`),
    `EdgeSafety` (and `EdgeSafetyOptions`), `EdgeEntry`, `EdgeSet` (and
    `EdgeSetOptions`), `EdgeSyncResult` and `EdgeSyncRecord` (and their
    options types), `EdgeLog` (and `EdgeReport`), `EdgeSyncFailedError`,
    `InvalidEdgeSettingError`.
  - Providers: `EdgeProviders` (and `EdgeBlocklistFactory`,
    `EdgeProviderSettings`), with the drivers `CloudflareIpList`,
    `AwsWafIpSets`, `GoogleAddressGroups` and `AzureWafPolicy` (each with
    its options type) and their sign-ins `AwsSigV4`,
    `GoogleServiceAccount`, `AzureClientCredentials` and `AccessToken`; no
    cloud SDK.
  - HTTP: `FetchEdgeHttp` (and `FetchEdgeHttpOptions`) over the global
    `fetch` or any `HttpClient`, with a timeout and redirects refused;
    `EdgeResponse` (and `EdgeJsonArray`); `EdgePause`, the wait between
    polls a driver may be given.
  - Storage: `InMemoryEdgeStateRepository` and `SqlEdgeStateRepository`
    (the PHP PDO tables).
  - Actions and events: `SyncEdge` (and `SyncEdgeOptions`) and the
    `EdgeSynced` event.
  - Contracts: `EdgeBlocklist`, `EdgeHttp`, `EdgeStateRepository`.
- Stage 8 settings, actions and middleware, exported from the package root:
  - Settings: `Setting`, `SettingsSchema` (`defaults()`, `with()`,
    `EDGE_PROVIDERS`), `Settings` (`resolve()`, typed getters, `secret()`
    through a `SecretBox`), `InvalidSettingError`, `UnreadableSecretError`,
    and the `SecretBox` and `ComponentRepository` contracts.
  - Actions: `BanIp`, `UnbanIp`, `AllowIp`, `RevokeAllow`,
    `ResetCounters`, `PruneExpired`, `UpdateSettings`, `ArrangePipeline`,
    `KeepOffEdge`, and the `IpAllowed`, `IpUnbanned` and `AllowRevoked`
    events.
  - Middleware: `shieldonHandler()` for `node:http`,
    `shieldonMiddleware()` for connect / Express and `Shield` for any
    framework on Node's request and response: the rejection, CAPTCHA and
    queue pages (or JSON), the challenge form route with a safe return
    path and a per-client rate limit (`challengeLimit`, 10 posts a minute
    by default, an IPv6 client counted by its /64), `verdictOf()`, and `PAGE_TEXTS` for translations.
  - The README and the documentation under `docs/`, with recipes for
    Express, Fastify, Koa, Hono, NestJS and Next.js.
- The admin panel of Shieldon 3.x, as a preview (`PANEL.md`):
  - The PHP package's React frontend, copied unchanged from the PHP
    repository (`panel/`, `contracts/panel/`, recorded in `UPSTREAM`;
    `scripts/panel-diff.sh` shows what changed upstream and checks the
    copies) and shipped built in `panel/public`; `scripts/panel-check.sh`
    and the CI job "Panel frontend" run its gates and check that a fresh
    build equals the committed one.
  - `Panel`, `shieldonPanelHandler()` for `node:http` and
    `shieldonPanelMiddleware()` for connect / Express, under `/shieldon`
    by default: the login page and the panel's pages with the contract's
    bootstrap and headers (CSP with a nonce, `X-Frame-Options: DENY`,
    `no-store`), the built files with long caching, the logo (404 until
    logo uploads come), and the guest and signed-in redirects.
  - Accounts: `Accounts`, `Account`, the `AccountStore` contract with
    `InMemoryAccountStore` and `SqlAccountStore`, and `PasswordHasher`
    (PBKDF2-HMAC-SHA256, PHC strings, 600 000 iterations, rehash on sign
    in); server-side sessions behind `SessionStore`
    (`InMemorySessionStore`, `SqlSessionStore`) with an opaque cookie and
    a CSRF token each; `KeyedSecretBox` for secrets kept at rest;
    `PanelSqlSchema` for the panel's tables.
  - The `shieldon` command, `shieldon admin` with the tasks `create`,
    `password`, `reset-2fa` and `list`, on a SQLite file (`--sqlite`) or
    the stores of a config module (`--config`); the first Owner is
    created there only. A session keeps a fingerprint of the password
    hash it signed in with and ends when the password changes, whatever
    the session store.
  - Signing in and the account (the contract's `getSession`, `login`,
    `verifyTwoFactor`, `logout`, `confirmPassword`, `getAccount`,
    `changePassword`, `beginTwoFactor`, `confirmTwoFactor`,
    `disableTwoFactor` and `regenerateRecoveryCodes`): a password, then a
    TOTP code or a recovery code within 5 minutes; sudo mode for 15
    minutes; the CSRF token on every request but `GET` (419); the
    sign-in throttle and the routes' rate limits on a `CounterStore`
    (`counters`); two-factor setup first for the roles the
    `TwoFactorPolicyStore` names (`InMemoryTwoFactorPolicyStore`,
    `SqlTwoFactorPolicyStore` in the new `panel_files` table), 403
    `two_factor_setup` elsewhere; a new session id and CSRF token at the
    password, at the code and on a new password, which also ends the
    account's other sessions; `Cache-Control: no-cache, private` on every
    JSON answer. The operations' auth, permissions, sudo mode and rate
    limit are one table checked in one order, as later operations will
    be. Every event of the PHP panel's audit log for them goes to the
    `audit` option's `PanelAuditTrail` (`AuditEvent`), until the audit
    log comes: both are experimental until then.
  - Every contract case of those operations, the login page, the shell
    and the logo (76) is replayed through the API on the seed
    (`test/panel/cases.test.ts`), and 17 more up to their first step of
    a later operation; the README's panel example signs in as written; and the Login and Account screenshots
    match the contract's baselines (`scripts/panel-port-screenshots.sh`).

- Choosing the storage from configuration, as the PHP package's
  `config/shieldon.php`: `Shieldon.create(config)` checks a
  `ShieldonConfig` (`database`: `memory`, `sqlite` with a `path`, or
  `mysql` / `pgsql` on the app's `SqlConnection`, and a table `prefix`;
  `counters` and `panel.sessions`: `database`, `cache` with the app's
  `Cache`, or `memory`; the panel's options) and builds every store from
  it: the rules, logs, settings, edge state, counters and the panel's
  accounts, two-factor policy and sessions. It gives them back with
  `firewall()`, `middleware()` (the Firewall with temporary bans, the
  CAPTCHA and its check, the counters), `panelOptions()`, `migrate()`
  (every table, idempotent) and `close()`; nothing is global, and the
  constructors stay the way for anything else. The `SHIELDON_DB_DRIVER`,
  `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`,
  `SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
  `SHIELDON_PANEL_SECRET_KEY` and `SHIELDON_PANEL_SESSION_MINUTES`
  variables fill in what the configuration leaves out (the configuration
  wins; when it says where the database is, `SHIELDON_DB_DRIVER` is not
  read). A refused configuration throws `InvalidConfigError` naming its
  key, and the variable when one is at fault; it never shows a value that
  may hold a secret, nor the text of a JSON file that does not parse.
  `shieldon.drivers` says what was chosen; the checked configuration,
  with the panel's secret key, stays private. Also
  `readShieldonConfigFile()` (a JSON file of the same keys),
  `SHIELDON_ENV`, `DatabaseDriver`, `StoreDriver` and
  `PanelSqlSchema.TABLES`.
- `CacheSessionStore`: the panel's sessions in any `Cache` (a Redis
  adapter, `FileCache`), with an index of each account's sessions.
- `shieldon migrate` creates every table; `shieldon admin` and
  `shieldon migrate` read a configuration: `--config <file.json>`, a
  `--config` module that exports one, or the `SHIELDON_DB_*` variables
  alone (`--sqlite` stays), and `--prefix` goes with each of them. They
  read only the database and `panel.sessions`: the panel's secret key and
  the counters are the server's, never needed by a command.
  `shieldonCli(argv, { config })` runs the command line from the app's own
  script with its MySQL or PostgreSQL connection (without `--sqlite`,
  `--config` or `--prefix`).
- The admin panel's read-only pages (stage P2a): `getDashboard`,
  `listRules`, `getRule`, `listLogs`, `listAudit`, `listUsers`,
  `getSettings`, `getSystem`, `runNetworkChecks` and `getEdge`, as the
  contract gives them (query checks with Laravel's 422 messages for every
  rule a parameter breaks, pages of at most 100, ISO 8601 `since` and
  `until`, each permanent ban's state at the edge firewalls, credentials
  never sent back).
  - The audit log: `PanelAuditStore` with `InMemoryAuditStore` (the
    default) and `SqlAuditStore` (the new `panel_audit` table, created by
    `migrate()`), `AuditQuery`, `AuditActorType`, and every PHP audit
    event in `AuditEvent`; the sign-in and account events go there, and
    so do the changes `shieldon admin` makes (`users.create`,
    `users.password`, `users.two_factor_reset`, by the command line).
    `InMemoryAuditStore` keeps the newest 10 000 entries (`capacity`).
  - New `Panel` options: `rules`, `logs`, `settings`, `staticSettings`,
    `settingsSecrets`, `edgeState`, `edgeHttp`, `pipeline`,
    `trustedProxy` and `system` (`PanelSystemOptions`, `PanelStorage`,
    `PanelVariable`); `Shieldon.panelOptions()` passes the configured
    stores, the audit log (`ShieldonStores.audit`), the System page's
    storage and `SHIELDON_*` variables and the firewall's `visitors`, and
    `panelOptions({ pipeline, edgeRanges })` (`ShieldonPanelSetup`) a
    pipeline built by hand and where the edge ranges come from.
    `InspectionPipeline.list()` gives the stages in order.
  - The System page reports this runtime (Node.js, `NODE_ENV`, the
    `SHIELDON_*` variables, where each kind of data is kept) and the
    health checks of PHP's `shieldon:doctor` that apply here: each store
    (accounts, sessions, two-factor policy, rules, logs, audit, edge
    state) answers a read, the counter store counts, the stored
    credentials open, and warnings for no Owner yet, counters on one
    process or one SQLite file, `edge.dry_run` and an edge firewall not
    synced yet; the network checks ask each listed edge firewall for its
    list.
  - The frontend's words for this port: one override module a locale
    (15) merged over the copied messages, so the System page speaks of
    Node.js and the app's options, the edge cards and the credential hint
    of `npx shieldon migrate` and the app's static settings, and the MCP
    server reads "not available in this port yet"; `panel/PORT_CHANGES`
    lists the intended differences `scripts/panel-diff.sh --check` takes
    as they are; the build in `panel/public` is rebuilt.
  - Every contract case of the served operations replays green (134,
    56 of them the read-only pages', screens included), and the
    Dashboard, Rules (both with mobile), Logs, Audit, Users and Settings
    screenshots match the baselines with 0 pixels apart (System is
    allow-listed).
- The admin panel's Edge firewalls and Rule components pages, read only
  (stage P2b): `testEdgeProvider`, `getEdgeBlocklist`, `listEdgeRanges`,
  `getEdgeRanges`, `checkEdgeRange`, `getPipeline`, `checkPipeline`,
  `trialPipeline`, `getProbes` and `testProbe`, as the contract gives
  them. The pipeline is the app's (`pipeline`), with Shieldon's own
  stages it leaves out switched off and the panel's components placed
  as PHP's `PipelineCatalog` places them, under the stored
  `pipeline.order`, `pipeline.enabled` and `pipeline.disabled`; the dry
  run runs only the stages checked in memory and stores nothing; a
  provider's test reads its list through `edgeHttp`.
  - New: `InMemoryComponentRepository`, and the `Panel` option
    `edgeRanges` (`EdgeRangesSource`, `LoadedEdgeRanges`, experimental),
    which `ShieldonPanelSetup` passes on (the components, honeypot traps
    and routes are the `ArrangedPipeline`'s, below). The dashboard's `status.stages` now lists the stages switched on
    in that layout.
  - The frontend's words for this port also cover the Rule components
    page's and the Edge pages' hints no screenshot shows (the app's
    pipeline and static settings, not `config/shieldon.php`); the
    rewording of `edgePage.proxyNone` is taken back, since the Edge
    baseline shows it; the build in `panel/public` is rebuilt.
  - Every contract case of the served operations replays green (193,
    115 of them the read-only pages', screens included), and the Edge,
    EdgeBlocklist, EdgeRanges and Components screenshots match the
    baselines with 0 pixels apart, as do the earlier pages.
- The firewall runs the pipeline the admin panel arranges (stage A of
  the panel's writes): what the Rule components page stores
  (`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`) and the
  components switched on are in force from the next request, in every
  process sharing the settings store, without a restart.
  - `ArrangedPipeline` (and `ArrangedPipelineOptions`, `ArrangedState`):
    the firewall's pipeline from the app's stages, Shieldon's own and the
    components, laid out by one `PipelineCatalog` (PHP's) that the
    dashboard, the System page, `getPipeline`, `checkPipeline`,
    `trialPipeline` and the probes read too. Each request reads the
    stored settings; the stages switched on are built again only when
    the settings or the components switched on changed, and a stage
    switched off is never built.
  - `StageRegistry` (and `StageMap`, `StageSpec`, `StageRegistration`,
    `StageFactory`, `StageContext`, `RegisteredStage`): the app's stages
    by id in their default order, each `true` (Shieldon's own), a Stage
    instance or `{ create, describe? }`, a factory; `StageRegistry.DEFAULT`
    is the PHP package's list. `BuiltinStageFactory` (and
    `BuiltinStageDependencies`) builds Shieldon's own thirteen stages from
    the settings, as PHP's `StageFactory`; `BuiltinStages.classOf()`.
  - `SettingsLoader`: the settings in force (the PHP package's defaults,
    the app's static settings, the stored settings), read the same way by
    the firewall and the panel.
  - `ShieldonConfig` gains `stages`, `settings` (the static settings),
    `components`, `traps`, `routes` and `resolver`; `Shieldon.pipeline`
    is the configured `ArrangedPipeline`, which `firewall(options)`,
    `middleware(options)` and `panelOptions()` share.
  - The System page lists the pipeline (`pipeline`, `pipeline_overrides`)
    and checks it as PHP's doctor does (`Inspection stages`, built as a
    request builds it, and `Inspection pipeline order`); it warns when the
    panel describes an `InspectionPipeline` built by hand, which the
    page's order and switches do not reach.
  - The dry run and the probe tester build their stages as the firewall
    does, so an app's stage registered with a factory runs there too;
    the dry run reuses the stages the firewall built (an app's factory
    is not called again, as PHP's container gives its singletons) and
    builds the others for the stored layout.
  - `SqlComponentRepository`: the components built in the panel in the
    `components` table (the PHP package's `shieldon_components`, which
    `SqlSchema` and `shieldon migrate` now create). `Shieldon.create()`
    chooses it from `database.driver` (`stores.components`), so a
    component stored and switched on through one process runs in every
    process on the database; `components` in the configuration still
    overrides it, and `driver: 'memory'` keeps them in memory.
  - `StoredTemporaryBans`: `Shieldon.firewall()` bans a challenged
    visitor for the stored `bans.temporary_seconds` in force (null there
    for none), as the dashboard and the order check read it;
    `banSeconds`, given, overrides it. `FirewallOptions.temporaryBans`
    takes anything with TemporaryBans' `ban()` and `announce()`.
  - A build of the pipeline from a read of the store older than the
    build in place is not kept.
  - For a pipeline built by hand, the `Panel` options `components`,
    `traps` and `routes` come back (refused beside an `ArrangedPipeline`,
    which has its own), and `panelOptions({ pipeline })` gives them from
    the configuration.
  - Real requests through the middleware prove it, on SQLite, MySQL and
    PostgreSQL (`test/pipeline/arranged-pipeline.test.ts`).
- The admin panel follows the panel contract 1.3.0 (PHP repository
  f5b4092), copied with `scripts/panel-diff.sh --sync`; the frontend is
  unchanged upstream.
  - Every key the contract now lists as speaking of the PHP package (54,
    on the Settings, Edge firewalls, Edge ranges, Rule components,
    System, API keys and API docs pages) is worded for this port in all
    15 languages, in the existing override modules: the app's static
    settings and pipeline instead of `config/shieldon.php` and `.env`,
    the firewall's `VisitorFactory` instead of Laravel's TrustProxies,
    `SyncEdge`, `BanIp`, `TrapGenerator`, `cookieFilter.script()` and the
    middleware's `sessionId` option in the stage descriptions, a restart
    instead of `php artisan config:cache` / `route:cache`, and "not
    available in this port yet" for the MCP server. A test holds every
    locale to the contract's list and to no PHP word; the build in
    `panel/public` is rebuilt.
  - `getPipeline` sends Core's own description of each built-in stage
    (it sent the PHP package's for `rule_list`, `honeypot` and `cookie`):
    the contract marks `PipelineStage.description` as the server's own,
    and the case replay compares a built-in or an app stage's as any
    string, a component's as recorded. `MultiSessionFilter`'s
    description names the middleware's `sessionId` option.
  - The cases replay green (193), and every page served matches its
    baseline with 0 pixels apart outside the contract's allow-list.
- One setting drives the firewall and the panel:
  - `trustedProxies` in the configuration (`preset`, `proxies`,
    `rangesDirectory`; `SHIELDON_TRUSTED_PROXY_PRESET`, `TrustedProxiesConfig`)
    builds `Shieldon.visitors`, the `VisitorFactory` that `middleware()`
    and `panelOptions()` both give, so the firewall and the panel read the
    same client IP and the Edge, Edge ranges and System pages show the
    preset in force. `VisitorFactory.edge` says which edge `forEdge()`
    built a factory for; the panel's `trustedProxy` defaults to it.
  - The Edge settings reach the sync: `Shieldon.syncEdge()` builds a
    `SyncEdge` over the listed drivers from the settings in force (stored
    credentials opened with the panel's secret key), and
    `Shieldon.runEdgeSync()` runs it, a dry run while `edge.dry_run` is
    on. `edgeSafetyFor()` and `desiredBlocklistFor()` (also
    `Shieldon.desiredBlocklist()`) build the exclusions for the sync and
    the panel alike, so a crawler the trusted-crawler stage verified stays
    off the edge while `edge.skip_trusted_bots` is on, and the panel shows
    it as excluded. `EdgeSyncOnChange` (`Shieldon.edgeSyncOnChange()`,
    PHP `QueueEdgeSync`) runs one sync soon after a ban, an unban or an
    edge setting change while `edge.sync_on_change` is on.
  - The Edge page's trusted-proxy hint names that key in all 15
    languages, and a configured logo reads "Set by the app".

### Changed

- `Shieldon.firewall()` and `Shieldon.middleware()` take no pipeline: they
  run `Shieldon.pipeline`. `Firewall`, `ResolveChallenge` and
  `ResetCounters` take a `PipelineRunner` (an `InspectionPipeline` or an
  `ArrangedPipeline`); `PipelineTrial` takes a build that may resolve
  later.
- The panel's `pipeline` option takes an `ArrangedPipeline`, whose
  stages, components, traps, routes and settings the panel then reads
  (its own `settings` and `staticSettings` are left out), or an
  `InspectionPipeline` built by hand, only described. `panelOptions()`
  gives the configured `ArrangedPipeline`; `panelOptions({ pipeline })`
  a pipeline built by hand.
- `VERSION` now lives on `Firewall` (`Firewall.VERSION`, as PHP's
  `Firewall::VERSION`); the root `VERSION` export stays as an alias, and
  the stage 0 placeholder module `src/version.ts` is gone.
- `SqlSessionStore.read()` gives back the key it was asked for, not the
  row's id: PostgreSQL pads a `CHAR(64)` id shorter than 64 characters
  with spaces.
- `shieldon admin --prefix` now also goes with a JSON configuration and the
  `SHIELDON_DB_*` variables; only a module of the panel's options refuses
  it.

# The admin panel

The admin panel of Shieldon 3.x, served by this package: the PHP
package's React frontend, unchanged, in front of a server written here
that answers the panel's API contract (`contracts/panel`). This document
says what is copied from the PHP repository and where, how it is built
and checked, and where the panel served here differs from the PHP
package's. The README's "Admin panel (preview)" section shows how to
mount it.

The panel comes in stages. The first (P1a) served the login page, the
panel's pages and the built files, with the accounts, sessions and the
`shieldon admin` command behind them. P1b added signing in,
two-factor authentication, sudo mode and the Account page's API. P2a
served the read-only pages: the Dashboard (`getDashboard`), the Rules
(`listRules`, `getRule`), the Logs (`listLogs`), the Audit log
(`listAudit`), the Users (`listUsers`), the Settings (`getSettings`),
the System page (`getSystem`, `runNetworkChecks`) and the Edge page's
setup (`getEdge`, which the dashboard reads). This one (P2b) adds the
rest of the Edge pages and the Rule components page, read only: a
provider's test (`testEdgeProvider`), its blocklist
(`getEdgeBlocklist`), the edge networks' ranges (`listEdgeRanges`,
`getEdgeRanges`, `checkEdgeRange`), the pipeline (`getPipeline`), the
findings of an order being edited (`checkPipeline`), a dry run
(`trialPipeline`), the scanner probes (`getProbes`) and their tester
(`testProbe`). Changing them (rules, settings, accounts, components, the
edge) comes in the next stages; until then those API calls answer 404.

## What is copied, and where

The PHP repository is the source of truth for the frontend and the
contract: neither is edited here. Both come from one commit of it,
recorded in `contracts/panel/UPSTREAM` (the full hash, as the contract
asks) and in `panel/UPSTREAM` (the short and the full hash).

The frontend's build and its tests read files outside
`resources/panel` by relative paths (the CAPTCHA scripts and styles, the
honeypot script, the OpenAPI document of the API docs page, the build's
output folder). So that not one of its files has to change, `panel/`
holds the PHP repository's tree for those files, at the same relative
places:

| PHP repository                               | Here                                            | What it is                                                                                                                                                                                                         |
| -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `contracts/panel/`                           | `contracts/panel/`                              | The panel's API contract: OpenAPI document, seed, golden cases, screenshot baselines.                                                                                                                              |
| `resources/panel/`                           | `panel/resources/panel/`                        | The frontend: React 19, TypeScript, Tailwind 4, Vite, its tests.                                                                                                                                                   |
| `resources/vite/honeypot.js`                 | `panel/resources/vite/honeypot.js`              | A Vite plugin the frontend's build uses.                                                                                                                                                                           |
| `src/Core/Captcha/scripts/`, `styles/`       | `panel/src/Core/Captcha/scripts/`, `styles/`    | The CAPTCHA drivers' browser scripts and styles the frontend's tests run and its CSS scans. They are byte for byte the ones this package ships in `assets/captcha/`; `test/panel/frontend-copy.test.ts` checks it. |
| `src/Core/Captcha/ProofOfWorkCaptcha.php`    | `panel/src/Core/Captcha/ProofOfWorkCaptcha.php` | Read by one frontend test, for the proof-of-work constants.                                                                                                                                                        |
| `docs/3.x/openapi.json`                      | `panel/docs/3.x/openapi.json`                   | The REST API document a frontend test reads.                                                                                                                                                                       |
| `scripts/panel-screenshots.mjs`, `.test.mjs` | `scripts/panel-screenshots.mjs`, `.test.mjs`    | The contract's screenshot harness and its tests.                                                                                                                                                                   |
| `public/` (the build)                        | `panel/public/`                                 | The built frontend, committed and shipped in the package.                                                                                                                                                          |

Only `panel/public` is in the npm package; the rest is for building and
checking.

## Differences from the PHP package

### The frontend

Every file of `panel/resources/panel` (and of the other copies) is the
PHP repository's at `UPSTREAM`, byte for byte, but for the port's own
changes that `panel/PORT_CHANGES` lists. `scripts/panel-diff.sh --check`
proves the rest against a checkout of the PHP repository, and
`scripts/panel-check.sh` that a fresh build here gives the files committed
in `panel/public`.

The intended differences, all in the frontend's words:

- **This port's words over the copied messages.** The System page (and
  a few hints of the Dashboard, Rules, Settings and Edge pages) speaks of
  PHP, Laravel, `.env`, `config/shieldon.php` and `php artisan`; here it
  describes Node.js, the app's options and this port's commands. One module a locale,
  `src/i18n/port/<locale>.ts` (15, as the copied dictionaries), is merged
  over that locale's messages in `src/i18n/index.tsx`; placeholders and
  ICU plurals are kept, and the i18n tests hold every locale to the same
  keys. It rewords `system.intro`, `system.healthIntro`,
  `system.healthNetworkIntro`, `system.envVar` ("Environment:"),
  `system.storageIntro` (the database, or this process's memory without
  one), `system.storage.settings.what`,
  `system.storage.hint.single_server`, `system.storage.hint.uncached`
  ("Every request reads the stored settings", not "the settings table",
  which a memory-only setup does not have), `system.storage.custom`,
  `logo.configured` ("Set in the app's panel options"),
  `mcp.notInstalledHint`, which the System page shows under the MCP row
  ("The MCP server is not available in this port yet"),
  `edge.unreadable` (the Dashboard's and the Rules page's edge card: 'Run
  "npx shieldon migrate"'), `secret.hintConfig` (the Settings and Edge
  pages' credential that the app's static settings give: "Comes from the
  static settings the app gives, not stored here") and
  the Rule components page's and the Edge pages' words that no
  screenshot shows, which name the app's pipeline and static settings
  instead of `config/shieldon.php` or `php artisan shieldon:edge-ranges`:
  `components.how.config` (the About tab), `components.fromConfig`,
  `components.resetConfirm`, `components.resetDone`, `probes.intro`
  (inside "Paths it looks for, and a tester", closed on the page),
  `blocklist.keepBanNote` (the remove dialog) and `ranges.manualList`
  (Azure's ranges only: "edit it below"). `components.how.config`,
  `components.resetConfirm` and `components.resetDone` say that saved
  order and switches apply from the next request, as PHP's do: true,
  since the firewall's ArrangedPipeline runs the stored layout (see "Rule
  components" below). It adds three keys for this runtime's rows:
  `system.row.node` ("Node.js") and `system.state.rest_api.not_installed`
  / `system.state.mcp.not_installed` ("Not available in this port yet").
- **The copied tests that read those words** (`test/system.test.tsx`,
  `test/apikeys.test.tsx`, `test/logo.test.tsx`, `test/edge.test.tsx`,
  `test/edgepage.test.tsx`, `test/components.test.tsx`) expect this
  port's.
- **The build** in `panel/public` is this frontend's, so its JavaScript
  and CSS hashes differ from the PHP repository's `public/`.

None of these is on a page the screenshots compare outside the
allow-list: the System page is allow-listed whole, and the other words
are not on the seed's screens (the Components page's words above are on
its About tab, in a closed section or in a dialog; the seed's edge
state reads, and its Cloudflare token is stored, which shows
`secret.hint`). After `--sync`,
apply them again (`git diff` shows what the copy undid).

**PHP words still on a served page**, and why they stay:

- `settings.intro` (the Settings page: "A value changed here replaces
  the one in config/shieldon.php; 'Use config value' brings that one
  back") and `help.edge.providers.google.credentials` (the help of the
  Google Cloud Armor credentials, naming `config/shieldon.php`). The
  contract's list of "The frontend's own words" does not name them, and
  `settings.intro` is on the Settings baseline, which is compared to 0
  pixels: rewording it here would break that screenshot. To raise in the
  PHP repository: add both keys to the contract's list, and
  `settings.intro` to the Settings screenshot's allow-list (or let the
  server give the words), so a port can reword them.
- `system.configCached`, `system.routesCached` and
  `system.hint.restNotRouted` (`php artisan config:cache`,
  `route:cache`): the System page shows them only when the server says
  the configuration or the routes are cached, or the REST API is
  installed but not routed, which this port never reports.
- The words of the Edge and Rule components baselines, compared to 0
  pixels: `edgePage.intro` ("replaces the one in config/shieldon.php and
  .env"), `edgePage.proxyNone` ("None: Laravel's TrustProxies decides
  the client IP"), `edgePage.proxyHint` (`config/shieldon.php`,
  `SHIELDON_TRUSTED_PROXY_PRESET`), `help.edge.sync_on_change`
  (`shieldon:edge-sync`), `components.stored` ("Saved here over
  config/shieldon.php") and the descriptions of the stages
  `rule_list` (`shieldon:ban`), `honeypot`
  (`php artisan shieldon:honeypot generate`), `header`
  (`config/shieldon.php`) and `cookie` (`<x-shieldon::cookie-script />`). To raise in the PHP
  repository as for `settings.intro`: name them in the contract's list
  and allow-list them on the Edge and Components screenshots. An
  earlier rewording of `edgePage.proxyNone` here was taken back for
  this reason.
- The MCP and REST API words (`mcp.disabledHint`, `mcp.notRoutedHint`,
  `mcp.install`, `apiDocs.*`), settled with their pages.

### The server

| PHP package (Laravel)                                                                                                                                                                                  | Here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Why                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The built files are served from Laravel's `public/` by the web server, under `/vendor/shieldon/`.                                                                                                      | `Panel` serves them itself, under `<path>/static/` (for example `/shieldon/static/assets/main-B3xcYvt1.js`): files under `assets/` (their names carry a content hash) for a year, `immutable`; the favicons for an hour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | A Node package has no public folder of the host's to publish into, and the panel stays mountable on any server with one handler.                                                                                                                                                                    |
| The shell shows an alert when the built files are missing (`php artisan shieldon:install` not run).                                                                                                    | No alert: the built files are in the package, and the panel refuses to start when its manifest is missing ("reinstall the shieldon package").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Nothing to publish, so nothing can be missing.                                                                                                                                                                                                                                                      |
| `ShellBootstrap.appName` is Laravel's `app.name`.                                                                                                                                                      | The `appName` option, `Shieldon` by default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The contract marks it as the runtime's (`x-shieldon-ecosystem`).                                                                                                                                                                                                                                    |
| The session cookie is Laravel's (`laravel_session`, or the app's name).                                                                                                                                | `shieldon_panel_session` by default, the `cookieName` option.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Same: the cookie's name is the runtime's.                                                                                                                                                                                                                                                           |
| Laravel's encrypted cookie session, the CSRF token in the session.                                                                                                                                     | Server-side sessions behind `SessionStore` (memory, SQL or any `Cache`: `CacheSessionStore`), an opaque random id in the cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over TLS or with `secureCookie`), the store keyed by the id's SHA-256, one CSRF token per session; a new id and a new CSRF token at the password, at the code, on a new password and on signing out, as Laravel's `Session::regenerate()` gives them.                                                                                                                                                                                                                                                                                                     | The contract says what the frontend sees, not how a session is kept; Node has no session layer of its own.                                                                                                                                                                                          |
| Laravel's middleware, route by route: the session, `VerifyCsrfToken`, `AuthorizePanel` (with `setup`), `RequirePermission`, `RequireConfirmation`, `ThrottleRequests`.                                 | One table of the operations served (`Panel.operations`: operationId, method, path, `x-shieldon-auth`, `x-shieldon-permission`, `x-shieldon-sudo`, `x-shieldon-throttle`, held to `openapi.json` by a test), checked by `Panel.handle()` in that order before the handler: CSRF 419, 401 or the redirect to the login page, 403 `two_factor_setup`, 403 `forbidden` with the first permission missing, 423 `confirm`, 429.                                                                                                                                                                                                                                                                                                       | A later stage adds an operation as one row of the table and a handler.                                                                                                                                                                                                                              |
| The CSRF token is checked on `POST`, `PUT`, `PATCH` and `DELETE`, from `X-CSRF-TOKEN` (or Laravel's encrypted `X-XSRF-TOKEN` cookie).                                                                  | From `X-CSRF-TOKEN` only, on every method but `GET` and `HEAD`, compared in constant time. A page (not JSON) gets the 419 as a bare HTML page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The frontend sends the header; there is no `XSRF-TOKEN` cookie here.                                                                                                                                                                                                                                |
| Every answer carries Laravel's `Cache-Control: no-cache, private`.                                                                                                                                     | Every JSON answer (and each 204) carries the same; the shell `no-store, private`, as the contract asks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Answers hold a CSRF token, a TOTP secret or recovery codes.                                                                                                                                                                                                                                         |
| A new password (`PUT /api/account/password`) renews the session (`PanelAuth::renew()`: a new id and a new CSRF token); the other sessions end when their fingerprint no longer matches.                | The same new id and token (the answer's `csrf_token`), and the account's other sessions are also deleted from the store at once, beside the fingerprint check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A session of the old password is gone from the store, not only refused.                                                                                                                                                                                                                             |
| The sign-in throttle and `ThrottleRequests` count on Laravel's RateLimiter: a window starts at the first failure.                                                                                      | `LoginThrottle` and the routes' limits count on a `CounterStore` (the `counters` option; this process's memory by default, `SqlCounterStore` or a `CacheCounterStore` for several processes), in fixed windows of 60 seconds (900 for the per-account code limit): `Retry-After` is the time to the window's end. A burst across a window's edge can reach twice a limit (5 wrong passwords in a minute's last second and 5 in the next one's first; 15 wrong codes on each side of a 900-second edge), where Laravel's window, started at the first failure, allows the limit once. The route limits count by client address, in one atomic increment whose result decides (requests at once cannot all slip under the limit). | A `CounterStore` makes each count atomic in every store of the package, but has no "first hit" time; at the seed's `now`, on a window's edge, both give 60 as the cases expect. Even doubled, guessing a 6-digit code or a password stays out of reach: at most 30 codes in 15 minutes per account. |
| The two-factor policy is a row of `shieldon_files`.                                                                                                                                                    | `TwoFactorPolicyStore`: `InMemoryTwoFactorPolicyStore` (the default, no role), or `SqlTwoFactorPolicyStore` in the `panel_files` table `PanelSqlSchema` creates. Its screen (`updateTwoFactorPolicy`) comes with the Users stage.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Stores are injected here, as the accounts and sessions are.                                                                                                                                                                                                                                         |
| The audit log (`AuditTrail`) records the sign-in and account events in `shieldon_audit`.                                                                                                               | The same events and fields (`AuditEvent`, actor, target, `after`, address, `User-Agent`) go to the `audit` option's `PanelAuditTrail`, or nowhere without one. The option, `PanelAuditTrail`, its entry and `AuditEvent` are `@experimental` until the audit log stage: they may change in a minor release.                                                                                                                                                                                                                                                                                                                                                                                                                     | The audit log, its store and `GET /api/audit` come in a later stage (P3).                                                                                                                                                                                                                           |
| Laravel reads the body as JSON or a form, of any size PHP allows.                                                                                                                                      | JSON only (any other type is no input), at most 1 MiB; a larger body gets 413.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The frontend sends JSON; the logo upload (multipart) comes with the Settings stage.                                                                                                                                                                                                                 |
| Laravel's validation messages.                                                                                                                                                                         | The same rules (`required`, `string`, `max`, `required_without`, `confirmed`) with Laravel's English messages, one per input.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | The contract compares the inputs of `errors`, not their messages.                                                                                                                                                                                                                                   |
| The session keeps `Accounts::fingerprint()`, the SHA-256 of the password hash, and ends when it no longer matches.                                                                                     | The same: `Accounts.fingerprint()`, kept in the session's data at sign-in, compared in constant time on every request. A new password (from the panel or `shieldon admin password`) ends every older session whichever store keeps them, the server's own memory included; `admin password` also empties the sessions of the store it opened, as cleanup.                                                                                                                                                                                                                                                                                                                                                                       | The CLI runs in another process than the server, and cannot reach an in-memory store.                                                                                                                                                                                                               |
| A session is written back on every request.                                                                                                                                                            | Written back when it changed, or at most once a minute to move its expiry on; `InMemorySessionStore` holds at most `maxGuests` guest sessions (10 000 by default), dropping the oldest guests first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | A read costs no write, two requests at once do not undo each other's changes, and a flood of requests without a cookie cannot grow memory without bound.                                                                                                                                            |
| A failed sign-in with an unknown username checks the password against the first account's hash.                                                                                                        | Against a dummy hash with the hasher's iterations.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The same cost, without reading every account.                                                                                                                                                                                                                                                       |
| A JSON request of an account that must set up two-factor authentication gets 403 `two_factor_setup` on a `signed_in` route (`GET /logo` and the shell pages with `Accept: application/json` included). | The same, in `Panel.handle()`'s checks between `x-shieldon-auth` and the permissions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | It came with signing in.                                                                                                                                                                                                                                                                            |
| Passwords hashed by Laravel's `Hash` (bcrypt or Argon2).                                                                                                                                               | PBKDF2-HMAC-SHA256 in a PHC string, `$pbkdf2-sha256$i=600000$<salt>$<key>`, 16-byte salt, rehashed on sign-in when below the current iteration count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `node:crypto` has no bcrypt or Argon2, and the package has no runtime dependency. Accounts are not shared with the PHP package anyway (the contract's README).                                                                                                                                      |
| Secrets at rest (TOTP secrets) sealed by Laravel's `Crypt` with `APP_KEY`.                                                                                                                             | `KeyedSecretBox`: AES-256-GCM with a key derived (HKDF-SHA256) from the `secretKey` option, at least 32 characters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Same reason.                                                                                                                                                                                                                                                                                        |
| The first Owner: `php artisan shieldon:user`.                                                                                                                                                          | `npx shieldon admin create`, on a SQLite file (`--sqlite`), a configuration (`--config` with a JSON file or a module, the `SHIELDON_DB_*` variables, or `shieldonCli()` in the app's script for MySQL and PostgreSQL) or the stores a config module exports; `shieldon migrate` creates the tables; `admin password` resets a password and ends the account's sessions, `admin reset-2fa` turns two-factor authentication off, `admin list` lists the accounts.                                                                                                                                                                                                                                                                 | The command line of a Node package. As in PHP, no web page creates the first account.                                                                                                                                                                                                               |
| The logo is uploaded on the Settings page and served by `getLogo`.                                                                                                                                     | `getLogo` answers 404 until there is a logo: the `logos` option takes a `LogoStore`, which nothing in the package implements yet, and the upload comes with the Settings API.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A later stage.                                                                                                                                                                                                                                                                                      |

Routing follows the contract's operations: `Panel.operations` lists
those served so far (the auth operations `getSession`, `login`,
`verifyTwoFactor`, `logout` and `confirmPassword`; the account's
`getAccount`, `changePassword`, `beginTwoFactor`, `disableTwoFactor`,
`confirmTwoFactor` and `regenerateRecoveryCodes`; then `getLoginPage`,
`getLogo`, `getShellHome` and the catch-all `getShellPage`, last), each
with its operationId, method, path, `x-shieldon-auth`,
`x-shieldon-permission`, `x-shieldon-sudo` and `x-shieldon-throttle`,
and a test holds the list to `openapi.json` (every other operation is
under `/api/`, for the later stages). Each part of the API gives its own
rows (`AuthApi.operations()`, `AccountApi.operations()`), built by
`operation()`: the contract's path compiles to a matcher, each `{name}`
one segment or the pattern `where` gives it (as Laravel's `->where()`;
`getShellPage`'s `{page}` takes the SPA's pages), and the handler gets
the URL-decoded parameters as `context.params`. As in Laravel,
trailing slashes are trimmed before matching: `/shieldon/rules/` is
`/shieldon/rules`. JSON or a page is decided as Laravel's
`expectsJson()` decides, the Accept types sorted by `q` first.

The contract's cases replay against this server: `test/panel/cases.test.ts`
replays every case whose steps call only operations served so far (76:
the login page, the shell's pages, the logo, signing in, sudo mode and
the account, the Login and Account screens' cases included), each on a
freshly loaded seed (`test/panel/seed.ts`) with the clock at its `now`,
through HTTP with `Host: localhost`, the actor signed in through the
API as the README says, the README's rules for headers (the
`Content-Security-Policy` headers as a set of policies) and
placeholders, and each answer checked against the operation's documented
statuses and schemas in `openapi.json`. The test lists the cases of a
served operation that still call a later one (`confirmPassword` calls
`createUser`, `logout` calls `getDashboard`, the other screens' cases...)
and fails when another case is skipped, or a listed one could run; each
listed case is still replayed up to the step that calls a later
operation (`confirmPassword`'s confirmation, `logout`'s sign-out, a
screen's shell page), so 93 of the 94 cases of the operations served
here are compared, at least in part. The
answers are written by `JSON.stringify`, which never writes `1.0` for
an integer, so the README's integer rule holds by construction.

### The read-only pages

The panel reads the firewall's own stores, given as options (`rules`,
`logs`, `settings`, `edgeState`; `Shieldon.panelOptions()` passes the
configured ones), each this process's memory by default. Where the PHP
package reads the Laravel app, here:

- **Dashboard.** `status.stages` lists the stages switched on, in the
  order the Rule components page shows them (below), which is the order
  the firewall runs them in, by their class names (`IpRule`,
  `component:<id>` for a rule component; an app's stage registered
  without a class, by its id); `status.enabled` is true (the panel does
  not see whether the app runs the firewall), and `status.logs` says
  whether a `logs` store was given.
- **Settings.** Each setting's `default` is the PHP package's
  `config/shieldon.php` default with the app's static settings over it
  (`Shieldon.create()`'s `settings`, the pipeline's `SettingsLoader`;
  `staticSettings` for a panel without an `ArrangedPipeline`), the same
  the firewall's stages are built from;
  the stored credentials are opened with `settingsSecrets` (a
  `KeyedSecretBox` under the panel's secret key by default) and never
  sent back.
- **Audit log.** `listAudit` reads the `audit` option, a
  `PanelAuditStore`: `InMemoryAuditStore` by default, `SqlAuditStore`
  (`panel_audit`, created by `migrate()` with the panel's tables) from
  `Shieldon.panelOptions()`. Every sign-in and account event goes there,
  and so does each change of `shieldon admin` (`users.create`,
  `users.password`, `users.two_factor_reset`, as PHP's `shieldon:admin`
  writes them) with the actor
  `{ type: "console", id: null, name: "shieldon admin <task>" }` (PHP:
  "artisan shieldon:admin"), into the
  audit log of the configuration the command opened. `InMemoryAuditStore`
  keeps the newest 10 000 entries (its `capacity`), so failed sign-ins
  from many addresses cannot grow the process without bound; for a
  lasting log use `SqlAuditStore` and prune it (`prune(before)`) on a
  schedule: this port has no retention setting or prune command yet (PHP:
  `shieldon.audit.retention_days`, `shieldon:prune --audit-days`).
- **Query checks.** Each parameter gets the message of every rule it
  breaks, as Laravel without `bail` ("0.5" for `per_page`: not an
  integer, and less than 1). One difference: Laravel's `date` asks PHP's
  `strtotime()`, which also takes words, so for a `since` that is not ISO
  8601 PHP may add "must be a valid date" to the format's message; here
  it gets the format's message alone. The contract's cases hold none of
  these.
- **System.** The rows are this runtime's: Shieldon's version, Node.js,
  `NODE_ENV`, the panel's path and idle sign-out with their
  `SHIELDON_*` variables, the switches the settings hold, the pipeline
  (`pipeline`: "10 of 15" stages on; `pipeline_overrides`: the stages the
  Rule components page switched against the configured `stages`, with
  `command: null` where PHP gives `php artisan shieldon:pipeline --reset`:
  this port has no pipeline command yet; `shieldon pipeline --reset` is
  to come with the CLI's pipeline commands), the edge
  firewalls, and the REST API and MCP server as not available in this
  port yet. The variables are the `SHIELDON_*` ones `Shieldon.create()`
  reads (the secret key only as set or not). The storage table says
  where each kind of data is kept (this process's memory, SQLite, a
  database server, a cache, or the app's own class). The health checks
  are those of the PHP package's `shieldon:doctor` that apply here, run
  without a network call:
  - `Settings`: the static and the stored settings are valid;
  - `Stored credentials`: each one stored opens with `settingsSecrets`
    (fails when the secret key changed since; none stored, no check);
  - `Inspection stages`: the firewall's pipeline built as a request
    builds it ("10 of 15 on"; a failure names the error's class), or a
    warning when the panel was given an `InspectionPipeline` built by
    hand (the page's order and switches do not reach it) or no pipeline;
  - `Inspection pipeline order`, as PHP's doctor checks it: whether the
    order was saved, the stages switched against the configuration, the
    stored ids no stage has any more (a warning) and what the order judge
    finds (an error as a warning);
  - `Rule store`, `Firewall log`, `Audit log`, `Edge sync state`: each
    answers a read (`npx shieldon migrate` when a table is missing);
  - `Counter store`: a new counter starts at 1; `Counters on one server`
    warns when they are this process's memory or one SQLite file;
  - the edge: skipped with none in `edge.drivers`, each listed one built
    from its settings, `Edge dry run` when `edge.dry_run` is on,
    `Edge sync` ("No sync yet") or `Edge last sync <name>` (a warning when it
    failed);
  - `Admin panel sign-in`: an Owner exists (a warning without one: 'run
    "npx shieldon admin create"'), `Panel sessions` and
    `Two-factor policy` answer a read.

  PHP's checks of the components table, the honeypot and probes, the
  CAPTCHA driver, alerts, the queue, the trusted proxy ranges' age, the
  gate mode and the logo are left out: this port has no such
  configuration yet, or the panel is not given it. `runNetworkChecks` also asks each listed edge
  firewall for its list through the `edgeHttp` client (`fetch()` by
  default). A failure is named by its class only, never with its
  message, which could hold a connection string.

- **Rule components.** The PHP package's configuration
  (`shieldon.stages`) is the app's `stages` here (`Shieldon.create()`'s
  `stages`, an `ArrangedPipeline`'s option): its stages by id, in their
  default order, each `true` for one of Shieldon's own, a Stage
  instance, or `{ create, describe? }`, a factory (`StageRegistry`;
  `StageRegistry.DEFAULT`, PHP's list, by default). Shieldon's own
  stages it leaves out follow, switched off, and the components of the
  pipeline's `components` (`ComponentRepository`: on a database
  `Shieldon.create()` gives `SqlComponentRepository`, the PHP package's
  `components` table, so every process on it shares them;
  `InMemoryComponentRepository` for `driver: 'memory'`) go before the first filter,
  switched off, as PHP's `PipelineCatalog` places them. What the page
  stores (`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`)
  goes over that, as in PHP (`PipelineLayout`). One `PipelineCatalog`
  does this for the firewall and for every page: the dashboard, the
  System page, `getPipeline`, `checkPipeline`, `trialPipeline` and the
  probes read the same layout and build stages the same way. A stage's
  `class` is its JavaScript class name; the contract's cases compare
  the descriptions of Shieldon's own stages as PHP words them, so the
  three whose Core description names this package's tools
  (`rule_list`, `honeypot`, `cookie`) are sent with the PHP package's
  words (the frontend shows its own translations, not these).

  The firewall runs that layout: `ArrangedPipeline` reads the stored
  settings on each request (one read of the settings store) and, while
  a component is switched on, the components' version; it builds the
  stages switched on again only when either changed (a stamp of every
  stored setting and that version), and reuses them otherwise. Only the
  stages switched on are built, so a stage switched off never runs its
  constructor or its factory; Shieldon's own are built from the settings
  in force (`BuiltinStageFactory`), as PHP's `StageFactory` builds them
  from config/shieldon.php and the stored settings, so one switched on
  in the panel works without app code. A change is in force from the
  next request in every process that shares the settings store: the SQL
  settings store is not cached (the System page's storage table says
  so), so the bound is one request; an app whose own settings store
  caches is as fresh as its cache. The components table is read on each
  request while a component is switched on (not cached either; PHP's
  `ComponentStore` keeps the rows in the settings cache), and a
  component is built once per version of the rows. Requests that arrive
  during a build wait for it; a failed build is not kept, nor a build
  from a read older than the one in place. Any change to a stored
  setting, even one no stage reads, builds the stages again; PHP builds
  them again on each request instead (its container is per request).
  There is no optional settings cache yet (PHP's `shieldon.settings.cache`
  with its `cache_ttl`), so every request reads the settings store.

  The length of a temporary ban is read the same way: `Shieldon.firewall()`
  bans a challenged visitor for the stored `bans.temporary_seconds` in
  force (`StoredTemporaryBans`; null there for none), which the
  dashboard's `temporary_ban_seconds` and the order judge read too, as
  PHP's `Firewall` reads it. `firewall({ banSeconds })` overrides it,
  and the panel then still shows the stored value. `ipv6_prefix` is read
  by the stages built from the settings; an app's own `RequestedBans`
  passed to `firewall()` keeps the prefix it was built with.

  An app's factory or instance under the id of one of Shieldon's own
  stages replaces how that stage is built, as a container binding of the
  stage's class does in PHP: the page still lists it as Shieldon's stage
  of that id (its class, description and `source: builtin`), since PHP's
  `PipelineCatalog` describes the configured class, not the binding.

  An app that builds an `InspectionPipeline` by hand and runs it in a
  Firewall of its own can still give it to the panel (`pipeline`): the
  page then describes its stages, the dry run runs its instances, and
  the `Inspection stages` health check warns that the page's order and
  switches do not reach it. Its components, honeypot traps and routes
  are the panel's `components`, `traps` and `routes` options (which
  `panelOptions({ pipeline })` fills from the configuration; refused
  beside an `ArrangedPipeline`, which has its own); the pipeline's own
  `ComponentStage`s are not listed, the components come from that
  repository. One gap remains: the panel does not change the pipeline
  yet (`arrangePipeline` and the components' changes come with the next
  stage), so until then the stores (`ArrangePipeline` over
  `UpdateSettings`, a `ComponentRepository`'s `add()`) change it.

- **Dry run and probe tester.** `trialPipeline` runs only the stages
  checked in memory, as PHP does. A stage the firewall's
  `ArrangedPipeline` has built is reused, as PHP's container hands out
  its singletons, so an app's factory is not called again for a dry run;
  any other is built as the firewall builds it (`PipelineCatalog.build()`)
  for the stored layout, so the trusted-crawler flag of the honeypot and
  the probes follows the stored order, as in PHP, not the order being
  tried; components are built afresh. Shieldon's own (`ip`, `user_agent`,
  `header`, `honeypot`, `probes`) from the settings in force, the
  components, and an app stage described with `cost: memory` (its
  instance, or what its factory gives). The crawlers the honeypot and
  the probes spare a long ban are those of `rules.trusted_bots` as PHP's
  `StageFactory` reads them: Shieldon's defaults unless `defaults` is
  false, then the app's `bots` (a name mapped to `user_agents` and
  `domains`), while the trusted crawlers' stage runs before them in the
  stored layout. The honeypot needs the pipeline's `traps` (`TrapFile`
  or `TrapSet`); without them it lets every request through, as the
  stage does without a trap file. The probes' route check and
  `testProbe`'s `route` ask the pipeline's `routes` (`AppRoutes`), null
  without them; `lookup` is always false (this port cannot tell a route
  that looks the path up). The visitor the routes get in the tester is
  the firewall's: the path, the method and the `Host` header, with
  `host` and `scheme` null, as Core's `VisitorFactory` leaves them (PHP
  gives the request's host and scheme, which this port's firewall does
  not read either). The ban a deciding stage asks for is shown only
  where the firewall would store it (`RequestedBans`); nothing is
  counted or stored.
- **Edge blocklist and ranges.** The blocklist reads the sync state
  (`edgeState`) and the bans, as PHP's `EdgeBlocklistView` does;
  `sync_queued` is always false (this port has no queue). The ranges are
  the edge networks' lists Shieldon ships (`EdgeRanges`), or those the
  `edgeRanges` option gives (`new LoadedEdgeRanges(dir)` for lists
  refreshed into `dir`). `testEdgeProvider` builds the provider from the
  settings in force and reads its list through `edgeHttp`; in the tests a
  fake answers, never the network.

The screenshots of the pages served so far match the contract's
baselines, 0 pixels apart in the Chromium `browser.json` names:

```sh
sh scripts/panel-port-screenshots.sh     # every page served by default; FUZZY=1 for another Chromium build
```

serves the panel on the seed on `127.0.0.1` (`node
scripts/panel-seed-server.mjs --port 8710`, which runs
`test/panel/seed-server.ts` through the TypeScript of the dev
dependencies), takes the pages with `node scripts/panel-screenshots.mjs
--base-url`, signing in as the harness does, and compares them with
`contracts/panel/screenshots`. The pages served so far are Login (and
mobile), Account, Dashboard (and mobile), Rules (and mobile), Logs,
Audit, Users, Settings, System (allow-listed: it shows this runtime),
Edge, EdgeBlocklist, EdgeRanges and Components:

```sh
PAGES=Login,Account,Dashboard,Rules,Logs,Audit,Users,Settings,System,Edge,EdgeBlocklist,EdgeRanges,Components sh scripts/panel-port-screenshots.sh
```

The dev server's seed (`test/panel/seed.ts`) loads every section the
read-only pages show at the seed's frozen time: the accounts, the rules,
the 360 log entries, the 27 audit entries, the stored settings (the
Cloudflare token sealed as the panel stores it), the pipeline (an
`ArrangedPipeline` of the PHP package's eight configured stages, the seed's stored order and switches
as settings, and its two components) and the Cloudflare sync with a fake Cloudflare
answering the network checks. The harness also runs on the built files alone
(`node scripts/panel-screenshots.mjs --assets panel/public`) and
matches the baselines.

## Storage

The PHP package keeps the panel's accounts in the app's `users` table,
its two-factor policy in `shieldon_files`, its rate limits in the
counters' cache store and its sessions in Laravel's session driver, each
chosen in `config/shieldon.php`. Here one configuration chooses them too
(README "Choosing the storage"): `Shieldon.create()` puts the accounts
(`panel_users`), the two-factor policy (`panel_files`) and, by default,
the sessions (`panel_sessions`) in the `database` every other table is in,
the sign-in throttle and the routes' limits in `counters`, and
`panel.sessions` may move the sessions to a cache (`CacheSessionStore`)
or this process's memory. `panelOptions()` gives the panel's options over
those stores, `migrate()` (and `shieldon migrate`) creates the panel's
tables with the firewall's, and `shieldon admin` reads the same
configuration, so the command and the server see the same accounts and
sessions.

| Store                                      | `database.driver: memory`      | `sqlite`, `mysql`, `pgsql`                | with `cache`        |
| ------------------------------------------ | ------------------------------ | ----------------------------------------- | ------------------- |
| Accounts                                   | `InMemoryAccountStore`         | `SqlAccountStore` (`panel_users`)         | -                   |
| Two-factor policy                          | `InMemoryTwoFactorPolicyStore` | `SqlTwoFactorPolicyStore` (`panel_files`) | -                   |
| Sessions (`panel.sessions`)                | `InMemorySessionStore`         | `SqlSessionStore` (`panel_sessions`)      | `CacheSessionStore` |
| Sign-in throttle, rate limits (`counters`) | `InMemoryCounterStore`         | `SqlCounterStore` (`counters`)            | `CacheCounterStore` |
| Audit log (`panel.audit`)                  | `InMemoryAuditStore`           | `SqlAuditStore` (`panel_audit`)           | -                   |

On one server or several: `sqlite` is one host's file; `mysql` and
`pgsql` give every server the same accounts, policy and sessions, and
their `SqlCounterStore` throttles exactly across servers; a `cache`
shares sessions and counters with every process on it, but
`CacheCounterStore` is not atomic (two wrong passwords at the same instant
may count once); `memory` sessions and counters are per process even when
the database is shared, so a sign-in lasts only on the process that made
it and each process throttles on its own.

`CacheSessionStore` keeps each session under the SHA-256 of its id, with
an index of each account's sessions so a new password can end them; a
cache has no atomic update, so two sign-ins of one account at the same
instant may leave one out of the index, and the password fingerprint
check ends that one on its next request. The stores can still be given to
`Panel` one by one, as before.

## Building and checking

```sh
sh scripts/panel-check.sh
```

runs the frontend's own gates, as the PHP repository runs them: `npm ci`,
type check, lint, its tests with their 100 % coverage gate, the build into
`panel/public`, then fails when the fresh build differs from the committed
one, and runs the screenshot harness's tests. CI runs it in the job
"Panel frontend". After a change to the frontend (that is, after copying a
newer one), commit `panel/public` with it.

## Updating from the PHP repository

With the PHP repository checked out next to this one (or
`SHIELDON_PHP_DIR` pointing at it):

```sh
sh scripts/panel-diff.sh --stat          # what changed upstream since UPSTREAM
sh scripts/panel-diff.sh <ref>           # the full diff, to <ref> (HEAD by default)
sh scripts/panel-diff.sh --check         # the copies still match UPSTREAM
```

To update to a newer commit of the PHP repository:

```sh
sh scripts/panel-diff.sh --sync <ref>    # copy every path of the table again, from <ref>
```

copies each path of the table above from `<ref>` with `git ls-tree` and
`git show` (not `git archive`: the PHP repository's `.gitattributes`
export-ignores `/contracts`, `/resources/panel` and `/scripts`, so an
archive leaves them out), deletes the files `<ref>` no longer has, and
writes `<ref>`'s hash in both `UPSTREAM` files. Then:

1. take over any change to `src/Core/Http/EdgeRanges` (the bundled range
   lists and the dates they were taken, which the seed and the Edge
   screenshots use) into this package's snapshot in
   `src/http/edge-ranges/` (`sh scripts/panel-diff.sh --stat` before the
   sync lists it);
2. read `contracts/panel/CHANGELOG.md` from the previous `UPSTREAM` up
   for what the server has to follow;
3. run `sh scripts/panel-check.sh` (the build must equal the copied
   `panel/public`), `sh scripts/panel-diff.sh --check` and the tests,
   replay the cases and take the screenshots;
4. commit the copies, the build and the `UPSTREAM` files together.

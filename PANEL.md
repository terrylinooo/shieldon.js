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
`shieldon admin` command behind them. This one (P1b) adds signing in,
two-factor authentication, sudo mode and the Account page's API. The
other screens' JSON API comes in the next stages; until then their API
calls answer 404.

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

None: every file of `panel/resources/panel` (and of the other copies) is
the PHP repository's at `UPSTREAM`, byte for byte, and the build in
`panel/public` is the PHP repository's `public/` at `UPSTREAM` (same file
names, same hashes). `scripts/panel-diff.sh --check` proves both against
a checkout of the PHP repository, and `scripts/panel-check.sh` that a
fresh build here gives the same files.

The words the frontend itself writes about the PHP package (the System
page's labels, the API docs page) are the PHP package's for now: they
change in the PHP repository first, when the ports' wording is settled.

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

The screenshots of the pages served so far match the contract's
baselines, 0 pixels apart in the Chromium `browser.json` names:

```sh
sh scripts/panel-port-screenshots.sh     # PAGES=Login,Account by default; FUZZY=1 for another Chromium build
```

serves the panel on the seed on `127.0.0.1` (`node
scripts/panel-seed-server.mjs --port 8710`, which runs
`test/panel/seed-server.ts` through the TypeScript of the dev
dependencies), takes the pages with `node scripts/panel-screenshots.mjs
--base-url`, signing in as the harness does, and compares them with
`contracts/panel/screenshots`. Until the audit log comes, the dev server
answers the harness's one `GET /api/audit` (the sign-in it checks) from
the panel's audit trail. The harness also runs on the built files alone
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

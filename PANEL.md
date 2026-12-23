# The admin panel

The admin panel of Shieldon 3.x, served by this package: the PHP
package's React frontend, unchanged, in front of a server written here
that answers the panel's API contract (`contracts/panel`). This document
says what is copied from the PHP repository and where, how it is built
and checked, and where the panel served here differs from the PHP
package's. The README's "Admin panel (preview)" section shows how to
mount it.

The panel comes in stages. This one (P1a) serves the login page, the
panel's pages and the built files, with the accounts, sessions and the
`shieldon admin` command behind them. Signing in, two-factor
authentication and the screens' JSON API come in the next stages; until
then the panel's pages load and their API calls answer 404.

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

| PHP package (Laravel)                                                                                                                                                                                  | Here                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The built files are served from Laravel's `public/` by the web server, under `/vendor/shieldon/`.                                                                                                      | `Panel` serves them itself, under `<path>/static/` (for example `/shieldon/static/assets/main-B3xcYvt1.js`): files under `assets/` (their names carry a content hash) for a year, `immutable`; the favicons for an hour.                                                                                                                                  | A Node package has no public folder of the host's to publish into, and the panel stays mountable on any server with one handler.                               |
| The shell shows an alert when the built files are missing (`php artisan shieldon:install` not run).                                                                                                    | No alert: the built files are in the package, and the panel refuses to start when its manifest is missing ("reinstall the shieldon package").                                                                                                                                                                                                             | Nothing to publish, so nothing can be missing.                                                                                                                 |
| `ShellBootstrap.appName` is Laravel's `app.name`.                                                                                                                                                      | The `appName` option, `Shieldon` by default.                                                                                                                                                                                                                                                                                                              | The contract marks it as the runtime's (`x-shieldon-ecosystem`).                                                                                               |
| The session cookie is Laravel's (`laravel_session`, or the app's name).                                                                                                                                | `shieldon_panel_session` by default, the `cookieName` option.                                                                                                                                                                                                                                                                                             | Same: the cookie's name is the runtime's.                                                                                                                      |
| Laravel's encrypted cookie session, the CSRF token in the session.                                                                                                                                     | Server-side sessions behind `SessionStore` (memory or SQL), an opaque random id in the cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over TLS or with `secureCookie`), the store keyed by the id's SHA-256, one CSRF token per session, a new id on sign-in.                                                                                               | The contract says what the frontend sees, not how a session is kept; Node has no session layer of its own.                                                     |
| The session keeps `Accounts::fingerprint()`, the SHA-256 of the password hash, and ends when it no longer matches.                                                                                     | The same: `Accounts.fingerprint()`, kept in the session's data at sign-in, compared in constant time on every request. A new password (from the panel or `shieldon admin password`) ends every older session whichever store keeps them, the server's own memory included; `admin password` also empties the sessions of the store it opened, as cleanup. | The CLI runs in another process than the server, and cannot reach an in-memory store.                                                                          |
| A session is written back on every request.                                                                                                                                                            | Written back when it changed, or at most once a minute to move its expiry on; `InMemorySessionStore` holds at most `maxGuests` guest sessions (10 000 by default), dropping the oldest guests first.                                                                                                                                                      | A read costs no write, two requests at once do not undo each other's changes, and a flood of requests without a cookie cannot grow memory without bound.       |
| A failed sign-in with an unknown username checks the password against the first account's hash.                                                                                                        | Against a dummy hash with the hasher's iterations.                                                                                                                                                                                                                                                                                                        | The same cost, without reading every account.                                                                                                                  |
| A JSON request of an account that must set up two-factor authentication gets 403 `two_factor_setup` on a `signed_in` route (`GET /logo` and the shell pages with `Accept: application/json` included). | Not yet: two-factor authentication and its policy come with the sign-in stage (P1b), and with it this rule, in `Panel.handle()`'s pipeline between `x-shieldon-auth` and the handler. Until then no one can sign in.                                                                                                                                      | A later stage.                                                                                                                                                 |
| Passwords hashed by Laravel's `Hash` (bcrypt or Argon2).                                                                                                                                               | PBKDF2-HMAC-SHA256 in a PHC string, `$pbkdf2-sha256$i=600000$<salt>$<key>`, 16-byte salt, rehashed on sign-in when below the current iteration count.                                                                                                                                                                                                     | `node:crypto` has no bcrypt or Argon2, and the package has no runtime dependency. Accounts are not shared with the PHP package anyway (the contract's README). |
| Secrets at rest (TOTP secrets) sealed by Laravel's `Crypt` with `APP_KEY`.                                                                                                                             | `KeyedSecretBox`: AES-256-GCM with a key derived (HKDF-SHA256) from the `secretKey` option, at least 32 characters.                                                                                                                                                                                                                                       | Same reason.                                                                                                                                                   |
| The first Owner: `php artisan shieldon:user`.                                                                                                                                                          | `npx shieldon admin create`, on a SQLite file (`--sqlite`) or the stores a config module exports (`--config`); `admin password` resets a password and ends the account's sessions, `admin reset-2fa` turns two-factor authentication off, `admin list` lists the accounts.                                                                                | The command line of a Node package. As in PHP, no web page creates the first account.                                                                          |
| The logo is uploaded on the Settings page and served by `getLogo`.                                                                                                                                     | `getLogo` answers 404 until there is a logo: the `logos` option takes a `LogoStore`, which nothing in the package implements yet, and the upload comes with the Settings API.                                                                                                                                                                             | A later stage.                                                                                                                                                 |

Routing follows the contract's operations: `Panel.operations` lists
those served so far (`getLoginPage`, `getLogo`, `getShellHome` and the
catch-all `getShellPage`, last) with their method, path and
`x-shieldon-auth`, and a test holds the list to `openapi.json` (every
other operation is under `/api/`, for the later stages). As in Laravel,
trailing slashes are trimmed before matching: `/shieldon/rules/` is
`/shieldon/rules`. JSON or a page is decided as Laravel's
`expectsJson()` decides, the Accept types sorted by `q` first.

The contract's cases replay against this server: `test/panel/panel.test.ts`
replays those of the routes served so far (the login page, the shell's
pages, the logo), on the contract's seed, with the README's rules for
headers and placeholders, and checks each answer's status against the
operation's documented responses and the shell's bootstrap against the
`ShellBootstrap` schema. One rule is not followed yet: with no sign-in
API until the next stage, a case's signed-in actor is a session the test
writes in the store, not one signed in through `GET /api/auth/session`
and `POST /api/auth/login`; the next stage replays them that way. The screenshot harness runs against the
built files here (`node scripts/panel-screenshots.mjs --assets panel/public`)
and matches the baselines.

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

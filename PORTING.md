# Porting Shieldon 3.x Core to TypeScript

This package is a port of [Shieldon](https://github.com/terrylinooo/shieldon)
3.x Core (`src/Core` on the `3.x` branch, PHP). The PHP code is the source of
truth: detection semantics, defaults, thresholds, ordering, error conditions,
data formats and the stored schema stay the same. The design is idiomatic
TypeScript, not a line-by-line transliteration. The Laravel layer
(`src/Laravel`) is not ported.

This file is the porting contract. Every PHP file under `src/Core` and
`tests/Core` is listed in the [checklist](#checklist) with its target and
status, and every intentional difference from PHP is recorded under
[Deviations](#deviations-from-php).

## Gates

`scripts/check.sh` is the single gate, run locally and by CI
(`.github/workflows/ci.yml`, Node 22 / 24 / 26). It stops at the first
failure:

| Gate             | Tool                                                                                             | PHP counterpart                |
| ---------------- | ------------------------------------------------------------------------------------------------ | ------------------------------ |
| Format           | `prettier --check .`                                                                             | Pint (`composer lint`)         |
| Lint             | `eslint` with typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`, `--max-warnings 0` | Pint rules                     |
| Types            | `tsc --noEmit` (`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, ...)         | PHPStan / Larastan level 8     |
| Architecture     | `test/architecture.test.ts`                                                                      | `tests/ArchTest.php`           |
| Tests + coverage | `vitest run --coverage`, lines / statements / functions = 100 %                                  | Pest `--coverage --min=100`    |
| Build            | `tsc -p tsconfig.build.json`, then the package imports itself by name                            | (none; Composer ships sources) |

The architecture test fails on any import in `src/` that is not a relative
`.js` module or a `node:` builtin (so no runtime dependency and no web
framework can creep in), on any `dependencies` / `peerDependencies` /
`optionalDependencies` in `package.json`, on `Math.random` in `src/`, and on
TypeScript `enum` declarations. Architecture rules from `ArchTest.php` that
depend on types (enums only in `src/enums/`, actions depend only on core,
...) are added to this test in the stage that ports the files they guard.
Stage 1 added: contracts are interfaces (no run-time exports in
`src/contracts/`), the enums folder holds only enums (one const object plus
a same-named type, named after the file), enums live only there, events
are readonly value objects, and `src/` has no cycles of run-time imports
(type-only imports aside). "Run-time exports" include `export { x }`,
`export * from` and `export default`, not only declarations.

`test/porting.test.ts` reads the PHP tree from `test/fixtures/php-core.json`
(every file under `src/Core` and `tests/Core`, and the description of every
Pest `it()` / `test()`), so it runs in CI without a PHP checkout: one
checklist row per PHP file, and every Pest test of a PHP test file marked
`done` has a vitest test with the same name (or an entry, with its reason,
in the test's `RENAMED_TESTS`). With the PHP tree checked out next to this
repository (or at `SHIELDON_PHP_DIR`) the fixture is compared with it;
`SHIELDON_UPDATE_PHP_FIXTURE=1 npx vitest run test/porting.test.ts`
rewrites it.

`test/version.test.ts` lists every root export by name: a new public name
is added there on purpose, in the stage that adds it.

Branch coverage is deliberately not gated, as in PHP (whose gate is line
coverage): lines, statements and functions must be 100 %, and branch
coverage is reported but may be lower. Ternaries and `??` on one line are
therefore covered by tests, not by the gate.

`engines.node` is `>=22.13`: the first Node 22 release that loads
`node:sqlite` (the built-in SQL adapter) without `--experimental-sqlite`, and
the oldest Node 22 the dev tool chain (eslint 10, vitest 5) supports. The
build ships `dist/*.js` and `dist/*.d.ts` without source or declaration maps,
because `src/` is not in the package. `npm publish` runs `scripts/check.sh`
(`prepublishOnly`) and `npm pack` builds `dist/` (`prepack`).

Coverage-exclusion pragmas (`/* v8 ignore ... */`) are allowed only for
genuinely unreachable platform branches, each with a one-line justification
next to it.

## Conventions (PHP -> TypeScript)

### Naming and layout

| PHP                                                                                         | TypeScript                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Shieldon\Core\Foo\BarBaz` in `src/Core/Foo/BarBaz.php`                                     | `BarBaz` exported from `src/foo/bar-baz.ts` (kebab-case files, lower-case folders)                                                                                                                                                                                                                                                       |
| `tests/Core/Foo/BarBazTest.php`                                                             | `test/<subject's src folder>/bar-baz.test.ts`: the test tree mirrors `src/` (so `tests/Core/Rules/IpRuleTest.php` tests `Inspection/Rules/IpRule` and becomes `test/inspection/rules/ip-rule.test.ts`); a test without a single subject keeps its PHP folder. Each Pest `it('...')` keeps its description as the vitest `it('...')` name |
| `Psr18*`, `Pdo*` (`Storage/Pdo/`), `SimpleCache*` (`Storage/SimpleCache/`), `PlainPhp*Test` | `Fetch*`, `Sql*` (`src/storage/sql/`), `Cache*` (`src/storage/cache/`), `test/plain-node-*.test.ts`                                                                                                                                                                                                                                      |
| `tests/Core/Fakes/*.php`                                                                    | `test/fakes/*.ts`                                                                                                                                                                                                                                                                                                                        |
| methods, properties, named arguments                                                        | camelCase members; named arguments become an options object                                                                                                                                                                                                                                                                              |
| `final class`, `final readonly class`                                                       | `class` (not subclassed) with `readonly` fields; value objects are frozen where cheap                                                                                                                                                                                                                                                    |
| `final readonly class` events (`src/Core/Events`)                                           | `readonly` fields, frozen in the constructor: like the PHP `final` classes they are not meant to be extended (a subclass cannot add fields). That the dispatcher lets "a class's subclasses hear it" (deviation #12) is for listener lookup, as PHP listeners for an interface hear its implementations, not an invitation to subclass   |
| `enum Foo: string` in `src/Core/Enums`                                                      | `src/enums/foo.ts`: a const object `Foo = { Case: 'value' } as const` plus `type Foo = (typeof Foo)[keyof typeof Foo]`; methods become functions next to it (`fooLabel(value)`). No TypeScript `enum`.                                                                                                                                   |
| `int` enum backing values                                                                   | number-literal union, same values                                                                                                                                                                                                                                                                                                        |
| `public const X`                                                                            | `static readonly X` (or a module `const` when not tied to a class)                                                                                                                                                                                                                                                                       |
| `array<string, T>` maps                                                                     | `ReadonlyMap<string, T>` when keys are data, plain object types when keys are fixed                                                                                                                                                                                                                                                      |
| `list<T>`                                                                                   | `readonly T[]`                                                                                                                                                                                                                                                                                                                           |
| `?T` / nullable                                                                             | `T \| null` (PHP null stays `null`; `undefined` only for omitted optional options)                                                                                                                                                                                                                                                       |
| `int`                                                                                       | `number` (integers checked with `Number.isSafeInteger` where PHP's type would reject a float)                                                                                                                                                                                                                                            |
| `final class` with only static methods (`IpAddress`, `Totp`)                                | a class of `static` members (`IpAddress.pack()`); eslint allows static-only classes                                                                                                                                                                                                                                                      |
| binary strings (`inet_pton()` output, `random_bytes()`, file bytes)                         | `Uint8Array`; where PHP takes text or bytes, a `string` argument is read as its UTF-8 bytes                                                                                                                                                                                                                                              |
| `Foo::cases()`, `Foo::tryFrom()`                                                            | `enumCases(Foo)`, `enumTryFrom(Foo, value)` (`src/support/enum.ts`)                                                                                                                                                                                                                                                                      |
| traits (`HasStyles`)                                                                        | module functions                                                                                                                                                                                                                                                                                                                         |
| `__invoke` actions                                                                          | classes with a single `run(...)` method (async when they touch I/O)                                                                                                                                                                                                                                                                      |
| browser assets (`scripts/*.js`, `styles/*.css`)                                             | `src/captcha/scripts/*.ts` / `styles/*.ts` exporting the file content as a string constant, so `dist/` needs no asset copying                                                                                                                                                                                                            |

### Errors

PHP exceptions map to `Error` subclasses with the same names plus an `Error`
suffix, the same messages, and an `instanceof` hierarchy that mirrors PHP:

| PHP                                                            | TypeScript                                                              |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `InvalidArgumentException` (thrown bare)                       | `InvalidArgumentError extends ShieldonError` (`src/errors.ts`)          |
| `RuntimeException` (thrown bare)                               | `RuntimeError extends ShieldonError`                                    |
| `Foo extends InvalidArgumentException` (e.g. `InvalidSetting`) | `FooError extends InvalidArgumentError` (e.g. `InvalidSettingError`)    |
| `Foo extends RuntimeException` (e.g. `AlertFailed`)            | `FooError extends RuntimeError`                                         |
| `#[SensitiveParameter]`                                        | the value never reaches a message, `cause` or log line; tests assert it |
| `@throws` docblocks                                            | `@throws` TSDoc; async functions reject with the same error             |

### PSR interfaces -> local interfaces

| PHP                                                                  | TypeScript (`src/contracts/`)                                                                                                                                                                                        |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PSR-20 `ClockInterface` (`Contracts\Clock`)                          | `Clock { now(): Date }` (sync); `SystemClock`, `FrozenClock`                                                                                                                                                         |
| PSR-14 `EventDispatcherInterface`                                    | `EventDispatcherInterface { dispatch<T extends object>(event: T): Promise<T> }`, the PSR-14 name, so the `EventDispatcher` class implementing it keeps its PHP name; listeners may be async and are awaited in order |
| PSR-14 `StoppableEventInterface`                                     | `StoppableEvent { isPropagationStopped(): boolean }`                                                                                                                                                                 |
| PSR-16 `CacheInterface` (simple-cache)                               | `Cache { get, set(key, value, ttlSeconds), delete }`, all async; `MapCache` in-memory implementation for tests and single-process apps                                                                               |
| PSR-18 `ClientInterface` + PSR-17 factories                          | `HttpClient` = the `fetch` signature; defaults to global `fetch`. `Psr18FormPoster`, `Psr18WebhookPoster`, `Psr18EdgeHttp` become `FetchFormPoster`, `FetchWebhookPoster`, `FetchEdgeHttp`                           |
| PSR-7 `ServerRequestInterface` (`VisitorFactory::fromServerRequest`) | `VisitorFactory.fromNodeRequest(IncomingMessage)` and `fromWebRequest(Request)`                                                                                                                                      |
| PSR-3 logger (suggested)                                             | `AlertLog.describe()` returns the line; the caller logs it                                                                                                                                                           |
| `HostnameResolver`                                                   | `HostnameResolver`, async; `SystemResolver` over `node:dns/promises`                                                                                                                                                 |
| Core `Contracts\*` repositories / stores                             | same names, every method async (`Promise`)                                                                                                                                                                           |

### Types of the standard library

| PHP                                                                      | TypeScript                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DateTimeImmutable`                                                      | `Date`, whole-second UTC, treated as immutable: never mutated, copied on the way into value objects. `Timestamp.at/truncate/nullable` keep the PHP helpers. Stores keep Unix seconds, as in PHP.                                                                                                                                                                                                                                |
| `PDO` (MySQL, PostgreSQL, SQLite)                                        | `SqlConnection` interface (async `run` / `all` / `transaction` with bound `?` parameters) plus a built-in `NodeSqliteConnection` over `node:sqlite` (optional adapter: imported only by users who pick it). MySQL and PostgreSQL work through a small user-written adapter over their driver of choice; the docs show one for `mysql2` and `pg`. `Dialect`, the table prefix rules, the SQL text and the schema stay as in PHP. |
| `ext-gd` (image CAPTCHA, slider puzzle)                                  | pure TypeScript raster: an RGBA buffer, a built-in bitmap font, and a PNG encoder over `node:zlib` (deflate) with CRC-32                                                                                                                                                                                                                                                                                                        |
| `ext-openssl` (Google service account JWT)                               | `node:crypto` `createSign('RSA-SHA256')`                                                                                                                                                                                                                                                                                                                                                                                        |
| `hash_hmac`, `hash`                                                      | `node:crypto` `createHmac`, `createHash`                                                                                                                                                                                                                                                                                                                                                                                        |
| `random_bytes`, `random_int`                                             | `node:crypto` `randomBytes`, `randomInt` (CSPRNG only; `Math.random` fails the architecture test)                                                                                                                                                                                                                                                                                                                               |
| `hash_equals`                                                            | `node:crypto` `timingSafeEqual` on equal-length buffers (lengths compared first without early exit on content)                                                                                                                                                                                                                                                                                                                  |
| `json_encode` / `json_decode`                                            | `JSON.stringify` / `JSON.parse` with explicit shape checks; PHP `JSON_UNESCAPED_SLASHES` etc. reproduced where the bytes are stored or signed                                                                                                                                                                                                                                                                                   |
| `preg_*`                                                                 | `RegExp` with the `u` / `v` flag where PHP used `/u`; PHP-only syntax (possessive quantifiers, `\z`, `\A`) rewritten to equivalents                                                                                                                                                                                                                                                                                             |
| `filter_var(FILTER_VALIDATE_IP)`, `inet_pton` / `inet_ntop`              | hand-written ports in the internal `src/net/ip-text.ts`: `_php_filter_validate_ipv4/ipv6`, `inet_pton()` and glibc `inet_ntop()`. `node:net` `isIP` is deliberately not used: it accepts zone IDs (`isIP('fe80::1%eth0')` is 6), which PHP's `FILTER_VALIDATE_IP` refuses                                                                                                                                                       |
| `file_get_contents` on user files (trap file, logo, service-account key) | `node:fs/promises`, async                                                                                                                                                                                                                                                                                                                                                                                                       |

### Sync / async policy

Anything that does I/O returns a `Promise`: DNS, HTTP, storage, cache, file
reads, event dispatch. Pure logic stays synchronous (IP math, rule matching,
settings validation, CAPTCHA rendering, SigV4 signing over given bytes). So
the stages that need I/O (`RdnsRule`, `TrustedBotRule`, the filters backed by
`CounterStore`, `RuleListRule`) are async, and `InspectionPipeline` awaits
them in the PHP order; a sync stage is not wrapped in a Promise needlessly.
The I/O sits behind small interfaces (`Cache`, the stores, `HttpClient`,
`HostnameResolver`, `Clock`, `EventDispatcher`) so users can inject their own.

## Stage plan

Stages follow the dependency order of the PHP code. Each stage ports its PHP
files and every test case under its test paths, keeps coverage at 100 % and
ends with `scripts/check.sh` green.

| Stage | Scope                                                                                                                                                                                                                                         | PHP                                                                                                                        |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 0     | Gates: check.sh, CI, package metadata, architecture test, this file                                                                                                                                                                           | `composer.json`, `phpunit.xml`, `phpstan.neon`, `tests/ArchTest.php`, `.github/workflows`                                  |
| 1     | Foundations: enums, IP and hostname values, clocks, DNS resolvers, the event dispatcher, permissions, TOTP and recovery codes, logo checks, `errors.ts`, the contracts and events that import nothing later                                   | `Enums`, `Net`, `Dns`, `Clock`, `Dispatch`, `Access`, `Auth`, `Branding`, leaf `Contracts` and `Events`                    |
| 2     | Storage: request path, proxy / edge ranges, `Visitor` and `VisitorFactory` (the rules and logs need them), rules, logs, settings and their schema, in-memory stores, the SQL stores (`node:sqlite` + adapter), the cache-backed counter store | `Http`, `Inspection/Visitor`, `Rules`, `Logs`, `Settings`, `Storage` (except edge state), `Enums/Dialect`, store contracts |
| 3     | Detection: stages, verdicts, filters, rules, tripwire, probes, honeypot traps, components                                                                                                                                                     | `Inspection`, `Probes`, `Honeypot`, `Components`                                                                           |
| 4     | Pipeline and firewall: pipeline layout, order judge, trial, `Firewall`, the actions and their events                                                                                                                                          | `Pipeline`, `Firewall.php`, `Actions` (except challenge / edge), `Events`                                                  |
| 5     | CAPTCHA and block pages: HTML, image, slider, proof of work, reCAPTCHA v2/v3, Turnstile, the form poster, `ResolveChallenge`                                                                                                                  | `Captcha`, `Actions/ResolveChallenge`, `Events/CaptchaPassed`                                                              |
| 6     | Alerts: Slack / Discord / Telegram senders, throttle, composer, deferred alerts                                                                                                                                                               | `Alerts`, `Enums/AlertKind`, alert contracts                                                                               |
| 7     | Edge firewalls: Cloudflare, AWS WAF, Azure WAF, Google Cloud Armor address groups, SigV4, sync, edge state stores                                                                                                                             | `Edge`, edge contracts and stores, `Actions/SyncEdge`, `Actions/KeepOffEdge`, `Events/EdgeSynced`                          |
| 8     | Dashboard queries, middleware and release: `Queries`, Node `http` handler wrapper and connect / Express-compatible middleware in `src/middleware/` (no deps), plain-Node setup tests, release test                                            | `Queries`, `tests/Core/PlainPhp*Test.php`, `ReleaseTest.php`, `CoverageEdgesTest.php`                                      |

Enums are ported in stage 1, except those that import a later module:
`Dialect` (PDO) in 2, `AlertKind` (the ban events) in 6. Contracts and
events that import nothing from a later stage (`Clock`, `CounterStore`,
`FormPoster`, `HostnameResolver`, `SettingsRepository`; `CountersReset`,
`ExpiredPruned`, `SettingsUpdated`) are ported in stage 1; the others in
the first stage that needs them, as the checklist says: `LogRepository`,
`RuleRepository`, `SecretBox` in 2; `AppRoutes`, `ComponentRepository` in
3; the other events in 4 (`CaptchaPassed` in 5, `EdgeSynced` in 7); the
alert contracts in 6; the edge contracts in 7. Fakes go with the earliest
stage of the tests that use them; a test goes with its subject. The
`Http` folder and `Inspection/Visitor` moved from stage 1 to 2 when the
stage 1 scope became the leaf modules (`Net`, `Dns`, `Clock`, `Dispatch`,
`Access`, `Auth`, `Branding`): the stored rules and the logs are the first
code that needs a `Visitor`. These rules are code in `test/support/porting-plan.ts`,
and `test/porting.test.ts` checks every checklist row against them (stage,
`.ts` kebab-case target, and, when the PHP tree is checked out next to this
repository or `SHIELDON_PHP_DIR` points at it, one row per PHP file).
`CoverageEdgesTest.php` collects edge cases from many modules; its cases are
ported with their subjects and the file is closed out in stage 8.

New files with no PHP counterpart:

| Target                                                                                                                                                                    | Stage | Status |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------ |
| `src/version.ts` (stage 0 placeholder; `VERSION` moves to `Firewall` in stage 4; the internal `isPreRelease` helper is not exported from the package and is deleted then) | 0     | done   |
| `src/index.ts` (public entry point, `exports["."]`)                                                                                                                       | 0     | done   |
| `test/architecture.test.ts` (`tests/ArchTest.php` counterpart, grows per stage)                                                                                           | 0     | done   |
| `src/errors.ts` (`ShieldonError`, `InvalidArgumentError`, `RuntimeError`)                                                                                                 | 1     | done   |
| `src/contracts/cache.ts` (PSR-16 replacement; `CachedResolver` needs it)                                                                                                  | 1     | done   |
| `src/contracts/event-dispatcher.ts` (PSR-14 replacement: `EventDispatcherInterface`, `StoppableEvent`)                                                                    | 1     | done   |
| `src/support/php.ts`, `src/support/crypto.ts`, `src/support/enum.ts` (PHP string, type, hash and enum semantics; internal except `enumCases` / `enumTryFrom`)             | 1     | done   |
| `src/net/bytes.ts` (internal: `isV4Mapped`, `packIp`, `maskBytes`, shared by `IpAddress` and `IpRange` so the two do not import each other)                               | 1     | done   |
| `test/support/php-tree.ts`, `test/fixtures/php-core.json` (the PHP file list and Pest test names, for `test/porting.test.ts` in CI)                                       | 1     | done   |
| `src/net/ip-text.ts` (internal: `filter_var(FILTER_VALIDATE_IP)`, `inet_pton()`, glibc `inet_ntop()`)                                                                     | 1     | done   |
| `src/branding/image-size.ts` (internal: the PNG / JPEG / WebP part of `getimagesizefromstring()`)                                                                         | 1     | done   |
| `src/storage/map-cache.ts` (in-memory `Cache`)                                                                                                                            | 2     | todo   |
| `src/storage/sql/sql-connection.ts`, `src/storage/sql/node-sqlite-connection.ts` (PDO replacement)                                                                        | 2     | todo   |
| `src/captcha/raster/*.ts` (GD replacement: RGBA bitmap, font, PNG encoder)                                                                                                | 5     | todo   |
| `src/middleware/node-handler.ts`, `src/middleware/connect.ts`                                                                                                             | 8     | todo   |

## Deviations from PHP

Intentional differences, each with its reason. Anything not listed here
behaves as in PHP.

| #   | Area          | PHP                                                                                                                       | TypeScript                                                                                                                                                                                                                                                            | Why                                                                                                                                                                            |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | I/O           | synchronous                                                                                                               | every I/O-backed method returns a `Promise`                                                                                                                                                                                                                           | Node I/O is asynchronous; blocking calls would stall the event loop                                                                                                            |
| 2   | Events        | PSR-14 `dispatch(object): object`                                                                                         | `dispatch(event): Promise<event>`; listeners awaited in order                                                                                                                                                                                                         | listeners (alerts) do network I/O                                                                                                                                              |
| 3   | HTTP          | PSR-18 / PSR-17 / PSR-7                                                                                                   | `fetch`-shaped `HttpClient`, Node `IncomingMessage` / web `Request`                                                                                                                                                                                                   | no runtime dependencies; both are built into Node 22                                                                                                                           |
| 4   | SQL           | PDO with mysql / pgsql / sqlite drivers                                                                                   | `SqlConnection` adapter; only SQLite (`node:sqlite`) is built in                                                                                                                                                                                                      | Node ships no MySQL / PostgreSQL client and the package takes no dependencies                                                                                                  |
| 5   | Exceptions    | `*Exception` classes                                                                                                      | `*Error` classes, same messages and hierarchy                                                                                                                                                                                                                         | JavaScript naming                                                                                                                                                              |
| 6   | Enums         | PHP backed enums                                                                                                          | const object + string-literal union                                                                                                                                                                                                                                   | erasable TypeScript, no `enum` runtime semantics                                                                                                                               |
| 7   | Version       | `Firewall::VERSION`                                                                                                       | also exported as `VERSION` from the package root                                                                                                                                                                                                                      | lets the package be introspected before the firewall is built                                                                                                                  |
| 8   | Laravel layer | `src/Laravel`                                                                                                             | not ported                                                                                                                                                                                                                                                            | out of scope; framework glue is `src/middleware/`                                                                                                                              |
| 9   | DNS           | `SystemResolver` over `gethostbyaddr()` (NSS, reads `/etc/hosts`) and `dns_get_record()`; lookups injectable as callables | over `node:dns/promises` `reverse()` (first PTR name), `resolve4()` and `resolve6()` (a family that fails has no records); lookups injectable as `{ reverse, forward }` async functions                                                                               | c-ares lookups do not block the event loop nor the libuv thread pool; `/etc/hosts` is not consulted for PTR records                                                            |
| 10  | DNS           | `SystemResolver::quietly()` silences PHP warnings of a lookup                                                             | a lookup that throws or rejects counts as a failed lookup (no record)                                                                                                                                                                                                 | Node reports DNS failures as rejections; the `HostnameResolver` contract forbids passing them on                                                                               |
| 11  | DNS           | `CachedResolver(resolver, cache, ttl:, prefix:, negativeTtl:)`                                                            | `new CachedResolver(resolver, cache, { ttl, prefix, negativeTtl })`; `Cache.get()` resolves to `undefined` for a miss                                                                                                                                                 | options object for named arguments; no PSR-16 default value                                                                                                                    |
| 12  | Events        | listeners per class or interface name                                                                                     | listeners per class (`EventClass`), built with `listen(Class, ...listeners)` or a `Map`; a class's subclasses hear it                                                                                                                                                 | JavaScript has no runtime interfaces                                                                                                                                           |
| 13  | Clock         | `FrozenClock` holds a `DateTimeImmutable` with microseconds                                                               | holds a `Date` (milliseconds); `now()` returns a copy; `Timestamp.of(date)` stands for `getTimestamp()`                                                                                                                                                               | `Date` is mutable and has no whole-second accessor                                                                                                                             |
| 14  | Net           | `IpAddress::pack()` returns a binary string, `IpAddress::V4_MAPPED_PREFIX` is public                                      | `pack()` returns a `Uint8Array`; the prefix constant is module-private                                                                                                                                                                                                | JavaScript strings are not byte strings; a shared `Uint8Array` constant could be mutated                                                                                       |
| 15  | Branding      | `Logo::$bytes` is a public string; `getimagesizefromstring()` (ext-gd / standard)                                         | `logo.bytes` returns a copy of a private `Uint8Array`; the PNG, JPEG and WebP headers are read by `image-size.ts`, a port of the PHP header readers                                                                                                                   | immutability; no image extension in Node                                                                                                                                       |
| 16  | Branding      | `InvalidLogo extends InvalidArgumentException`                                                                            | `InvalidLogoError extends InvalidArgumentError`                                                                                                                                                                                                                       | the error naming rule (#5)                                                                                                                                                     |
| 17  | Contracts     | `SettingsRepository::all(): array`, `put(array)`, `get(key, default)`                                                     | `all(): Promise<ReadonlyMap>`, `put(ReadonlyMap)`, `get(key, defaultValue?)`                                                                                                                                                                                          | keys are data (naming rule for `array<string, T>`)                                                                                                                             |
| 18  | Contracts     | `FormPoster::post(url, array): ?array`                                                                                    | `post(url, Record<string, string>): Promise<Record<string, unknown> \| null>`                                                                                                                                                                                         | async I/O (#1); a JSON object decodes to a plain object                                                                                                                        |
| 19  | Totp          | `Totp::at(string $key, ...)`                                                                                              | `at(key: Uint8Array \| string, ...)`; a string key is its UTF-8 bytes                                                                                                                                                                                                 | binary strings become `Uint8Array`                                                                                                                                             |
| 20  | Settings      | values are `int`, `float`, `bool`, `string`, `null` or arrays, and `1` and `1.0` stay distinct                            | values are JavaScript `number`s: `1` and `1.0` are the same value, so a float setting with an integral value reads back as an integer                                                                                                                                 | JavaScript has one number type. Stage 2 (settings schema and stores) decides how stored floats are encoded so that PHP-written rows read back with the type their schema gives |
| 21  | Clock         | `Timestamp::at()` takes any 64-bit timestamp (`DateTimeImmutable('@n')`)                                                  | `Timestamp.at()` throws `RangeError` beyond +/- `Timestamp.MAX_SECONDS` (8.64e12 s, about 273,790 years)                                                                                                                                                              | a `Date` cannot hold more; an Invalid Date would otherwise pass silently                                                                                                       |
| 22  | Totp          | `Totp::at()` with negative `$digits` fails with `DivisionByZeroError` (modulo by `10 ** -n`)                              | `Totp.at()` throws `RangeError` for negative `digits`                                                                                                                                                                                                                 | JavaScript `%` on a fraction would return a meaningless code instead of failing                                                                                                |
| 23  | Support       | `rawurlencode()` encodes the bytes of any string                                                                          | `rawUrlEncode()` encodes the UTF-8 bytes; a lone UTF-16 surrogate (no UTF-8 form) becomes U+FFFD (`%EF%BF%BD`)                                                                                                                                                        | JavaScript strings are UTF-16; `encodeURIComponent` would throw `URIError`                                                                                                     |
| 24  | DNS           | one lookup per call (a PHP worker serves one request at a time)                                                           | `CachedResolver` shares one in-flight lookup between concurrent calls for the same key, forgotten once it settles                                                                                                                                                     | many requests from one address can wait at once in Node; without it a burst becomes a burst of PTR queries                                                                     |
| 25  | DNS           | `SystemResolver` waits as long as the system resolver (`resolv.conf` timeout and attempts)                                | the default lookups use a `node:dns` `Resolver` with `timeout` 2000 ms and `tries` 2 (options), or the `resolver` given; `ReverseLookup` / `ForwardLookup` are typed `Promise<string \| false>` / `Promise<readonly object[] \| false>` and still checked at run time | the lookups run on the visitor's request path; c-ares retries 4 times by default                                                                                               |
| 26  | Branding      | `Logo` finds the `<svg>` root with one PCRE pattern (bounded by `pcre.backtrack_limit`)                                   | the same pattern is decided by a linear scan that accepts exactly the same strings (checked against the pattern on generated input)                                                                                                                                   | the pattern backtracks exponentially in V8: a few hundred bytes of `<!---->` would block the event loop (ReDoS)                                                                |
| 27  | Events        | listener maps are arrays keyed by class name                                                                              | `listen(Class, ...listeners)` builds one entry; the contract is `EventDispatcherInterface` (the PSR-14 name) and the class `EventDispatcher` (the PHP name)                                                                                                           | a root export named `on` was too generic; one name per contract, the same inside `src/` and outside                                                                            |

## Checklist

Status: `todo` (not started), `wip`, `done` (ported, tests ported, covered).

| PHP file                                                   | Target                                                                           | Stage | Status |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------- | ----- | ------ |
| `src/Core/Access/Permissions.php`                          | `src/access/permissions.ts`                                                      | 1     | done   |
| `src/Core/Actions/AllowIp.php`                             | `src/actions/allow-ip.ts`                                                        | 4     | todo   |
| `src/Core/Actions/ArrangePipeline.php`                     | `src/actions/arrange-pipeline.ts`                                                | 4     | todo   |
| `src/Core/Actions/BanIp.php`                               | `src/actions/ban-ip.ts`                                                          | 4     | todo   |
| `src/Core/Actions/KeepOffEdge.php`                         | `src/actions/keep-off-edge.ts`                                                   | 7     | todo   |
| `src/Core/Actions/PruneExpired.php`                        | `src/actions/prune-expired.ts`                                                   | 4     | todo   |
| `src/Core/Actions/ResetCounters.php`                       | `src/actions/reset-counters.ts`                                                  | 4     | todo   |
| `src/Core/Actions/ResolveChallenge.php`                    | `src/actions/resolve-challenge.ts`                                               | 5     | todo   |
| `src/Core/Actions/RevokeAllow.php`                         | `src/actions/revoke-allow.ts`                                                    | 4     | todo   |
| `src/Core/Actions/SyncEdge.php`                            | `src/actions/sync-edge.ts`                                                       | 7     | todo   |
| `src/Core/Actions/UnbanIp.php`                             | `src/actions/unban-ip.ts`                                                        | 4     | todo   |
| `src/Core/Actions/UpdateSettings.php`                      | `src/actions/update-settings.ts`                                                 | 4     | todo   |
| `src/Core/Alerts/Alert.php`                                | `src/alerts/alert.ts`                                                            | 6     | todo   |
| `src/Core/Alerts/AlertChannels.php`                        | `src/alerts/alert-channels.ts`                                                   | 6     | todo   |
| `src/Core/Alerts/AlertComposer.php`                        | `src/alerts/alert-composer.ts`                                                   | 6     | todo   |
| `src/Core/Alerts/AlertFailed.php`                          | `src/alerts/alert-failed.ts`                                                     | 6     | todo   |
| `src/Core/Alerts/AlertLog.php`                             | `src/alerts/alert-log.ts`                                                        | 6     | todo   |
| `src/Core/Alerts/AlertThrottle.php`                        | `src/alerts/alert-throttle.ts`                                                   | 6     | todo   |
| `src/Core/Alerts/DeferredAlerts.php`                       | `src/alerts/deferred-alerts.ts`                                                  | 6     | todo   |
| `src/Core/Alerts/DiscordWebhookSender.php`                 | `src/alerts/discord-webhook-sender.ts`                                           | 6     | todo   |
| `src/Core/Alerts/InvalidAlertSetting.php`                  | `src/alerts/invalid-alert-setting.ts`                                            | 6     | todo   |
| `src/Core/Alerts/Psr18WebhookPoster.php`                   | `src/alerts/fetch-webhook-poster.ts`                                             | 6     | todo   |
| `src/Core/Alerts/Secret.php`                               | `src/alerts/secret.ts`                                                           | 6     | todo   |
| `src/Core/Alerts/SendBanAlerts.php`                        | `src/alerts/send-ban-alerts.ts`                                                  | 6     | todo   |
| `src/Core/Alerts/SlackWebhookSender.php`                   | `src/alerts/slack-webhook-sender.ts`                                             | 6     | todo   |
| `src/Core/Alerts/Suppressed.php`                           | `src/alerts/suppressed.ts`                                                       | 6     | todo   |
| `src/Core/Alerts/TelegramBotSender.php`                    | `src/alerts/telegram-bot-sender.ts`                                              | 6     | todo   |
| `src/Core/Alerts/ThrottleDecision.php`                     | `src/alerts/throttle-decision.ts`                                                | 6     | todo   |
| `src/Core/Alerts/Truncate.php`                             | `src/alerts/truncate.ts`                                                         | 6     | todo   |
| `src/Core/Alerts/WebhookUrl.php`                           | `src/alerts/webhook-url.ts`                                                      | 6     | todo   |
| `src/Core/Auth/Base32.php`                                 | `src/auth/base32.ts`                                                             | 1     | done   |
| `src/Core/Auth/RecoveryCodes.php`                          | `src/auth/recovery-codes.ts`                                                     | 1     | done   |
| `src/Core/Auth/Totp.php`                                   | `src/auth/totp.ts`                                                               | 1     | done   |
| `src/Core/Branding/InvalidLogo.php`                        | `src/branding/invalid-logo.ts`                                                   | 1     | done   |
| `src/Core/Branding/Logo.php`                               | `src/branding/logo.ts`                                                           | 1     | done   |
| `src/Core/Captcha/CaptchaInterface.php`                    | `src/captcha/captcha-interface.ts`                                               | 5     | todo   |
| `src/Core/Captcha/FormOptions.php`                         | `src/captcha/form-options.ts`                                                    | 5     | todo   |
| `src/Core/Captcha/HasStyles.php`                           | `src/captcha/has-styles.ts`                                                      | 5     | todo   |
| `src/Core/Captcha/Html.php`                                | `src/captcha/html.ts`                                                            | 5     | todo   |
| `src/Core/Captcha/ImageCaptcha.php`                        | `src/captcha/image-captcha.ts`                                                   | 5     | todo   |
| `src/Core/Captcha/ProofOfWorkCaptcha.php`                  | `src/captcha/proof-of-work-captcha.ts`                                           | 5     | todo   |
| `src/Core/Captcha/Psr18FormPoster.php`                     | `src/captcha/fetch-form-poster.ts`                                               | 5     | todo   |
| `src/Core/Captcha/ReCaptcha.php`                           | `src/captcha/re-captcha.ts`                                                      | 5     | todo   |
| `src/Core/Captcha/ReCaptchaV3.php`                         | `src/captcha/re-captcha-v3.ts`                                                   | 5     | todo   |
| `src/Core/Captcha/SiteVerification.php`                    | `src/captcha/site-verification.ts`                                               | 5     | todo   |
| `src/Core/Captcha/SliderCaptcha.php`                       | `src/captcha/slider-captcha.ts`                                                  | 5     | todo   |
| `src/Core/Captcha/Turnstile.php`                           | `src/captcha/turnstile.ts`                                                       | 5     | todo   |
| `src/Core/Captcha/scripts/challenge-form.js`               | `src/captcha/scripts/challenge-form.ts`                                          | 5     | todo   |
| `src/Core/Captcha/scripts/inline.js`                       | `src/captcha/scripts/inline.ts`                                                  | 5     | todo   |
| `src/Core/Captcha/scripts/proof-of-work.js`                | `src/captcha/scripts/proof-of-work.ts`                                           | 5     | todo   |
| `src/Core/Captcha/scripts/slider.js`                       | `src/captcha/scripts/slider.ts`                                                  | 5     | todo   |
| `src/Core/Captcha/styles/slider.css`                       | `src/captcha/styles/slider.ts`                                                   | 5     | todo   |
| `src/Core/Clock/FrozenClock.php`                           | `src/clock/frozen-clock.ts`                                                      | 1     | done   |
| `src/Core/Clock/SystemClock.php`                           | `src/clock/system-clock.ts`                                                      | 1     | done   |
| `src/Core/Clock/Timestamp.php`                             | `src/clock/timestamp.ts`                                                         | 1     | done   |
| `src/Core/Components/Component.php`                        | `src/components/component.ts`                                                    | 3     | todo   |
| `src/Core/Components/ComponentStage.php`                   | `src/components/component-stage.ts`                                              | 3     | todo   |
| `src/Core/Components/Condition.php`                        | `src/components/condition.ts`                                                    | 3     | todo   |
| `src/Core/Components/Glob.php`                             | `src/components/glob.ts`                                                         | 3     | todo   |
| `src/Core/Components/InvalidComponent.php`                 | `src/components/invalid-component.ts`                                            | 3     | todo   |
| `src/Core/Contracts/AlertSender.php`                       | `src/contracts/alert-sender.ts`                                                  | 6     | todo   |
| `src/Core/Contracts/AlertWriter.php`                       | `src/contracts/alert-writer.ts`                                                  | 6     | todo   |
| `src/Core/Contracts/AppRoutes.php`                         | `src/contracts/app-routes.ts`                                                    | 3     | todo   |
| `src/Core/Contracts/Clock.php`                             | `src/contracts/clock.ts`                                                         | 1     | done   |
| `src/Core/Contracts/ComponentRepository.php`               | `src/contracts/component-repository.ts`                                          | 3     | todo   |
| `src/Core/Contracts/CounterStore.php`                      | `src/contracts/counter-store.ts`                                                 | 1     | done   |
| `src/Core/Contracts/EdgeBlocklist.php`                     | `src/contracts/edge-blocklist.ts`                                                | 7     | todo   |
| `src/Core/Contracts/EdgeHttp.php`                          | `src/contracts/edge-http.ts`                                                     | 7     | todo   |
| `src/Core/Contracts/EdgeStateRepository.php`               | `src/contracts/edge-state-repository.ts`                                         | 7     | todo   |
| `src/Core/Contracts/FormPoster.php`                        | `src/contracts/form-poster.ts`                                                   | 1     | done   |
| `src/Core/Contracts/HostnameResolver.php`                  | `src/contracts/hostname-resolver.ts`                                             | 1     | done   |
| `src/Core/Contracts/LogRepository.php`                     | `src/contracts/log-repository.ts`                                                | 2     | todo   |
| `src/Core/Contracts/RuleRepository.php`                    | `src/contracts/rule-repository.ts`                                               | 2     | todo   |
| `src/Core/Contracts/SecretBox.php`                         | `src/contracts/secret-box.ts`                                                    | 2     | todo   |
| `src/Core/Contracts/SettingsRepository.php`                | `src/contracts/settings-repository.ts`                                           | 1     | done   |
| `src/Core/Contracts/WebhookPoster.php`                     | `src/contracts/webhook-poster.ts`                                                | 6     | todo   |
| `src/Core/Dispatch/EventDispatcher.php`                    | `src/dispatch/event-dispatcher.ts`                                               | 1     | done   |
| `src/Core/Dns/CachedResolver.php`                          | `src/dns/cached-resolver.ts`                                                     | 1     | done   |
| `src/Core/Dns/ForwardConfirmation.php`                     | `src/dns/forward-confirmation.ts`                                                | 1     | done   |
| `src/Core/Dns/SystemResolver.php`                          | `src/dns/system-resolver.ts`                                                     | 1     | done   |
| `src/Core/Edge/AccessToken.php`                            | `src/edge/access-token.ts`                                                       | 7     | todo   |
| `src/Core/Edge/AwsSigV4.php`                               | `src/edge/aws-sig-v4.ts`                                                         | 7     | todo   |
| `src/Core/Edge/AwsWafIpSets.php`                           | `src/edge/aws-waf-ip-sets.ts`                                                    | 7     | todo   |
| `src/Core/Edge/AzureClientCredentials.php`                 | `src/edge/azure-client-credentials.ts`                                           | 7     | todo   |
| `src/Core/Edge/AzureWafPolicy.php`                         | `src/edge/azure-waf-policy.ts`                                                   | 7     | todo   |
| `src/Core/Edge/CloudflareIpList.php`                       | `src/edge/cloudflare-ip-list.ts`                                                 | 7     | todo   |
| `src/Core/Edge/DesiredBlocklist.php`                       | `src/edge/desired-blocklist.ts`                                                  | 7     | todo   |
| `src/Core/Edge/DesiredSet.php`                             | `src/edge/desired-set.ts`                                                        | 7     | todo   |
| `src/Core/Edge/EdgeEntry.php`                              | `src/edge/edge-entry.ts`                                                         | 7     | todo   |
| `src/Core/Edge/EdgeJson.php`                               | `src/edge/edge-json.ts`                                                          | 7     | todo   |
| `src/Core/Edge/EdgeLog.php`                                | `src/edge/edge-log.ts`                                                           | 7     | todo   |
| `src/Core/Edge/EdgeProviders.php`                          | `src/edge/edge-providers.ts`                                                     | 7     | todo   |
| `src/Core/Edge/EdgeResponse.php`                           | `src/edge/edge-response.ts`                                                      | 7     | todo   |
| `src/Core/Edge/EdgeSafety.php`                             | `src/edge/edge-safety.ts`                                                        | 7     | todo   |
| `src/Core/Edge/EdgeSet.php`                                | `src/edge/edge-set.ts`                                                           | 7     | todo   |
| `src/Core/Edge/EdgeSync.php`                               | `src/edge/edge-sync.ts`                                                          | 7     | todo   |
| `src/Core/Edge/EdgeSyncFailed.php`                         | `src/edge/edge-sync-failed.ts`                                                   | 7     | todo   |
| `src/Core/Edge/EdgeSyncRecord.php`                         | `src/edge/edge-sync-record.ts`                                                   | 7     | todo   |
| `src/Core/Edge/EdgeSyncResult.php`                         | `src/edge/edge-sync-result.ts`                                                   | 7     | todo   |
| `src/Core/Edge/GoogleAddressGroups.php`                    | `src/edge/google-address-groups.ts`                                              | 7     | todo   |
| `src/Core/Edge/GoogleServiceAccount.php`                   | `src/edge/google-service-account.ts`                                             | 7     | todo   |
| `src/Core/Edge/InvalidEdgeSetting.php`                     | `src/edge/invalid-edge-setting.ts`                                               | 7     | todo   |
| `src/Core/Edge/Psr18EdgeHttp.php`                          | `src/edge/fetch-edge-http.ts`                                                    | 7     | todo   |
| `src/Core/Enums/AccessAction.php`                          | `src/enums/access-action.ts`                                                     | 1     | done   |
| `src/Core/Enums/AccessResource.php`                        | `src/enums/access-resource.ts`                                                   | 1     | done   |
| `src/Core/Enums/Action.php`                                | `src/enums/action.ts`                                                            | 1     | done   |
| `src/Core/Enums/AlertKind.php`                             | `src/enums/alert-kind.ts`                                                        | 6     | todo   |
| `src/Core/Enums/AwsWafScope.php`                           | `src/enums/aws-waf-scope.ts`                                                     | 1     | done   |
| `src/Core/Enums/AzureMatchVariable.php`                    | `src/enums/azure-match-variable.ts`                                              | 1     | done   |
| `src/Core/Enums/AzureWafPolicyType.php`                    | `src/enums/azure-waf-policy-type.ts`                                             | 1     | done   |
| `src/Core/Enums/ChallengeOutcome.php`                      | `src/enums/challenge-outcome.ts`                                                 | 1     | done   |
| `src/Core/Enums/ComponentAction.php`                       | `src/enums/component-action.ts`                                                  | 1     | done   |
| `src/Core/Enums/ComponentMatch.php`                        | `src/enums/component-match.ts`                                                   | 1     | done   |
| `src/Core/Enums/ConditionField.php`                        | `src/enums/condition-field.ts`                                                   | 1     | done   |
| `src/Core/Enums/ConditionOperator.php`                     | `src/enums/condition-operator.ts`                                                | 1     | done   |
| `src/Core/Enums/Dialect.php`                               | `src/enums/dialect.ts`                                                           | 2     | todo   |
| `src/Core/Enums/EdgeExclusion.php`                         | `src/enums/edge-exclusion.ts`                                                    | 1     | done   |
| `src/Core/Enums/FindingSeverity.php`                       | `src/enums/finding-severity.ts`                                                  | 1     | done   |
| `src/Core/Enums/IpFamily.php`                              | `src/enums/ip-family.ts`                                                         | 1     | done   |
| `src/Core/Enums/LogoFormat.php`                            | `src/enums/logo-format.ts`                                                       | 1     | done   |
| `src/Core/Enums/LogoProblem.php`                           | `src/enums/logo-problem.ts`                                                      | 1     | done   |
| `src/Core/Enums/OrderProblem.php`                          | `src/enums/order-problem.ts`                                                     | 1     | done   |
| `src/Core/Enums/Reason.php`                                | `src/enums/reason.ts`                                                            | 1     | done   |
| `src/Core/Enums/Role.php`                                  | `src/enums/role.ts`                                                              | 1     | done   |
| `src/Core/Enums/RuleType.php`                              | `src/enums/rule-type.ts`                                                         | 1     | done   |
| `src/Core/Enums/SettingType.php`                           | `src/enums/setting-type.ts`                                                      | 1     | done   |
| `src/Core/Enums/StageCost.php`                             | `src/enums/stage-cost.ts`                                                        | 1     | done   |
| `src/Core/Enums/StageKind.php`                             | `src/enums/stage-kind.ts`                                                        | 1     | done   |
| `src/Core/Enums/StageSource.php`                           | `src/enums/stage-source.ts`                                                      | 1     | done   |
| `src/Core/Enums/TrialOutcome.php`                          | `src/enums/trial-outcome.ts`                                                     | 1     | done   |
| `src/Core/Enums/TrustedEdge.php`                           | `src/enums/trusted-edge.ts`                                                      | 1     | done   |
| `src/Core/Events/AllowRevoked.php`                         | `src/events/allow-revoked.ts`                                                    | 4     | todo   |
| `src/Core/Events/BanEscalated.php`                         | `src/events/ban-escalated.ts`                                                    | 4     | todo   |
| `src/Core/Events/CaptchaPassed.php`                        | `src/events/captcha-passed.ts`                                                   | 5     | todo   |
| `src/Core/Events/CountersReset.php`                        | `src/events/counters-reset.ts`                                                   | 1     | done   |
| `src/Core/Events/EdgeSynced.php`                           | `src/events/edge-synced.ts`                                                      | 7     | todo   |
| `src/Core/Events/ExpiredPruned.php`                        | `src/events/expired-pruned.ts`                                                   | 1     | done   |
| `src/Core/Events/IpAllowed.php`                            | `src/events/ip-allowed.ts`                                                       | 4     | todo   |
| `src/Core/Events/IpBanned.php`                             | `src/events/ip-banned.ts`                                                        | 4     | todo   |
| `src/Core/Events/IpUnbanned.php`                           | `src/events/ip-unbanned.ts`                                                      | 4     | todo   |
| `src/Core/Events/SettingsUpdated.php`                      | `src/events/settings-updated.ts`                                                 | 1     | done   |
| `src/Core/Events/VisitorBlocked.php`                       | `src/events/visitor-blocked.ts`                                                  | 4     | todo   |
| `src/Core/Firewall.php`                                    | `src/firewall.ts`                                                                | 4     | todo   |
| `src/Core/Honeypot/InvalidTrapFile.php`                    | `src/honeypot/invalid-trap-file.ts`                                              | 3     | todo   |
| `src/Core/Honeypot/Trap.php`                               | `src/honeypot/trap.ts`                                                           | 3     | todo   |
| `src/Core/Honeypot/TrapFile.php`                           | `src/honeypot/trap-file.ts`                                                      | 3     | todo   |
| `src/Core/Honeypot/TrapGenerator.php`                      | `src/honeypot/trap-generator.ts`                                                 | 3     | todo   |
| `src/Core/Honeypot/TrapSet.php`                            | `src/honeypot/trap-set.ts`                                                       | 3     | todo   |
| `src/Core/Http/EdgeRanges.php`                             | `src/http/edge-ranges.ts`                                                        | 2     | todo   |
| `src/Core/Http/EdgeRanges/aws.php`                         | `src/http/edge-ranges/aws.ts`                                                    | 2     | todo   |
| `src/Core/Http/EdgeRanges/azure.php`                       | `src/http/edge-ranges/azure.ts`                                                  | 2     | todo   |
| `src/Core/Http/EdgeRanges/cloudflare.php`                  | `src/http/edge-ranges/cloudflare.ts`                                             | 2     | todo   |
| `src/Core/Http/EdgeRanges/google.php`                      | `src/http/edge-ranges/google.ts`                                                 | 2     | todo   |
| `src/Core/Http/ProxyRanges.php`                            | `src/http/proxy-ranges.ts`                                                       | 2     | todo   |
| `src/Core/Http/RequestPath.php`                            | `src/http/request-path.ts`                                                       | 2     | todo   |
| `src/Core/Http/VisitorFactory.php`                         | `src/http/visitor-factory.ts`                                                    | 2     | todo   |
| `src/Core/Inspection/BanRequest.php`                       | `src/inspection/ban-request.ts`                                                  | 3     | todo   |
| `src/Core/Inspection/DescribedStage.php`                   | `src/inspection/described-stage.ts`                                              | 3     | todo   |
| `src/Core/Inspection/Filters/CookieFilter.php`             | `src/inspection/filters/cookie-filter.ts`                                        | 3     | todo   |
| `src/Core/Inspection/Filters/FrequencyFilter.php`          | `src/inspection/filters/frequency-filter.ts`                                     | 3     | todo   |
| `src/Core/Inspection/Filters/MultiSessionFilter.php`       | `src/inspection/filters/multi-session-filter.ts`                                 | 3     | todo   |
| `src/Core/Inspection/Filters/RefererFilter.php`            | `src/inspection/filters/referer-filter.ts`                                       | 3     | todo   |
| `src/Core/Inspection/Filters/SessionLimitFilter.php`       | `src/inspection/filters/session-limit-filter.ts`                                 | 3     | todo   |
| `src/Core/Inspection/Filters/Window.php`                   | `src/inspection/filters/window.ts`                                               | 3     | todo   |
| `src/Core/Inspection/InspectionPipeline.php`               | `src/inspection/inspection-pipeline.ts`                                          | 3     | todo   |
| `src/Core/Inspection/Resettable.php`                       | `src/inspection/resettable.ts`                                                   | 3     | todo   |
| `src/Core/Inspection/Rules/Fragments.php`                  | `src/inspection/rules/fragments.ts`                                              | 3     | todo   |
| `src/Core/Inspection/Rules/HeaderRule.php`                 | `src/inspection/rules/header-rule.ts`                                            | 3     | todo   |
| `src/Core/Inspection/Rules/HoneypotRule.php`               | `src/inspection/rules/honeypot-rule.ts`                                          | 3     | todo   |
| `src/Core/Inspection/Rules/IpRule.php`                     | `src/inspection/rules/ip-rule.ts`                                                | 3     | todo   |
| `src/Core/Inspection/Rules/ProbeRule.php`                  | `src/inspection/rules/probe-rule.ts`                                             | 3     | todo   |
| `src/Core/Inspection/Rules/RdnsRule.php`                   | `src/inspection/rules/rdns-rule.ts`                                              | 3     | todo   |
| `src/Core/Inspection/Rules/RuleListRule.php`               | `src/inspection/rules/rule-list-rule.ts`                                         | 3     | todo   |
| `src/Core/Inspection/Rules/TrustedBot.php`                 | `src/inspection/rules/trusted-bot.ts`                                            | 3     | todo   |
| `src/Core/Inspection/Rules/TrustedBotRule.php`             | `src/inspection/rules/trusted-bot-rule.ts`                                       | 3     | todo   |
| `src/Core/Inspection/Rules/UserAgentRule.php`              | `src/inspection/rules/user-agent-rule.ts`                                        | 3     | todo   |
| `src/Core/Inspection/Stage.php`                            | `src/inspection/stage.ts`                                                        | 3     | todo   |
| `src/Core/Inspection/StageDescription.php`                 | `src/inspection/stage-description.ts`                                            | 3     | todo   |
| `src/Core/Inspection/Tripwire.php`                         | `src/inspection/tripwire.ts`                                                     | 3     | todo   |
| `src/Core/Inspection/Verdict.php`                          | `src/inspection/verdict.ts`                                                      | 3     | todo   |
| `src/Core/Inspection/Visitor.php`                          | `src/inspection/visitor.ts`                                                      | 2     | todo   |
| `src/Core/Logs/LogEntry.php`                               | `src/logs/log-entry.ts`                                                          | 2     | todo   |
| `src/Core/Logs/LogQuery.php`                               | `src/logs/log-query.ts`                                                          | 2     | todo   |
| `src/Core/Net/Hostname.php`                                | `src/net/hostname.ts`                                                            | 1     | done   |
| `src/Core/Net/IpAddress.php`                               | `src/net/ip-address.ts`                                                          | 1     | done   |
| `src/Core/Net/IpRange.php`                                 | `src/net/ip-range.ts`                                                            | 1     | done   |
| `src/Core/Net/IpSet.php`                                   | `src/net/ip-set.ts`                                                              | 1     | done   |
| `src/Core/Pipeline/BuiltinStages.php`                      | `src/pipeline/builtin-stages.ts`                                                 | 4     | todo   |
| `src/Core/Pipeline/OrderFinding.php`                       | `src/pipeline/order-finding.ts`                                                  | 4     | todo   |
| `src/Core/Pipeline/OrderJudge.php`                         | `src/pipeline/order-judge.ts`                                                    | 4     | todo   |
| `src/Core/Pipeline/PipelineEntry.php`                      | `src/pipeline/pipeline-entry.ts`                                                 | 4     | todo   |
| `src/Core/Pipeline/PipelineLayout.php`                     | `src/pipeline/pipeline-layout.ts`                                                | 4     | todo   |
| `src/Core/Pipeline/PipelineRefused.php`                    | `src/pipeline/pipeline-refused.ts`                                               | 4     | todo   |
| `src/Core/Pipeline/PipelineTrial.php`                      | `src/pipeline/pipeline-trial.ts`                                                 | 4     | todo   |
| `src/Core/Pipeline/TrialStep.php`                          | `src/pipeline/trial-step.ts`                                                     | 4     | todo   |
| `src/Core/Probes/DefaultCatalogue.php`                     | `src/probes/default-catalogue.ts`                                                | 3     | todo   |
| `src/Core/Probes/InvalidProbePattern.php`                  | `src/probes/invalid-probe-pattern.ts`                                            | 3     | todo   |
| `src/Core/Probes/ProbeCatalogue.php`                       | `src/probes/probe-catalogue.ts`                                                  | 3     | todo   |
| `src/Core/Probes/ProbeMatch.php`                           | `src/probes/probe-match.ts`                                                      | 3     | todo   |
| `src/Core/Probes/ProbePattern.php`                         | `src/probes/probe-pattern.ts`                                                    | 3     | todo   |
| `src/Core/Probes/StaticAppRoutes.php`                      | `src/probes/static-app-routes.ts`                                                | 3     | todo   |
| `src/Core/Queries/DailyCount.php`                          | `src/queries/daily-count.ts`                                                     | 8     | todo   |
| `src/Core/Queries/Dashboard.php`                           | `src/queries/dashboard.ts`                                                       | 8     | todo   |
| `src/Core/Queries/DashboardStats.php`                      | `src/queries/dashboard-stats.ts`                                                 | 8     | todo   |
| `src/Core/Rules/Escalation.php`                            | `src/rules/escalation.ts`                                                        | 2     | todo   |
| `src/Core/Rules/RequestedBans.php`                         | `src/rules/requested-bans.ts`                                                    | 2     | todo   |
| `src/Core/Rules/Rule.php`                                  | `src/rules/rule.ts`                                                              | 2     | todo   |
| `src/Core/Rules/TemporaryBans.php`                         | `src/rules/temporary-bans.ts`                                                    | 2     | todo   |
| `src/Core/Settings/InvalidSetting.php`                     | `src/settings/invalid-setting.ts`                                                | 2     | todo   |
| `src/Core/Settings/Setting.php`                            | `src/settings/setting.ts`                                                        | 2     | todo   |
| `src/Core/Settings/Settings.php`                           | `src/settings/settings.ts`                                                       | 2     | todo   |
| `src/Core/Settings/SettingsSchema.php`                     | `src/settings/settings-schema.ts`                                                | 2     | todo   |
| `src/Core/Settings/UnreadableSecret.php`                   | `src/settings/unreadable-secret.ts`                                              | 2     | todo   |
| `src/Core/Storage/EdgeStateValues.php`                     | `src/storage/edge-state-values.ts`                                               | 7     | todo   |
| `src/Core/Storage/InMemoryCounterStore.php`                | `src/storage/in-memory-counter-store.ts`                                         | 2     | todo   |
| `src/Core/Storage/InMemoryEdgeStateRepository.php`         | `src/storage/in-memory-edge-state-repository.ts`                                 | 7     | todo   |
| `src/Core/Storage/InMemoryLogRepository.php`               | `src/storage/in-memory-log-repository.ts`                                        | 2     | todo   |
| `src/Core/Storage/InMemoryRuleRepository.php`              | `src/storage/in-memory-rule-repository.ts`                                       | 2     | todo   |
| `src/Core/Storage/InMemorySettingsRepository.php`          | `src/storage/in-memory-settings-repository.ts`                                   | 2     | todo   |
| `src/Core/Storage/Paging.php`                              | `src/storage/paging.ts`                                                          | 2     | todo   |
| `src/Core/Storage/Pdo/Database.php`                        | `src/storage/sql/database.ts`                                                    | 2     | todo   |
| `src/Core/Storage/Pdo/PdoCounterStore.php`                 | `src/storage/sql/sql-counter-store.ts`                                           | 2     | todo   |
| `src/Core/Storage/Pdo/PdoEdgeStateRepository.php`          | `src/storage/sql/sql-edge-state-repository.ts`                                   | 7     | todo   |
| `src/Core/Storage/Pdo/PdoLogRepository.php`                | `src/storage/sql/sql-log-repository.ts`                                          | 2     | todo   |
| `src/Core/Storage/Pdo/PdoRuleRepository.php`               | `src/storage/sql/sql-rule-repository.ts`                                         | 2     | todo   |
| `src/Core/Storage/Pdo/PdoSchema.php`                       | `src/storage/sql/sql-schema.ts`                                                  | 2     | todo   |
| `src/Core/Storage/Pdo/PdoSettingsRepository.php`           | `src/storage/sql/sql-settings-repository.ts`                                     | 2     | todo   |
| `src/Core/Storage/Pdo/RuleSql.php`                         | `src/storage/sql/rule-sql.ts`                                                    | 2     | todo   |
| `src/Core/Storage/Pool.php`                                | `src/storage/pool.ts`                                                            | 2     | todo   |
| `src/Core/Storage/SettingValues.php`                       | `src/storage/setting-values.ts`                                                  | 2     | todo   |
| `src/Core/Storage/SimpleCache/SimpleCacheCounterStore.php` | `src/storage/cache/cache-counter-store.ts`                                       | 2     | todo   |
| `tests/Core/Access/PermissionsTest.php`                    | `test/access/permissions.test.ts`                                                | 1     | done   |
| `tests/Core/Actions/AllowIpTest.php`                       | `test/actions/allow-ip.test.ts`                                                  | 4     | todo   |
| `tests/Core/Actions/ArrangePipelineTest.php`               | `test/actions/arrange-pipeline.test.ts`                                          | 4     | todo   |
| `tests/Core/Actions/BanIpTest.php`                         | `test/actions/ban-ip.test.ts`                                                    | 4     | todo   |
| `tests/Core/Actions/KeepOffEdgeTest.php`                   | `test/actions/keep-off-edge.test.ts`                                             | 7     | todo   |
| `tests/Core/Actions/PruneExpiredTest.php`                  | `test/actions/prune-expired.test.ts`                                             | 4     | todo   |
| `tests/Core/Actions/ResetCountersTest.php`                 | `test/actions/reset-counters.test.ts`                                            | 4     | todo   |
| `tests/Core/Actions/ResolveChallengeTest.php`              | `test/actions/resolve-challenge.test.ts`                                         | 5     | todo   |
| `tests/Core/Actions/SyncEdgeTest.php`                      | `test/actions/sync-edge.test.ts`                                                 | 7     | todo   |
| `tests/Core/Actions/UpdateSettingsTest.php`                | `test/actions/update-settings.test.ts`                                           | 4     | todo   |
| `tests/Core/Alerts/AlertComposerTest.php`                  | `test/alerts/alert-composer.test.ts`                                             | 6     | todo   |
| `tests/Core/Alerts/AlertTest.php`                          | `test/alerts/alert.test.ts`                                                      | 6     | todo   |
| `tests/Core/Alerts/AlertThrottleTest.php`                  | `test/alerts/alert-throttle.test.ts`                                             | 6     | todo   |
| `tests/Core/Alerts/DeferredAlertsTest.php`                 | `test/alerts/deferred-alerts.test.ts`                                            | 6     | todo   |
| `tests/Core/Alerts/SendBanAlertsTest.php`                  | `test/alerts/send-ban-alerts.test.ts`                                            | 6     | todo   |
| `tests/Core/Alerts/SendersTest.php`                        | `test/alerts/senders.test.ts`                                                    | 6     | todo   |
| `tests/Core/Alerts/TruncateTest.php`                       | `test/alerts/truncate.test.ts`                                                   | 6     | todo   |
| `tests/Core/Auth/TotpTest.php`                             | `test/auth/totp.test.ts`                                                         | 1     | done   |
| `tests/Core/Branding/LogoTest.php`                         | `test/branding/logo.test.ts`                                                     | 1     | done   |
| `tests/Core/Captcha/HtmlTest.php`                          | `test/captcha/html.test.ts`                                                      | 5     | todo   |
| `tests/Core/Captcha/ImageCaptchaTest.php`                  | `test/captcha/image-captcha.test.ts`                                             | 5     | todo   |
| `tests/Core/Captcha/ProofOfWorkCaptchaTest.php`            | `test/captcha/proof-of-work-captcha.test.ts`                                     | 5     | todo   |
| `tests/Core/Captcha/Psr18FormPosterTest.php`               | `test/captcha/fetch-form-poster.test.ts`                                         | 5     | todo   |
| `tests/Core/Captcha/ReCaptchaTest.php`                     | `test/captcha/re-captcha.test.ts`                                                | 5     | todo   |
| `tests/Core/Captcha/SliderCaptchaTest.php`                 | `test/captcha/slider-captcha.test.ts`                                            | 5     | todo   |
| `tests/Core/Clock/FrozenClockTest.php`                     | `test/clock/frozen-clock.test.ts`                                                | 1     | done   |
| `tests/Core/Components/ComponentTest.php`                  | `test/components/component.test.ts`                                              | 3     | todo   |
| `tests/Core/CoverageEdgesTest.php`                         | `test/coverage-edges.test.ts` (cases ported with their subjects; leftovers here) | 8     | todo   |
| `tests/Core/Dispatch/EventDispatcherTest.php`              | `test/dispatch/event-dispatcher.test.ts`                                         | 1     | done   |
| `tests/Core/Dns/CachedResolverTest.php`                    | `test/dns/cached-resolver.test.ts`                                               | 1     | done   |
| `tests/Core/Dns/SystemResolverTest.php`                    | `test/dns/system-resolver.test.ts`                                               | 1     | done   |
| `tests/Core/Edge/AwsSigV4Test.php`                         | `test/edge/aws-sig-v4.test.ts`                                                   | 7     | todo   |
| `tests/Core/Edge/AwsWafIpSetsTest.php`                     | `test/edge/aws-waf-ip-sets.test.ts`                                              | 7     | todo   |
| `tests/Core/Edge/AzureWafPolicyTest.php`                   | `test/edge/azure-waf-policy.test.ts`                                             | 7     | todo   |
| `tests/Core/Edge/CloudflareIpListTest.php`                 | `test/edge/cloudflare-ip-list.test.ts`                                           | 7     | todo   |
| `tests/Core/Edge/DesiredBlocklistTest.php`                 | `test/edge/desired-blocklist.test.ts`                                            | 7     | todo   |
| `tests/Core/Edge/EdgeProvidersTest.php`                    | `test/edge/edge-providers.test.ts`                                               | 7     | todo   |
| `tests/Core/Edge/EdgeSyncTest.php`                         | `test/edge/edge-sync.test.ts`                                                    | 7     | todo   |
| `tests/Core/Edge/EdgeValuesTest.php`                       | `test/edge/edge-values.test.ts`                                                  | 7     | todo   |
| `tests/Core/Edge/GoogleAddressGroupsTest.php`              | `test/edge/google-address-groups.test.ts`                                        | 7     | todo   |
| `tests/Core/Edge/Psr18EdgeHttpTest.php`                    | `test/edge/fetch-edge-http.test.ts`                                              | 7     | todo   |
| `tests/Core/Fakes/ArrayCache.php`                          | `test/fakes/array-cache.ts`                                                      | 1     | done   |
| `tests/Core/Fakes/FakeAwsWaf.php`                          | `test/fakes/fake-aws-waf.ts`                                                     | 7     | todo   |
| `tests/Core/Fakes/FakeAzure.php`                           | `test/fakes/fake-azure.ts`                                                       | 7     | todo   |
| `tests/Core/Fakes/FakeCaptcha.php`                         | `test/fakes/fake-captcha.ts`                                                     | 5     | todo   |
| `tests/Core/Fakes/FakeCloudflare.php`                      | `test/fakes/fake-cloudflare.ts`                                                  | 7     | todo   |
| `tests/Core/Fakes/FakeEdge.php`                            | `test/fakes/fake-edge.ts`                                                        | 7     | todo   |
| `tests/Core/Fakes/FakeFormPoster.php`                      | `test/fakes/fake-form-poster.ts`                                                 | 5     | todo   |
| `tests/Core/Fakes/FakeGoogleCloud.php`                     | `test/fakes/fake-google-cloud.ts`                                                | 7     | todo   |
| `tests/Core/Fakes/FakeHttpClient.php`                      | `test/fakes/fake-http-client.ts`                                                 | 6     | todo   |
| `tests/Core/Fakes/FakeResolver.php`                        | `test/fakes/fake-resolver.ts`                                                    | 1     | done   |
| `tests/Core/Fakes/LogoFiles.php`                           | `test/fakes/logo-files.ts`                                                       | 1     | done   |
| `tests/Core/Fakes/Pipelines.php`                           | `test/fakes/pipelines.ts`                                                        | 4     | todo   |
| `tests/Core/Fakes/ReadCountingRules.php`                   | `test/fakes/read-counting-rules.ts`                                              | 7     | todo   |
| `tests/Core/Fakes/RecordingDispatcher.php`                 | `test/fakes/recording-dispatcher.ts`                                             | 2     | todo   |
| `tests/Core/Fakes/RecordingSender.php`                     | `test/fakes/recording-sender.ts`                                                 | 6     | todo   |
| `tests/Core/Fakes/ReversingSecretBox.php`                  | `test/fakes/reversing-secret-box.ts`                                             | 2     | todo   |
| `tests/Core/Fakes/ScriptedEdgeHttp.php`                    | `test/fakes/scripted-edge-http.ts`                                               | 7     | todo   |
| `tests/Core/Fakes/TestDatabases.php`                       | `test/fakes/test-databases.ts`                                                   | 2     | todo   |
| `tests/Core/Filters/CookieFilterTest.php`                  | `test/inspection/filters/cookie-filter.test.ts`                                  | 3     | todo   |
| `tests/Core/Filters/FrequencyFilterTest.php`               | `test/inspection/filters/frequency-filter.test.ts`                               | 3     | todo   |
| `tests/Core/Filters/MultiSessionFilterTest.php`            | `test/inspection/filters/multi-session-filter.test.ts`                           | 3     | todo   |
| `tests/Core/Filters/RefererFilterTest.php`                 | `test/inspection/filters/referer-filter.test.ts`                                 | 3     | todo   |
| `tests/Core/Filters/SessionLimitFilterTest.php`            | `test/inspection/filters/session-limit-filter.test.ts`                           | 3     | todo   |
| `tests/Core/FirewallTest.php`                              | `test/firewall.test.ts`                                                          | 4     | todo   |
| `tests/Core/Honeypot/TrapFileTest.php`                     | `test/honeypot/trap-file.test.ts`                                                | 3     | todo   |
| `tests/Core/Honeypot/TrapGeneratorTest.php`                | `test/honeypot/trap-generator.test.ts`                                           | 3     | todo   |
| `tests/Core/Honeypot/TrapSetTest.php`                      | `test/honeypot/trap-set.test.ts`                                                 | 3     | todo   |
| `tests/Core/Http/EdgeRangesTest.php`                       | `test/http/edge-ranges.test.ts`                                                  | 2     | todo   |
| `tests/Core/Http/RequestPathTest.php`                      | `test/http/request-path.test.ts`                                                 | 2     | todo   |
| `tests/Core/Http/VisitorFactoryTest.php`                   | `test/http/visitor-factory.test.ts`                                              | 2     | todo   |
| `tests/Core/Logs/LogEntryTest.php`                         | `test/logs/log-entry.test.ts`                                                    | 2     | todo   |
| `tests/Core/Net/HostnameTest.php`                          | `test/net/hostname.test.ts`                                                      | 1     | done   |
| `tests/Core/Net/IpAddressTest.php`                         | `test/net/ip-address.test.ts`                                                    | 1     | done   |
| `tests/Core/Net/IpRangeTest.php`                           | `test/net/ip-range.test.ts`                                                      | 1     | done   |
| `tests/Core/Net/IpSetTest.php`                             | `test/net/ip-set.test.ts`                                                        | 1     | done   |
| `tests/Core/Pipeline/OrderJudgeTest.php`                   | `test/pipeline/order-judge.test.ts`                                              | 4     | todo   |
| `tests/Core/Pipeline/PipelineLayoutTest.php`               | `test/pipeline/pipeline-layout.test.ts`                                          | 4     | todo   |
| `tests/Core/Pipeline/PipelineTrialTest.php`                | `test/pipeline/pipeline-trial.test.ts`                                           | 4     | todo   |
| `tests/Core/Pipeline/StageDescriptionTest.php`             | `test/inspection/stage-description.test.ts`                                      | 3     | todo   |
| `tests/Core/PlainPhpAlertsTest.php`                        | `test/plain-node-alerts.test.ts`                                                 | 8     | todo   |
| `tests/Core/PlainPhpEdgeTest.php`                          | `test/plain-node-edge.test.ts`                                                   | 8     | todo   |
| `tests/Core/PlainPhpSetupTest.php`                         | `test/plain-node-setup.test.ts`                                                  | 8     | todo   |
| `tests/Core/Probes/ProbeCatalogueTest.php`                 | `test/probes/probe-catalogue.test.ts`                                            | 3     | todo   |
| `tests/Core/Probes/ProbePatternTest.php`                   | `test/probes/probe-pattern.test.ts`                                              | 3     | todo   |
| `tests/Core/Probes/StaticAppRoutesTest.php`                | `test/probes/static-app-routes.test.ts`                                          | 3     | todo   |
| `tests/Core/Queries/DashboardTest.php`                     | `test/queries/dashboard.test.ts`                                                 | 8     | todo   |
| `tests/Core/ReleaseTest.php`                               | `test/release.test.ts`                                                           | 8     | todo   |
| `tests/Core/Rules/HeaderRuleTest.php`                      | `test/inspection/rules/header-rule.test.ts`                                      | 3     | todo   |
| `tests/Core/Rules/HoneypotRuleTest.php`                    | `test/inspection/rules/honeypot-rule.test.ts`                                    | 3     | todo   |
| `tests/Core/Rules/IpRuleTest.php`                          | `test/inspection/rules/ip-rule.test.ts`                                          | 3     | todo   |
| `tests/Core/Rules/ProbeRuleTest.php`                       | `test/inspection/rules/probe-rule.test.ts`                                       | 3     | todo   |
| `tests/Core/Rules/RdnsRuleTest.php`                        | `test/inspection/rules/rdns-rule.test.ts`                                        | 3     | todo   |
| `tests/Core/Rules/RequestedBansTest.php`                   | `test/rules/requested-bans.test.ts`                                              | 2     | todo   |
| `tests/Core/Rules/RuleListRuleTest.php`                    | `test/inspection/rules/rule-list-rule.test.ts`                                   | 3     | todo   |
| `tests/Core/Rules/RuleTest.php`                            | `test/rules/rule.test.ts`                                                        | 2     | todo   |
| `tests/Core/Rules/TemporaryBansTest.php`                   | `test/rules/temporary-bans.test.ts`                                              | 2     | todo   |
| `tests/Core/Rules/TripwireTest.php`                        | `test/inspection/tripwire.test.ts`                                               | 3     | todo   |
| `tests/Core/Rules/TrustedBotRuleTest.php`                  | `test/inspection/rules/trusted-bot-rule.test.ts`                                 | 3     | todo   |
| `tests/Core/Rules/UserAgentRuleTest.php`                   | `test/inspection/rules/user-agent-rule.test.ts`                                  | 3     | todo   |
| `tests/Core/Settings/SettingsTest.php`                     | `test/settings/settings.test.ts`                                                 | 2     | todo   |
| `tests/Core/Storage/DatabaseTest.php`                      | `test/storage/sql/database.test.ts`                                              | 2     | todo   |
| `tests/Core/Storage/EdgeStateValuesTest.php`               | `test/storage/edge-state-values.test.ts`                                         | 7     | todo   |
| `tests/Core/Storage/InMemoryCounterStoreTest.php`          | `test/storage/in-memory-counter-store.test.ts`                                   | 2     | todo   |
| `tests/Core/Storage/InMemoryStoresTest.php`                | `test/storage/in-memory-stores.test.ts`                                          | 2     | todo   |
| `tests/Core/Storage/PdoStoresTest.php`                     | `test/storage/sql/sql-stores.test.ts`                                            | 2     | todo   |
| `tests/Core/Storage/SimpleCacheCounterStoreTest.php`       | `test/storage/cache/cache-counter-store.test.ts`                                 | 2     | todo   |
| `tests/Core/VisitorTest.php`                               | `test/inspection/visitor.test.ts`                                                | 2     | todo   |

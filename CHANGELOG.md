# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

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

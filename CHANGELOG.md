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

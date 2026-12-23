#!/bin/sh
# The single gate: every check CI runs, in order. Exits non-zero on the
# first failure. Run it before every commit.
set -eu

cd "$(dirname "$0")/.."

step() {
  printf '\n==> %s\n' "$1"
}

step 'Format (prettier --check)'
npx --no-install prettier --check .

step 'Lint (eslint, typescript-eslint strict-type-checked)'
npx --no-install eslint --max-warnings 0 .

step 'Type check (tsc --noEmit)'
npx --no-install tsc --noEmit -p tsconfig.json

step 'Architecture (test/architecture.test.ts)'
npx --no-install vitest run test/architecture.test.ts

step 'Tests with the 100% coverage gate'
npx --no-install vitest run --coverage

step 'Build (dist/*.js + dist/*.d.ts)'
rm -rf dist
npx --no-install tsc -p tsconfig.build.json
test -f dist/index.js
test -f dist/index.d.ts
node --input-type=module -e "const m = await import('shieldon'); if (typeof m.VERSION !== 'string') process.exit(1);"
test "$(node dist/cli/bin.js --version)" = "shieldon $(node -p "require('./package.json').version")"

printf '\nAll gates passed.\n'

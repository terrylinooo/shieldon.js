#!/bin/sh
# The admin panel's frontend gates, as the PHP repository runs them on
# its copy: install, type check, lint, tests with the 100% coverage gate,
# and the build, which must give exactly the files committed in
# panel/public (the package ships them; users never run Node tooling for
# the panel). Also the screenshot harness's own tests. CI runs it
# (.github/workflows/ci.yml, job "panel"); run it after any change to
# panel/ and commit panel/public with it.
set -eu

cd "$(dirname "$0")/.."

step() {
  printf '\n==> %s\n' "$1"
}

FRONTEND=panel/resources/panel

step 'Install (npm ci)'
npm --prefix "$FRONTEND" ci --no-audit --no-fund

step 'Type check (tsc --noEmit)'
npm --prefix "$FRONTEND" run typecheck

step 'Lint (eslint)'
npm --prefix "$FRONTEND" run lint

step 'Tests with the 100% coverage gate (vitest)'
npm --prefix "$FRONTEND" run coverage

step 'Build (vite build into panel/public)'
# Tailwind scans the frontend's folder for class names but skips what git
# ignores: the coverage report the step above wrote is ignored here, yet
# in a copy without git it would add utilities (.container, ...) and
# change the CSS and JS hashes. Remove it, so the build never depends on it.
rm -rf "$FRONTEND/coverage"
npm --prefix "$FRONTEND" run build

step 'The build is the one committed'
if ! git diff --quiet -- panel/public || [ -n "$(git ls-files --others --exclude-standard -- panel/public)" ]; then
  git status --short -- panel/public
  echo 'The fresh build differs from panel/public: commit the build of the frontend as it is.' >&2
  exit 1
fi

step 'Screenshot harness tests (node --test)'
node --test scripts/panel-screenshots.test.mjs

printf '\nPanel gates passed.\n'

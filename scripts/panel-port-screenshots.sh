#!/bin/sh
# The screenshots of this package's panel, against the contract's
# baselines (contracts/panel/README.md, "A port's screenshots"): serves
# the panel on the seed (scripts/panel-seed-server.mjs, on the loopback
# address), takes the pages with the contract's harness, then compares
# them with contracts/panel/screenshots. Needs Chromium (see the
# harness's --help). Dev only; nothing of it is in the package.
#
#   sh scripts/panel-port-screenshots.sh                  # the pages served so far
#   PAGES=Login,Account,Rules sh scripts/panel-port-screenshots.sh
#   PORT=8720 OUT=.cache/shots sh scripts/panel-port-screenshots.sh
#   FUZZY=1 sh scripts/panel-port-screenshots.sh          # another Chromium build than browser.json's
#
# The screenshots go to $OUT (.cache/panel-screenshots by default), the
# images of any that differ to $OUT/diff/.
set -eu

cd "$(dirname "$0")/.."

PORT=${PORT:-8710}
OUT=${OUT:-.cache/panel-screenshots}
PAGES=${PAGES:-Login,Account,Dashboard,Rules,Logs,Audit,Users,Settings,System,Edge,EdgeBlocklist,EdgeRanges,Components}

mkdir -p "$OUT"
LOG=$(mktemp)
node scripts/panel-seed-server.mjs --port "$PORT" >"$LOG" &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true; rm -f "$LOG"' EXIT INT TERM

# The server compiles its TypeScript first: wait for the line it prints
# once it listens. One that died (the port taken) stops the wait, so
# another server on the port is never the one photographed.
tries=0
until grep -q '^The panel on the seed:' "$LOG"; do
  if ! kill -0 "$SERVER" 2>/dev/null; then
    echo "The panel's seed server stopped (is port $PORT taken?)." >&2
    exit 1
  fi
  tries=$((tries + 1))
  if [ "$tries" -ge 120 ]; then
    echo "The panel did not start on port $PORT." >&2
    exit 1
  fi
  sleep 0.5
done
cat "$LOG"

rm -rf "$OUT"
node scripts/panel-screenshots.mjs --base-url "http://127.0.0.1:$PORT" --out "$OUT" --pages "$PAGES" --no-compare
node scripts/panel-screenshots.mjs --compare "$OUT" --pages "$PAGES" ${FUZZY:+--fuzzy}

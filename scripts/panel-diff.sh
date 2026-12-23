#!/bin/sh
# What changed in the PHP repository's admin panel since the commit this
# port copied it from (contracts/panel/UPSTREAM), as the contract's
# README ("Updating from the PHP repository") describes; with --check,
# whether the port's copies still match that commit byte for byte (they
# must: the copies are never edited here); with --sync, the copies
# taken again from a newer commit.
#
#   scripts/panel-diff.sh [<php ref>]          log, stat and diff, UPSTREAM..<php ref> (HEAD by default)
#   scripts/panel-diff.sh --stat [<php ref>]   log and stat only
#   scripts/panel-diff.sh --check              the copies against UPSTREAM; exits 1 on a difference
#   scripts/panel-diff.sh --sync <php ref>     copy every mapped path again from <php ref>, delete
#                                              the files it no longer has, write both UPSTREAM files
#
# The copies are read with git ls-tree and git show, not git archive: the
# PHP repository's .gitattributes export-ignores /contracts,
# /resources/panel and /scripts, so an archive leaves them out.
#
# The PHP repository is $SHIELDON_PHP_DIR, or ../shieldon next to this one.
# PANEL.md lists what is copied where. panel/PORT_CHANGES lists the port's
# own changes to the copies: --check takes them as they are, and --sync
# keeps the files under them that the PHP repository does not have (the
# changed copies it writes again: apply the changes again after a sync).
set -eu

cd "$(dirname "$0")/.."

PHP=${SHIELDON_PHP_DIR:-../shieldon}
UPSTREAM=$(cat contracts/panel/UPSTREAM)

if ! git -C "$PHP" rev-parse --verify --quiet "$UPSTREAM^{commit}" >/dev/null; then
  echo "The PHP repository at $PHP does not have $UPSTREAM: set SHIELDON_PHP_DIR, or fetch it." >&2
  exit 2
fi

# PHP path, then the port's path for it. public/ is the PHP repository's
# build of the same frontend: scripts/panel-check.sh builds it again here
# and fails when the build differs.
MAP='contracts/panel contracts/panel
resources/panel panel/resources/panel
resources/vite panel/resources/vite
src/Core/Captcha/scripts panel/src/Core/Captcha/scripts
src/Core/Captcha/styles panel/src/Core/Captcha/styles
src/Core/Captcha/ProofOfWorkCaptcha.php panel/src/Core/Captcha/ProofOfWorkCaptcha.php
docs/3.x/openapi.json panel/docs/3.x/openapi.json
public panel/public
scripts/panel-screenshots.mjs scripts/panel-screenshots.mjs
scripts/panel-screenshots.test.mjs scripts/panel-screenshots.test.mjs'

PHP_PATHS=$(printf '%s\n' "$MAP" | cut -d' ' -f1)

# Whether $1 is one of the port's own changes (panel/PORT_CHANGES): the
# path itself, or a folder holding it.
intended() {
  grep -v -e '^#' -e '^$' panel/PORT_CHANGES | while read -r change; do
    case "$change" in
      */) case "$1" in "$change"*) echo yes && break ;; esac ;;
      *) if [ "$1" = "$change" ]; then echo yes && break; fi ;;
    esac
  done
}

# The files of the port's copy at $1 (tracked or not, but not ignored),
# but the UPSTREAM files, which are the port's own.
copies() {
  git ls-files --cached --others --exclude-standard -- "$1" | while read -r copy; do
    [ "$copy" = contracts/panel/UPSTREAM ] && continue
    printf '%s\n' "$copy"
  done
}

if [ "${1:-}" = '--check' ]; then
  status=0
  out=$(mktemp)
  trap 'rm -f "$out"' EXIT
  # Every file of UPSTREAM is in the copy, with the same bytes.
  printf '%s\n' "$MAP" | while read -r from to; do
    git -C "$PHP" ls-tree -r --name-only "$UPSTREAM" -- "$from" | while read -r file; do
      copy="$to${file#"$from"}"
      [ -n "$(intended "$copy")" ] && continue
      git -C "$PHP" show "$UPSTREAM:$file" | cmp -s - "$copy" || echo "differs: $copy"
    done
  done >"$out"
  # And the copy holds no file UPSTREAM does not.
  printf '%s\n' "$MAP" | while read -r from to; do
    copies "$to" | while read -r copy; do
      [ -n "$(intended "$copy")" ] && continue
      file="$from${copy#"$to"}"
      git -C "$PHP" cat-file -e "$UPSTREAM:$file" 2>/dev/null || echo "not upstream: $copy"
    done
  done >>"$out"
  if [ -s "$out" ]; then
    cat "$out"
    status=1
  else
    echo "The copies match $UPSTREAM, but for the port's own changes (panel/PORT_CHANGES)."
  fi
  exit $status
fi

if [ "${1:-}" = '--sync' ]; then
  if [ -z "${2:-}" ]; then
    echo 'Give the PHP commit to copy from: scripts/panel-diff.sh --sync <php ref>.' >&2
    exit 2
  fi
  if ! FULL=$(git -C "$PHP" rev-parse --verify --quiet "$2^{commit}"); then
    echo "The PHP repository at $PHP does not have $2." >&2
    exit 2
  fi
  SHORT=$(git -C "$PHP" rev-parse --short "$FULL")
  printf '%s\n' "$MAP" | while read -r from to; do
    # The files the newer commit no longer has go.
    copies "$to" | while read -r copy; do
      file="$from${copy#"$to"}"
      git -C "$PHP" cat-file -e "$FULL:$file" 2>/dev/null || [ -n "$(intended "$copy")" ] || rm -f "$copy"
    done
    # Every file it has is written again, executable when it is there.
    git -C "$PHP" ls-tree -r "$FULL" -- "$from" | while read -r mode _type _object file; do
      copy="$to${file#"$from"}"
      mkdir -p "$(dirname "$copy")"
      git -C "$PHP" show "$FULL:$file" >"$copy"
      if [ "$mode" = 100755 ]; then chmod +x "$copy"; else chmod -x "$copy"; fi
    done
  done
  printf '%s\n' "$FULL" >contracts/panel/UPSTREAM
  printf '%s %s\n' "$SHORT" "$FULL" >panel/UPSTREAM
  echo "Copied from $SHORT. Next: apply the port's own changes again (panel/PORT_CHANGES, git diff"
  echo "shows what the copy undid), take over src/Core/Http/EdgeRanges into src/http/edge-ranges"
  echo "(scripts/panel-diff.sh --stat shows it), read contracts/panel/CHANGELOG.md, run"
  echo "sh scripts/panel-check.sh and the tests, and commit the new build with the copies."
  exit 0
fi

STAT=false
if [ "${1:-}" = '--stat' ]; then
  STAT=true
  shift
fi

REF=${1:-HEAD}

# shellcheck disable=SC2086 # the paths are words on purpose
git -C "$PHP" log --oneline "$UPSTREAM..$REF" -- $PHP_PATHS src/Core/Http/EdgeRanges
# shellcheck disable=SC2086
git -C "$PHP" diff --stat "$UPSTREAM" "$REF" -- $PHP_PATHS src/Core/Http/EdgeRanges

if [ "$STAT" = false ]; then
  # shellcheck disable=SC2086
  git -C "$PHP" diff "$UPSTREAM" "$REF" -- $PHP_PATHS src/Core/Http/EdgeRanges
fi

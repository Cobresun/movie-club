#!/usr/bin/env bash
#
# When Claude ends a turn, runs CI's format, type and lint checks on every file
# the branch changes: committed since it left origin/main, uncommitted, or new
# and untracked. Files edited through Bash never pass the PostToolUse
# formatter, so the format check here is what catches them before CI does.
#
# When code under lint_paths changed, it also runs the unit tests related to
# those files (`vitest related`, client and server projects; integration needs
# Docker and is left to `npm test`). They run beside type-check and are stopped
# UNIT_BUDGET (95) s after the hook starts, inside its 120 s timeout in
# .claude/settings.json. Most changes relate to a handful of test files (~15 s);
# a file most of the app imports relates to nearly all of them, ~90 s on a
# 4-core cloud container. Past the budget the run is reported as a notice, not
# a failure. A pass is remembered for the exact diff, so a turn that changes no
# code doesn't run the tests again.
#
# A failure exits 2 with the output on stderr: that is the only way a Stop
# hook's result reaches Claude. Any other non-zero exit only puts a notice in
# the transcript and lets the turn end.

set -uo pipefail

source "$(cd "$(dirname "$0")" && pwd)/ci-paths.sh"

input=$(cat)
cwd=$(jq -r '.cwd // empty' <<<"$input")
cd "$(git -C "${cwd:-$CLAUDE_PROJECT_DIR}" rev-parse --show-toplevel)" || exit 0

# Claude is already continuing because this hook blocked once. Report again,
# but let the turn end, so a failure Claude can't fix doesn't loop.
block=2
[ "$(jq -r '.stop_hook_active // false' <<<"$input")" = true ] && block=1

base=$(git merge-base HEAD origin/main 2>/dev/null || git rev-parse HEAD)
# A read loop, not mapfile: macOS ships Bash 3.2.
changed=()
while IFS= read -r line; do
  [ -n "$line" ] && changed+=("$line")
done < <(
  {
    git diff --name-only --diff-filter=d "$base" -- "${format_paths[@]}"
    git ls-files --others --exclude-standard -- "${format_paths[@]}"
  } | sort -u
)
[ ${#changed[@]} -eq 0 ] && exit 0

# Type-check and oxlint only cover lint_paths, so lint/ is format-checked only.
code=()
for f in "${changed[@]}"; do
  for p in "${lint_paths[@]}"; do
    case "$f" in
      "$p"/*.vue | "$p"/*.ts | "$p"/*.mts | "$p"/*.cts | "$p"/*.js | "$p"/*.mjs | "$p"/*.cjs) code+=("$f") ;;
    esac
  done
done

unit_budget=${UNIT_BUDGET:-95}
unit_pid=""
unit_log=""
# Claude's hook timeout or a signal can end the hook early: don't leave the log
# or vitest's process group behind.
cleanup() {
  [ -n "$unit_pid" ] && kill -0 "$unit_pid" 2>/dev/null && kill -- "-$unit_pid" 2>/dev/null
  [ -n "$unit_log" ] && rm -f "$unit_log"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
unit_ok="$(git rev-parse --git-dir)/claude-unit-tests-passed"
unit_key=""
if [ ${#code[@]} -gt 0 ]; then
  unit_key=$(
    {
      git diff "$base" -- "${lint_paths[@]}"
      git ls-files --others --exclude-standard -z -- "${lint_paths[@]}" | xargs -0 cat 2>/dev/null
    } | git hash-object --stdin
  )
  if [ "$(cat "$unit_ok" 2>/dev/null)" != "$unit_key" ]; then
    # Its own process group (job control), so the budget can stop vitest's
    # workers and not just npx. `timeout` is not on macOS.
    unit_log=$(mktemp)
    set -m
    npx vitest related --run --project client --project server --passWithNoTests \
      --reporter=dot "${code[@]}" >"$unit_log" 2>&1 &
    unit_pid=$!
    set +m
  fi
fi

report=""
check() {
  local out
  if ! out=$("$@" 2>&1); then
    report+=$'\n\n$ '"$*"$'\n'"$out"
  fi
}

check npx oxfmt --check --no-error-on-unmatched-pattern "${changed[@]}"
if [ ${#code[@]} -gt 0 ]; then
  check npm run --silent type-check
  check npx oxlint --deny-warnings "${code[@]}"
  check node lint/templates.mjs
fi

unit_note=""
if [ -n "$unit_pid" ]; then
  # SECONDS counts from the hook's start, so type-check's time is in the budget.
  while kill -0 "$unit_pid" 2>/dev/null && [ "$SECONDS" -lt "$unit_budget" ]; do
    sleep 1
  done
  if kill -0 "$unit_pid" 2>/dev/null; then
    kill -- "-$unit_pid" 2>/dev/null
    wait "$unit_pid" 2>/dev/null
    unit_note="Unit tests related to this branch's changes did not finish within $unit_budget s, so they were stopped. Run \`npm run test:unit\` before pushing."
  elif wait "$unit_pid"; then
    echo "$unit_key" >"$unit_ok"
  else
    report+=$'\n\n$ npx vitest related --run --project client --project server <changed files>\n'"$(tail -n 80 "$unit_log")"
  fi
fi

if [ -z "$report" ]; then
  [ -z "$unit_note" ] && exit 0
  echo "$unit_note" >&2
  exit 1
fi
[ -n "$unit_note" ] && report+=$'\n\n'"$unit_note"
echo "CI will fail on files this branch changes. Fix these (\`npx oxfmt <file>\` formats one):$report" >&2
exit "$block"

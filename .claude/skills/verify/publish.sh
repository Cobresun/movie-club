#!/usr/bin/env bash
#
# Publishes proof files (screenshots, GIFs, MP4s) for a pull request and prints
# the Markdown to paste into its Verified section.
#
#   bash .claude/skills/verify/publish.sh <pr-number> <file>...
#
# The GitHub API can't attach images to a PR body, so the files go on the
# orphan branch `pr-assets`, under <pr-number>/<short sha of HEAD>/, and the PR
# links them by branch URL. PNGs and GIFs render inline; MP4s link to GitHub's
# player. The branch never merges, and the Preview cleanup workflow deletes a
# PR's folder when the PR closes and squashes the branch to one commit, so its
# files don't stay in the history every clone fetches. Everything on it is
# public: never publish a screenshot that shows a secret or a real person's
# data (the seeded local stack has neither).

set -euo pipefail

[ $# -ge 2 ] || { echo "usage: $0 <pr-number> <file>..." >&2; exit 64; }
pr=$1
shift
[[ "$pr" =~ ^[0-9]+$ ]] || { echo "PR number expected, got: $pr" >&2; exit 64; }

repo=$(git rev-parse --show-toplevel)
sha=$(git -C "$repo" rev-parse --short HEAD)
slug=$(git -C "$repo" remote get-url origin | sed -E 's#^.*github\.com[:/]##; s#\.git$##')
# Proxied remotes (cloud sessions) end in the owner/repo path too.
slug=$(sed -E 's#^.*/([^/]+/[^/]+)$#\1#' <<<"$slug")
max_bytes=$((10 * 1024 * 1024))

files=()
for file in "$@"; do
  [ -f "$file" ] || { echo "No such file: $file" >&2; exit 66; }
  files+=("$(cd "$(dirname "$file")" && pwd)/$(basename "$file")")
  size=$(wc -c <"$file")
  if [ "$size" -gt "$max_bytes" ]; then
    echo "$file is $((size / 1024 / 1024)) MB; keep each file under 10 MB (shorter recording, smaller GIF)." >&2
    exit 65
  fi
done

work=$(mktemp -d)
# Orphan branches made on first use; the worktree shares the repo's refs.
orphans=()
cleanup() {
  cd "$repo"
  git worktree remove --force "$work" >/dev/null 2>&1
  rm -rf "$work"
  for branch in ${orphans[@]+"${orphans[@]}"}; do
    git branch -qD "$branch" 2>/dev/null || true
  done
}
trap cleanup EXIT
git -C "$repo" worktree add --detach "$work" >/dev/null 2>&1
cd "$work"

for attempt in 1 2 3 4; do
  if git fetch -q origin pr-assets 2>/dev/null; then
    git checkout -q --detach FETCH_HEAD
  else
    # First use: an orphan branch with no files from main. The cleanup trap
    # deletes it locally once it is pushed.
    git checkout -q --orphan "pr-assets-$attempt"
    orphans+=("pr-assets-$attempt")
    git rm -rqf . >/dev/null 2>&1 || true
    printf '# PR proof assets\n\nScreenshots and recordings that pull requests link as proof. See .claude/skills/verify/SKILL.md on main. Never merged.\n' >README.md
    git add README.md
  fi

  dest="$pr/$sha"
  mkdir -p "$dest"
  cp "${files[@]}" "$dest/"
  git add "$dest"
  # The same files are already published (a re-run): just print the Markdown.
  git diff --cached --quiet && break
  git -c user.name="${GIT_AUTHOR_NAME:-Claude}" -c user.email="${GIT_AUTHOR_EMAIL:-noreply@anthropic.com}" \
    commit -qm "Proof for #$pr at $sha"
  if git push -q origin HEAD:refs/heads/pr-assets; then
    break
  fi
  [ "$attempt" = 4 ] && { echo "Pushing to pr-assets failed." >&2; exit 1; }
  sleep $((attempt * 2))
done

raw="https://raw.githubusercontent.com/$slug/pr-assets/$dest"
blob="https://github.com/$slug/blob/pr-assets/$dest"
echo
for file in "${files[@]}"; do
  name=$(basename "$file")
  case "$name" in
    *.png | *.jpg | *.jpeg | *.gif) echo "![${name%.*}]($raw/$name)" ;;
    *) echo "[${name} (recording)]($blob/$name)" ;;
  esac
done

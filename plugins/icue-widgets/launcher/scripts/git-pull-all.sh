#!/usr/bin/env bash
# Xenon Edge Macro Deck example: fast-forward every git repository in a folder.
# Folder: first argument, else $XENON_REPOS_DIR, else ~/source/repos.
ROOT="${1:-${XENON_REPOS_DIR:-$HOME/source/repos}}"

if [ ! -d "$ROOT" ]; then
  echo "No repos folder at $ROOT (set XENON_REPOS_DIR or edit the button args)"
  exit 1
fi

total=0; updated=0; failed=0
for dir in "$ROOT"/*/; do
  [ -d "$dir/.git" ] || continue
  total=$((total + 1))
  name=$(basename "$dir")
  before=$(git -C "$dir" rev-parse HEAD 2>/dev/null)
  if git -C "$dir" pull --ff-only --quiet 2>/dev/null; then
    after=$(git -C "$dir" rev-parse HEAD 2>/dev/null)
    if [ "$before" != "$after" ]; then updated=$((updated + 1)); echo "updated  $name"; else echo "current  $name"; fi
  else
    failed=$((failed + 1)); echo "FAILED   $name"
  fi
done

echo "Pulled $total repos: $updated updated, $failed failed"

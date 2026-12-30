#!/usr/bin/env bash
# Keep one open issue per scheduled check. A failing run opens it, a later healthy run closes it.
# Usage: scripts/report-issue.sh <healthy: true|false> <title> < report
# Needs GH_TOKEN and the GITHUB_* variables that every workflow run has.
set -euo pipefail
healthy="$1" title="$2"
report="$(cat)"
run_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"

# The issues list, not `gh issue list --author`: that one asks the search index, which can miss an open issue.
open="$(gh api "repos/$GITHUB_REPOSITORY/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" |
  jq -r --arg title "$title" '[.[] | select(.title == $title)][0].number // empty')"

if [[ "$healthy" == true && -n "$open" ]]; then
  gh issue close "$open" --repo "$GITHUB_REPOSITORY" --comment "Every check passes again. Run: $run_url"
elif [[ "$healthy" != true && -z "$open" ]]; then
  printf '%s\n\nThis issue closes by itself when a later run passes.\n\nFirst failing run: %s\n' "$report" "$run_url" |
    gh issue create --repo "$GITHUB_REPOSITORY" --title "$title" --body-file -
fi

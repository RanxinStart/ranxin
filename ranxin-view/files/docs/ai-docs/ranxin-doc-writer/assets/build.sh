#!/bin/bash
# ranxin-docs build helper
# Usage: ./scripts/build-and-commit.sh [--commit] [--push]

set -e
cd /home/ranxin/project/ranxin/ranxin-view

# Token from env var GITEE_ACCESS_TOKEN (required)
GITEE_TOKEN="${GITEE_ACCESS_TOKEN}"
REMOTE_URL="https://RanxinStart:${GITEE_TOKEN}@gitee.com/RanxinStart/ranxin-view.git"

echo "=== Building ranxin-view ==="
bun run --cwd web build

echo "=== Checking git status ==="
if [[ -n $(git status --porcelain) ]]; then
    echo "Changes detected:"
    git status --short
else
    echo "No changes to commit."
    exit 0
fi

# If --commit flag provided, auto-commit
if [[ "$1" == "--commit" ]]; then
    MSG="${2:-docs: update docs [skip ci]}"
    echo "=== Committing: $MSG ==="
    git add -A
    git commit -m "$MSG"

    if [[ "$1" == "--push" ]] || [[ "$3" == "--push" ]]; then
        echo "=== Pushing to gitee ==="
        git push "$REMOTE_URL" master
        echo "Done!"
    fi
else
    echo "Run with --commit [--push] to commit (and push)"
fi

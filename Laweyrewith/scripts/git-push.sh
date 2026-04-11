#!/bin/bash
if [ -z "$GITHUB_PAT" ]; then
  echo "Error: GITHUB_PAT environment variable not set"
  echo "Set it in Replit Secrets or export it manually"
  exit 1
fi

REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null)
if [ -z "$REPO_ROOT" ]; then
  echo "Error: Not inside a git repository"
  exit 1
fi

BRANCH="${1:-main}"

cd "$REPO_ROOT" || exit 1

git -c credential.helper="!f() { echo username=x-access-token; echo password=$GITHUB_PAT; }; f" \
  push origin "$BRANCH" 2>&1

if [ $? -eq 0 ]; then
  echo "Push successful!"
else
  echo "Push failed. Check your GITHUB_PAT token."
  exit 1
fi

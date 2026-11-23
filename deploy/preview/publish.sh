#!/usr/bin/env bash
# Builds the upload folder (server + docs/preview, without screenshots) and deploys it to Railway.
# Usage: deploy/preview/publish.sh <project> <environment> <service>
set -euo pipefail
repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
build_dir="$(mktemp -d)"
trap 'rm -rf "$build_dir"' EXIT
cp "$repo_root/deploy/preview/server.ts" "$repo_root/deploy/preview/Dockerfile" "$build_dir/"
mkdir "$build_dir/site"
cp -r "$repo_root"/docs/preview/*.html \
  "$repo_root/docs/preview/assets" "$build_dir/site/"
railway up "$build_dir" --path-as-root --project "$1" --environment "$2" --service "$3" --detach -m "preview"

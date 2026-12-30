#!/usr/bin/env sh
# Unpublish all non-private workspace packages from a local registry.
# Usage: ./scripts/local-unpublish.sh [--all]
set -eu

REGISTRY="${REGISTRY:-http://localhost:4873/}"

UNPUBLISH_ALL=0
if [ "${1:-}" = "--all" ]; then
  UNPUBLISH_ALL=1
fi

for PKG_JSON in packages/*/package.json; do
  if [ "$(node -p "require('./$PKG_JSON').private === true")" = "true" ]; then
    continue
  fi
  NAME=$(node -p "require('./$PKG_JSON').name")
  if [ "$UNPUBLISH_ALL" -eq 1 ]; then
    npm unpublish -f --registry="$REGISTRY" "$NAME"
  else
    VERSION=$(npm view "$NAME" version --registry="$REGISTRY")
    npm unpublish --registry="$REGISTRY" "$NAME@$VERSION"
  fi
done

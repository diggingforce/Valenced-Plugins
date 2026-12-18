#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=.github/scripts/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

base="$(pages_base_url)"

if [ -f .github/pages/index.html ]; then
    cp .github/pages/index.html "$POOL_CHECKOUT/index.html"
fi

bun run generate-index \
    --dist "$POOL_CHECKOUT/pool" \
    --base-url "${base}/pool" \
    --out "$POOL_CHECKOUT/index.json"

git -C "$POOL_CHECKOUT" add pool index.json
if [ -f "$POOL_CHECKOUT/index.html" ]; then
    git -C "$POOL_CHECKOUT" add index.html
fi
commit_pool \
    "${UNCHANGED_MESSAGE:-Index already matches the pool.}" \
    "${COMMIT_MESSAGE:-Regenerate repository index}"

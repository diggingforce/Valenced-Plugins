#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=.github/scripts/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

base="$(pages_base_url)"
echo "Serving the pool from ${base}/pool"

count="$(jq 'length' "$PLAN")"
jq -r '.[] | [.zip, .file] | @tsv' "$PLAN" > plan.tsv

while IFS=$'\t' read -r zip _; do
    [ -f "$zip" ] || { echo "::error::missing artifact ${zip}"; exit 1; }
done < plan.tsv

attempt_publish() {
    mkdir -p "$POOL_CHECKOUT/pool"

    while IFS=$'\t' read -r zip file; do
        cp "$zip" "$POOL_CHECKOUT/pool/${file}" || return 1
    done < plan.tsv

    if [ -f .github/pages/index.html ]; then
        cp .github/pages/index.html "$POOL_CHECKOUT/index.html" || return 1
    fi

    bun run generate-index \
        --dist "$POOL_CHECKOUT/pool" \
        --base-url "${base}/pool" \
        --out "$POOL_CHECKOUT/index.json" || return 1

    git -C "$POOL_CHECKOUT" add pool index.json || return 1
    if [ -f "$POOL_CHECKOUT/index.html" ]; then
        git -C "$POOL_CHECKOUT" add index.html || return 1
    fi
    commit_pool "Pool already holds this plan." "Publish ${count} plugin release(s)"
}

for attempt in 1 2 3; do
    if attempt_publish; then
        exit 0
    fi

    echo "Publish attempt ${attempt} failed. Syncing with ${POOL_BRANCH}."
    git -C "$POOL_CHECKOUT" fetch origin "$POOL_BRANCH" || break
    git -C "$POOL_CHECKOUT" reset --hard "origin/${POOL_BRANCH}" || break
done

echo "::error::could not publish the pool after 3 attempts"
exit 1

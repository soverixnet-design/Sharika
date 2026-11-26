#!/bin/sh
# Run once per minute on the dedicated gateway under the Caddy service account.
set -eu
umask 077
: "${SHARIKA_POOL_READ_TOKEN:?set the gateway read token}"
: "${SHARIKA_POOL_DIR:?set the gateway state directory}"
cd "$SHARIKA_POOL_DIR"
script_dir=$(dirname "$(realpath "$0")")
exec 9>pool.lock
flock -n 9 || exit 0
work=$(mktemp -d ./pool.XXXXXX)
trap 'rm -rf "$work"' EXIT
printf 'Authorization: Bearer %s\n' "$SHARIKA_POOL_READ_TOKEN" >"$work/auth"
curl -fsS --max-time 15 -H @"$work/auth" https://sharika-admin-staging.soverixnet.workers.dev/api/v1/vps/pool -o "$work/inventory.json"
python3 "$script_dir/render.py" "$work/inventory.json" settings.json >"$work/Caddyfile"
if cmp -s "$work/Caddyfile" Caddyfile; then exit 0; fi
caddy validate --adapter caddyfile --config "$work/Caddyfile"
caddy reload --adapter caddyfile --config "$work/Caddyfile"
mv "$work/Caddyfile" Caddyfile

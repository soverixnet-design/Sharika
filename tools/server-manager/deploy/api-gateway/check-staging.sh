#!/bin/sh
set -eu

origin=${1:-}
origin=${origin%/}
if [ "$#" -ne 1 ] || ! printf '%s\n' "$origin" | grep -Eq '^https://[a-zA-Z0-9.-]+$'; then
    echo "Usage: sh check-staging.sh https://api-staging.example.com" >&2
    exit 2
fi

health=$(curl --fail --silent --show-error --max-time 15 "$origin/health")
if ! printf '%s\n' "$health" | jq -e '.ok == true and .environment == "staging" and .auth_configured == true' >/dev/null; then
    echo "Expected a healthy staging database with authentication configured." >&2
    exit 1
fi

profile_status=$(curl --silent --show-error --max-time 15 --output /dev/null --write-out '%{http_code}' "$origin/api/v1/me")
if [ "$profile_status" != 401 ]; then
    echo "Expected the protected profile route to require sign-in, received HTTP $profile_status." >&2
    exit 1
fi

echo "Staging database responds and the profile route requires sign-in."

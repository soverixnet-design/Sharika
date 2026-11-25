#!/bin/sh
set -eu

. /etc/os-release
if [ "${ID:-}" != ubuntu ]; then
    exit 20
fi

if [ "$(id -u)" -eq 0 ]; then
    set --
else
    set -- sudo -n
fi

if ! command -v docker >/dev/null 2>&1; then
    "$@" env DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=60 update
    "$@" env DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=60 install -y docker.io
fi

"$@" docker info --format '{{.ServerVersion}}' >/dev/null

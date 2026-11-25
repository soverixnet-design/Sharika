#!/bin/sh
set -eu

if [ "$(id -u)" -ne 0 ] || [ "$#" -ne 1 ]; then
    echo "Usage: sudo sh deploy/install.sh manager.example.com" >&2
    exit 2
fi

host=$1
if ! printf '%s\n' "$host" | grep -Eq '^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$'; then
    echo "Enter a public DNS hostname." >&2
    exit 2
fi

for dependency in python3 openssl ssh ssh-keygen systemctl runuser; do
    command -v "$dependency" >/dev/null || { echo "Missing dependency: $dependency" >&2; exit 1; }
done

source_dir=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
app=/opt/sharika-server-manager
state=/var/lib/sharika-server-manager
config=/etc/sharika-server-manager.env

if [ -f "$config" ] && ! grep -Fxq "SHARIKA_MANAGER_ORIGIN=https://$host" "$config"; then
    echo "Existing Manager origin differs. Update the service configuration explicitly." >&2
    exit 1
fi

if ! id sharika-manager >/dev/null 2>&1; then
    useradd --system --user-group --home-dir "$state" --shell /usr/sbin/nologin sharika-manager
fi

install -d -m 0755 "$app"
install -d -m 0700 -o sharika-manager -g sharika-manager "$state"
for file in manager.py manager.js manager.css index.html bootstrap-docker.sh; do
    install -m 0644 "$source_dir/$file" "$app/$file"
done
install -m 0644 "$source_dir/deploy/sharika-server-manager.service" /etc/systemd/system/

if [ ! -e "$state/id_ed25519" ]; then
    runuser -u sharika-manager -- ssh-keygen -q -t ed25519 -N '' -f "$state/id_ed25519"
fi

if [ ! -f "$config" ]; then
    umask 077
    password=$(openssl rand -hex 32)
    temporary=$(mktemp /etc/.sharika-server-manager.XXXXXX)
    trap 'rm -f "$temporary"' EXIT HUP INT TERM
    cat > "$temporary" <<ENV
SHARIKA_MANAGER_ORIGIN=https://$host
SHARIKA_MANAGER_PASSWORD=$password
SHARIKA_MANAGER_IDENTITY=$state/id_ed25519
SHARIKA_MANAGER_DB=$state/inventory.sqlite
SHARIKA_MANAGER_ENABLE_DOCKER=0
ENV
    mv "$temporary" "$config"
fi

systemctl daemon-reload
systemctl enable sharika-server-manager.service
systemctl restart sharika-server-manager.service
systemctl is-active --quiet sharika-server-manager.service
printf 'Manager is listening on loopback. Configure HTTPS for %s using the Caddy site template.\n' "$host"

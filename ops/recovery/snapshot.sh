#!/usr/bin/env bash
set -euo pipefail
umask 077
scripts=$(cd "$(dirname "$0")" && pwd)
: "${BACKUP_REMOTE:?}" "${RECOVERY_PASSPHRASE:?}"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export RCLONE_CONFIG_VAULT_TYPE=crypt
export RCLONE_CONFIG_VAULT_REMOTE="$BACKUP_REMOTE"
export RCLONE_CONFIG_VAULT_FILENAME_ENCRYPTION=off
export RCLONE_CONFIG_VAULT_DIRECTORY_NAME_ENCRYPTION=false
RCLONE_CONFIG_VAULT_PASSWORD=$(printf '%s' "$RECOVERY_PASSPHRASE" | rclone obscure -)
export RCLONE_CONFIG_VAULT_PASSWORD
BACKUP_REMOTE=vault:
cd "$tmp"
check_databases() {
  python3 "$scripts/materialize.py" "$1/app.sql" "$1/app.sqlite" sharika_users sharika_wallet_ledger
  python3 "$scripts/materialize.py" "$1/registry.sql" "$1/registry.sqlite" managed_servers server_manager_audit
}
case "${1:-}" in
  backup)
    : "${CF_EXPORT_CONFIG:?absolute Wrangler config path required}" "${MEDIA_REMOTE:?}"
    mkdir -p payload/media
    for pair in 'sharika-staging app' 'sharika-server-manager-staging registry'; do
      read -r database filename <<< "$pair"
      wrangler d1 export "$database" --config "$CF_EXPORT_CONFIG" --remote --skip-confirmation --output "$tmp/payload/$filename.sql"
    done
    check_databases payload
    rm payload/{app,registry}.sqlite
    rclone copy "$MEDIA_REMOTE" payload/media
    rclone check "$MEDIA_REMOTE" payload/media --download
    id=$(date -u +%Y%m%dT%H%M%SZ)-$(python3 -c 'import uuid; print(uuid.uuid4().hex)')
    tar -C payload -czf snapshot.tar.gz .
    # Publish the completion marker only after verifying the uploaded archive.
    rclone copyto snapshot.tar.gz "$BACKUP_REMOTE/$id/snapshot.tar.gz"
    sha256sum snapshot.tar.gz > SHA256SUMS
    rclone cat "$BACKUP_REMOTE/$id/snapshot.tar.gz" | sha256sum | cut -d' ' -f1 > remote.sha
    test "$(cat remote.sha)" = "$(cut -d' ' -f1 SHA256SUMS)"
    rclone copyto SHA256SUMS "$BACKUP_REMOTE/$id/SHA256SUMS"
    echo "Verified staging snapshot: $id"
    ;;
  restore)
    dest=${2:?absolute new directory required}
    [[ "$dest" = /* && ! -e "$dest" ]]
    id=${3:-latest}
    if [[ "$id" == latest ]]; then
      id=$(rclone lsf "$BACKUP_REMOTE" --recursive --files-only --include '**/SHA256SUMS' | sed -n 's@/SHA256SUMS$@@p' | LC_ALL=C sort | tail -1)
    fi
    [[ "$id" =~ ^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{32}$ ]]
    rclone copyto "$BACKUP_REMOTE/$id/SHA256SUMS" SHA256SUMS
    rclone copyto "$BACKUP_REMOTE/$id/snapshot.tar.gz" snapshot.tar.gz
    [[ "$(cat SHA256SUMS)" =~ ^[a-f0-9]{64}[[:space:]][[:space:]]snapshot\.tar\.gz$ ]]
    sha256sum --check SHA256SUMS
    stage=$(mktemp -d "$(dirname "$dest")/.restore.XXXXXXXX")
    trap 'rm -rf -- "$tmp" "$stage"' EXIT
    tar -xzf snapshot.tar.gz --no-same-owner -C "$stage"
    check_databases "$stage"
    printf '%s\n' "$id" > "$stage/SNAPSHOT"
    mv -Tn "$stage" "$dest"
    test ! -d "$stage"
    echo "Verified database and media restored to $dest"
    ;;
  *) echo 'Use backup or restore ABSOLUTE_NEW_DIRECTORY [snapshot-id]' >&2; exit 2 ;;
esac

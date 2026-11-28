#!/usr/bin/env bash
set -eu
scripts=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
export BACKUP_REMOTE="$d/archive" MEDIA_REMOTE="$d/media" RECOVERY_PASSPHRASE=fixture-only CF_EXPORT_CONFIG="$d/config"
mkdir -p "$MEDIA_REMOTE"
echo 'gift data' > "$MEDIA_REMOTE/gift.bin"
cat > "$d/wrangler" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$3" in
  sharika-staging) sql="CREATE TABLE sharika_users(id); CREATE TABLE sharika_wallet_ledger(n); INSERT INTO sharika_wallet_ledger VALUES(37);";;
  sharika-server-manager-staging) sql="CREATE TABLE managed_servers(id); CREATE TABLE server_manager_audit(id);";;
  *) exit 2;;
esac
printf '%s\n' "$sql" > "${!#}"
MOCK
chmod +x "$d/wrangler"
export PATH="$d:$PATH"
bash "$scripts/snapshot.sh" backup
bash "$scripts/snapshot.sh" restore "$d/result"
cmp "$MEDIA_REMOTE/gift.bin" "$d/result/media/gift.bin"
python3 -c 'import sqlite3,sys; assert sqlite3.connect(sys.argv[1]).execute("SELECT n FROM sharika_wallet_ledger").fetchone()==(37,)' "$d/result/app.sqlite"
if bash "$scripts/snapshot.sh" restore "$d/result"; then exit 1; fi
printf 'damage' >> "$BACKUP_REMOTE/$(cat "$d/result/SNAPSHOT")/snapshot.tar.gz.bin"
if bash "$scripts/snapshot.sh" restore "$d/corrupt"; then exit 1; fi
test ! -e "$d/corrupt"

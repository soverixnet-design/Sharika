#!/bin/bash
# Upgrade the existing enrolled Ubuntu node without reading or replacing its credential.
set -euo pipefail
umask 077
[[ $(id -u) == 0 ]]
. /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 ]]
test -s /etc/sharika-node/heartbeat.header
test -s /etc/sharika-node/setup.header
unit=sharika-node-heartbeat.service
systemctl is-active --quiet sharika-node-heartbeat.timer
install -d -m 0700 /opt/sharika-node
exec 9>/opt/sharika-node/.agent-upgrade.lock
flock -n 9
release=$(mktemp -d /opt/sharika-node/.service-agent.XXXXXXXX)
trap 'rm -rf -- "$release"' EXIT
cat >"$release/metrics.py" <<'PYMETRICS'
import json, os, shutil, subprocess, time

def cpu():
    with open('/proc/stat') as f:
        fields = [int(x) for x in f.readline().split()[1:9]]
    return sum(fields), fields[3] + fields[4]

first, idle = cpu()
time.sleep(1)
last, idle_last = cpu()
if last <= first:
    raise ValueError('CPU counters unavailable')
with open('/proc/meminfo') as f:
    mem = {line.split(':')[0]:int(line.split()[1]) for line in f}
total = mem['MemTotal'] * 1024
disk = shutil.disk_usage('/')
sample = dict(cores=os.cpu_count(),cpu=round(100*(1-(idle_last-idle)/(last-first)),1),
              ram=total,ramUsed=total-mem['MemAvailable']*1024,
              disk=disk.total,diskUsed=disk.used)
units = ('sharika-staging-probe.service','sharika-backup-admin.service','fuvy-web.service',
         'fuvy-api.service','docker.service','sharika-node-heartbeat.timer')
sample['units'] = {}
for unit in units:
    result = subprocess.run(['systemctl','show',unit,'-p','LoadState','-p','ActiveState'],
                            capture_output=True,text=True,timeout=3)
    fields = dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    sample['units'][unit] = ('missing' if fields.get('LoadState') == 'not-found' else
                             fields.get('ActiveState','unknown') if result.returncode == 0 else 'unknown')
sample['standby'] = {
    'config': os.path.isfile('/etc/sharika-node/admin.env'),
    'database': os.path.isfile('/var/lib/sharika-recovery/data/staging.sqlite'),
    'snapshot': os.path.isfile('/var/lib/sharika-recovery/incoming/staging.sqlite'),
}
print('X-Sharika-Metrics: '+json.dumps(sample,separators=(',',':')))
PYMETRICS
cat >"$release/send.sh" <<'SEND'
#!/bin/sh
set -eu
umask 077
if ! /usr/bin/python3 /opt/sharika-node/service-agent-v2/metrics.py >/run/sharika-node/metrics; then
    : >/run/sharika-node/metrics
fi
set -- /usr/bin/curl -fsS --max-time 15 -X POST -H @/etc/sharika-node/heartbeat.header -H @/etc/sharika-node/setup.header -H @/run/sharika-node/metrics
result=/etc/sharika-node/probe-result
if [ -f "$result" ]; then set -- "$@" -H @"$result"; fi
"$@" https://sharika-admin-staging.soverixnet.workers.dev/api/v1/vps/heartbeat >/run/sharika-node/reply
/usr/bin/python3 /opt/sharika-node/service-agent-v2/probe.py
SEND
cat >"$release/probe.py" <<'PYPROBE'
import json, os, re, subprocess, sqlite3
from pathlib import Path

reply = json.loads(Path('/run/sharika-node/reply').read_text())
if reply.get('ok') is not True:
    raise SystemExit(1)
result = Path('/etc/sharika-node/probe-result')
job = reply.get('job')
if not job:
    # Keep the last acknowledgement across reboots and lost responses.
    raise SystemExit(0)
job_id = job.get('id','')
action = job.get('action')
if not re.fullmatch(r'[a-f0-9-]{36}',job_id) or action not in ('deploy','start','stop','restart','prepare-standby'):
    raise SystemExit(1)
unit = 'sharika-staging-probe.service'
definition = """[Unit]
Description=Sharika staging service probe v1
[Service]
Type=exec
DynamicUser=yes
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateNetwork=yes
MemoryMax=16M
TasksMax=2
ExecStart=/usr/bin/sleep infinity
"""
def ctl(*args):
    return subprocess.run(['/usr/bin/systemctl',*args],check=True,capture_output=True,timeout=25,text=True)
def prepare_standby():
    import tempfile
    from contextlib import closing
    root = Path('/var/lib/sharika-recovery')
    database = root / 'data/staging.sqlite'
    snapshot = root / 'incoming/staging.sqlite'
    if not Path('/etc/sharika-node/admin.env').is_file():
        raise ValueError('configuration required')
    if not database.exists():
        if not snapshot.is_file():
            raise ValueError('verified staging snapshot required')
        database.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=database.parent) as directory:
            pending = Path(directory) / 'staging.sqlite'
            with closing(sqlite3.connect(snapshot.as_uri()+'?mode=ro', uri=True)) as source:
                with closing(sqlite3.connect(pending)) as dest:
                    source.backup(dest)
                    if dest.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
                        raise ValueError('invalid snapshot')
                    if dest.execute('PRAGMA foreign_key_check').fetchone():
                        raise ValueError('invalid snapshot references')
                    dest.execute('SELECT id FROM sharika_admin_vps LIMIT 0')
                    dest.execute('PRAGMA journal_mode=DELETE')
            pending.chmod(0o600)
            os.link(pending, database)
    ctl('start','sharika-backup-admin.service')
    ctl('is-active','--quiet','sharika-backup-admin.service')
    # This is the private local readiness check. Public TLS is checked by the Worker.
    response = subprocess.run(['/usr/bin/curl','--noproxy','*','-fsS','--retry','5',
        '--retry-connrefused','--max-time','5','http://127.0.0.1:8796/admin/service-health'],
        capture_output=True,check=True,timeout=40,text=True)
    status = json.loads(response.stdout)
    if status.get('host') != 'vps' or status.get('apiOnline') is not True:
        raise ValueError('recovery API unavailable')
try:
    if action == 'prepare-standby':
        prepare_standby()
        outcome = 'succeeded'
    else:
        target = Path('/etc/systemd/system') / unit
        if action == 'deploy':
            if not target.exists():
                with target.open('x') as f:
                    f.write(definition)
            if target.read_text() != definition:
                raise ValueError('unit mismatch')
            ctl('daemon-reload')
        elif not target.exists() or target.read_text() != definition:
            raise ValueError('unit mismatch')
        ctl('start' if action == 'deploy' else action,unit)
        state = ctl('show',unit,'-p','ActiveState','--value').stdout.strip()
        outcome = 'succeeded' if state == ('inactive' if action == 'stop' else 'active') else 'failed'
except (OSError,ValueError,subprocess.SubprocessError,sqlite3.Error):
    outcome = 'failed'
tmp = result.with_suffix('.tmp')
tmp.write_text(f'X-Sharika-Job-Id: {job_id}\nX-Sharika-Job-Result: {outcome}\n')
os.replace(tmp,result)
PYPROBE

python3 -m py_compile "$release/metrics.py" "$release/probe.py"
rm -r -- "$release/__pycache__"
sh -n "$release/send.sh"
target=/opt/sharika-node/service-agent-v2
if [[ -d "$target" ]]; then
    diff -qr "$release" "$target" >/dev/null
else
    mv -T "$release" "$target"
fi
dir=/etc/systemd/system/$unit.d
install -d -m 0755 "$dir"
override="$dir/46-sharika-service-agent.conf"
candidate=$(mktemp "$dir/.agent.XXXXXXXX")
trap 'rm -f -- "$candidate"; rm -rf -- "$release"' EXIT
printf '%s\n' '[Service]' 'ExecStart=' 'ExecStart=/bin/sh /opt/sharika-node/service-agent-v2/send.sh' > "$candidate"
if [[ -e "$override" ]]; then
    cmp "$candidate" "$override"
    systemctl start "$unit"
else
    mv -T "$candidate" "$override"
    if ! systemctl daemon-reload || ! systemctl start "$unit"; then
        rm -f -- "$override"
        systemctl daemon-reload
        systemctl start "$unit"
        echo 'Service agent upgrade failed; previous heartbeat restored.' >&2
        exit 1
    fi
fi
echo 'Sharika service agent installed; heartbeat accepted.'

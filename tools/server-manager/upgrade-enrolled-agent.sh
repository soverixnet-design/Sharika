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
print('X-Sharika-Metrics: '+json.dumps(sample,separators=(',',':')))
PYMETRICS
cat >"$release/send.sh" <<'SEND'
#!/bin/sh
set -eu
umask 077
if ! /usr/bin/python3 /opt/sharika-node/service-agent-v1/metrics.py >/run/sharika-node/metrics; then
    : >/run/sharika-node/metrics
fi
set -- /usr/bin/curl -fsS --max-time 15 -X POST -H @/etc/sharika-node/heartbeat.header -H @/etc/sharika-node/setup.header -H @/run/sharika-node/metrics
result=/etc/sharika-node/probe-result
if [ -f "$result" ]; then set -- "$@" -H @"$result"; fi
"$@" https://sharika-admin-staging.soverixnet.workers.dev/api/v1/vps/heartbeat >/run/sharika-node/reply
/usr/bin/python3 /opt/sharika-node/service-agent-v1/probe.py
SEND
cat >"$release/probe.py" <<'PYPROBE'
import json, os, re, subprocess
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
if not re.fullmatch(r'[a-f0-9-]{36}',job_id) or action not in ('deploy','start','stop','restart'):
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
try:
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
except (OSError,ValueError,subprocess.SubprocessError):
    outcome = 'failed'
tmp = result.with_suffix('.tmp')
tmp.write_text(f'X-Sharika-Job-Id: {job_id}\nX-Sharika-Job-Result: {outcome}\n')
os.replace(tmp,result)
PYPROBE

python3 -m py_compile "$release/metrics.py" "$release/probe.py"
rm -r -- "$release/__pycache__"
sh -n "$release/send.sh"
target=/opt/sharika-node/service-agent-v1
if [[ -d "$target" ]]; then
    diff -qr "$release" "$target" >/dev/null
else
    mv -T "$release" "$target"
fi
dir=/etc/systemd/system/$unit.d
install -d -m 0755 "$dir"
override="$dir/45-sharika-service-agent.conf"
candidate=$(mktemp "$dir/.agent.XXXXXXXX")
trap 'rm -f -- "$candidate"; rm -rf -- "$release"' EXIT
printf '%s\n' '[Service]' 'ExecStart=' 'ExecStart=/bin/sh /opt/sharika-node/service-agent-v1/send.sh' > "$candidate"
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

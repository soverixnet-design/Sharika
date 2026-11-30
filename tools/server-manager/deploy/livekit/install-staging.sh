#!/bin/bash
# Prepare the enrolled VPS for two isolated test rooms. Run as root.
set -euo pipefail
umask 077
[[ $(id -u) == 0 ]]
. /etc/os-release
[[ "$ID" == ubuntu ]]
docker info >/dev/null
target=/etc/sharika-staging-voice
install -d -m 0700 "$target"
exec 9>"$target/install.lock"
flock -n 9
unit=sharika-staging-voice-v1
image=livekit/livekit-server@sha256:25cd902de7cacbd5f1f779f6a6ac1eae20ba8f56b0935934ce6b0ab80d1e3d20
if docker container inspect "$unit" >/dev/null 2>&1; then
  [[ "$(docker inspect -f '{{.Config.Image}}' "$unit")" == "$image" ]]
  [[ "$(docker inspect -f '{{index .Config.Labels "app.sharika.service"}}' "$unit")" == dual-voice-staging-v1 ]]
  [[ "$(docker inspect -f '{{.State.Running}}' "$unit")" == true ]]
  curl --fail --silent --max-time 4 http://127.0.0.1:17880/ >/dev/null
  echo "Existing staging voice service is healthy."
  exit 0
fi
available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
(( available >= 300*1024 )) || { echo "Insufficient available memory for the staging probe"; exit 1; }
# Published media ports are fixed; stop before installation if another service owns them.
for port in 17880 17881 17882; do
  [[ -z "$(ss -H -lntu "sport = :$port")" ]] || { echo "Staging port $port is occupied"; exit 1; }
done
addr=$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++)if($i=="src")print $(i+1)}')
python3 - "$target/config.json" "$addr" <<'PY'
import ipaddress,json,os,secrets,sys,tempfile
from pathlib import Path
path=Path(sys.argv[1]); addr=str(ipaddress.IPv4Address(sys.argv[2]))
if not path.exists():
    keys={app+'_'+secrets.token_hex(12):secrets.token_urlsafe(48) for app in ('sharika','fuvy')}
    config={'port':17880,'rtc':{'tcp_port':17881,'udp_port':17882,'node_ip':addr,'use_external_ip':False},
            'room':{'max_participants':4},'keys':keys}
    with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as f:
        json.dump(config,f)
    os.replace(f.name,path)
PY
chgrp 65532 "$target/config.json"
chmod 0640 "$target/config.json"
docker pull "$image" >/dev/null
docker run -d --name "$unit" --label app.sharika.service=dual-voice-staging-v1 \
  --user 65532:65532 --restart unless-stopped --memory 192m --memory-swap 192m --cpus 0.6 --pids-limit 96 \
  --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,size=8m \
  -p 127.0.0.1:17880:17880/tcp -p 17881:17881/tcp -p 17882:17882/udp \
  -v "$target/config.json:/etc/livekit/config.json:ro" "$image" --config /etc/livekit/config.json >/dev/null
if ! curl --fail --silent --max-time 5 --retry 14 --retry-delay 1 --retry-all-errors http://127.0.0.1:17880/ >/dev/null; then
  docker inspect -f 'voice exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' "$unit"
  docker logs "$unit" 2>&1 | grep -Eio "permission denied|out of memory|unknown (field|flag)|address already in use|cannot assign requested address|operation not permitted|read-only file system|error parsing config|no such file or directory" | sort -u || true
  docker rm -f "$unit" >/dev/null
  echo "Staging voice health check failed; removed the new container." >&2
  exit 1
fi
echo "Staging voice signaling is healthy on localhost:17880."

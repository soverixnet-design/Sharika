"""Render a staging Caddy gateway from a trusted node map and the admin VPS inventory."""
import argparse
import json
import re
from pathlib import Path

FALLBACK = {
    "api": "sharika-api-staging.soverixnet.workers.dev",
    "games": "sharika-games-web-staging.soverixnet.workers.dev",
}
SERVICES = {"API": ("api",), "Games": ("games",), "Voice": ("voice",),
            "Multiple": ("api", "games", "voice")}
LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")

def hostname(value):
    if not isinstance(value, str) or len(value) > 253 or not all(
            LABEL.fullmatch(label) for label in value.split(".")):
        raise ValueError("Expected a TLS hostname")
    return value

def render(inventory, config):
    # Ownership of a heartbeat key alone must never authorize receipt of member tokens.
    trusted = config["trusted_nodes"]
    listeners = {k: hostname(config["listeners"][k]) for k in ("api", "games", "voice")}
    if len(set(listeners.values())) != 3:
        raise ValueError("Use distinct gateway names")
    pools = {k: set() for k in listeners}
    zone = hostname(config["node_zone"]) if config.get("node_zone") else None
    for server in inventory["servers"]:
        allowed = trusted.get(server["address"], {})
        if zone and not allowed and server["address"].endswith("." + zone):
            label = server["address"][:-(len(zone)+1)]
            if LABEL.fullmatch(label):
                allowed = {role: role+"-"+label+"."+zone for role in listeners}
        for role in SERVICES.get(server["service"], ()):
            if role in allowed:
                pools[role].add(hostname(allowed[role]))
    # Health checks run on each real service. A lost heartbeat alone must not drop a live room.
    for role, upstream in FALLBACK.items():
        pools[role].add(upstream)
    if config.get("existing_voice_host"):
        pools["voice"].add(hostname(config["existing_voice_host"]))
    if not pools["voice"]:
        raise ValueError("Voice needs an existing member of the shared LiveKit cluster")
    blocks = []
    for role, hosts in pools.items():
        if set(listeners.values()) & hosts:
            raise ValueError("Gateway cannot proxy to itself")
        upstreams = " ".join("https://" + h for h in sorted(hosts))
        health = "/" if role == "voice" else "/health"
        blocks.append(f"""{listeners[role]} {{
    reverse_proxy {upstreams} {{
        lb_policy least_conn
        lb_retries 0
        health_uri {health}
        health_headers {{
            Host {{http.reverse_proxy.active.target_upstream}}
        }}
        health_interval 10s
        health_timeout 3s
        fail_duration 15s
        header_up Host {{upstream_hostport}}
        stream_close_delay 5m
    }}
}}""")
    return "\n\n".join(blocks) + "\n"

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", type=Path)
    parser.add_argument("config", type=Path)
    args = parser.parse_args()
    print(render(json.loads(args.inventory.read_text()), json.loads(args.config.read_text())), end="")

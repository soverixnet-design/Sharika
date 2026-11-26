"""Generate a staging LiveKit configuration for a standalone node or a shared cluster."""
import argparse
import json
import os
from pathlib import Path
import secrets

# JSON is valid YAML and keeps credentials safely quoted.
def generate(path, cluster=None):
    key = "sharika_" + secrets.token_hex(12)
    config = {
        "port": 7880,
        "bind_addresses": ["127.0.0.1"],
        "rtc": {"tcp_port": 7881, "udp_port": 7882, "use_external_ip": True},
        "keys": {key: secrets.token_urlsafe(48)},
    }
    if cluster is not None:
        # Load shared secrets from an operator-owned private file, never from CLI arguments.
        settings = json.loads(cluster.read_text())
        keys = settings["keys"]
        redis = settings["redis"]
        if not isinstance(keys, dict) or not keys or not all(
                isinstance(k, str) and k and isinstance(v, str) and len(v) >= 32 for k,v in keys.items()):
            raise ValueError("Invalid cluster API keys")
        if not isinstance(redis, dict) or not redis.get("address"):
            raise ValueError("Shared Redis address required")
        config.update(keys=keys, redis=redis)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
        json.dump(config, output, indent=2)
        output.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, help="New private configuration file")
    parser.add_argument("--cluster", type=Path, help="Private JSON file containing shared keys and Redis settings")
    args = parser.parse_args()
    try:
        generate(args.path, args.cluster)
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Created private LiveKit configuration at {args.path}.")


if __name__ == "__main__":
    main()

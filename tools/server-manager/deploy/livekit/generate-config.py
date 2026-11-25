"""Generate a fresh single-node staging LiveKit configuration."""
import argparse
import json
import os
from pathlib import Path
import secrets

# JSON is valid YAML and keeps credentials safely quoted.
def generate(path):
    key = "sharika_" + secrets.token_hex(12)
    config = {
        "port": 7880,
        "bind_addresses": ["127.0.0.1"],
        "rtc": {"tcp_port": 7881, "udp_port": 7882, "use_external_ip": True},
        "keys": {key: secrets.token_urlsafe(48)},
    }
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
        json.dump(config, output, indent=2)
        output.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, help="New private configuration file")
    args = parser.parse_args()
    try:
        generate(args.path)
    except OSError as error:
        parser.exit(1, f"{error}\n")
    print(f"Created private LiveKit configuration at {args.path}.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Export three named Sharika D1 databases without modifying remote data."""
import json
import os
import pathlib
import subprocess
import tempfile

ACCOUNT = os.environ["CLOUDFLARE_ACCOUNT_ID"]
DATABASES = {
    "sharika-production": "44425c0a-c691-4e39-a11a-a6e29089d1a3",
    "sharika-staging": "b2c62252-12a5-4740-90c7-01a536d9a39a",
    "sharika-play-virtual": "5b151101-1ac0-4b13-ab8e-e41cb06014fa",
}
out = pathlib.Path("backup")
out.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
    for name, database_id in DATABASES.items():
        config = pathlib.Path(temp) / f"{name}.json"
        config.write_text(json.dumps({
            "name": "sharika-backup-export",
            "account_id": ACCOUNT,
            "d1_databases": [{
                "binding": "DB", "database_name": name,
                "database_id": database_id
            }]
        }))
        target = out / f"{name}.sql"
        subprocess.run([
            "npx", "wrangler", "d1", "export", name,
            "--remote", "--config", str(config),
            "--output", str(target)
        ], check=True)
        if not target.is_file() or target.stat().st_size == 0:
            raise RuntimeError(f"Empty export: {name}")
        print(f"Exported {name}: {target.stat().st_size} bytes")

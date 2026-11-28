#!/usr/bin/env python3
"""Upload gzip-compressed D1 SQL exports to B2, download each copy and rehearse a SQLite restore."""
import datetime
import gzip
import hashlib
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path
import boto3
from botocore.config import Config

endpoint = os.environ["B2_ENDPOINT"].rstrip("/")
bucket = os.environ["B2_BUCKET"]
s3 = boto3.client(
    "s3", endpoint_url=endpoint,
    aws_access_key_id=os.environ["B2_KEY_ID"],
    aws_secret_access_key=os.environ["B2_APPLICATION_KEY"],
    config=Config(signature_version="s3v4", retries={"max_attempts": 4}),
)
day = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H-%M-%SZ")
files = sorted(Path("backup").glob("*.sql"))
if len(files) != 3:
    raise RuntimeError(f"Expected three D1 exports; found {len(files)}")
for source in files:
    payload = gzip.compress(source.read_bytes(), compresslevel=9)
    sha = hashlib.sha256(payload).hexdigest()
    key = f"sharika/d1/{day}/{source.name}.gz"
    s3.put_object(
        Bucket=bucket, Key=key, Body=payload,
        ContentType="application/gzip",
        Metadata={"sha256": sha, "database": source.stem},
    )
    head = s3.head_object(Bucket=bucket, Key=key)
    if int(head["ContentLength"]) != len(payload) or head["Metadata"].get("sha256") != sha:
        raise RuntimeError(f"Remote upload metadata mismatch: {key}")
    with closing(s3.get_object(Bucket=bucket, Key=key)["Body"]) as stream:
        restored_bytes = stream.read()
    if hashlib.sha256(restored_bytes).hexdigest() != sha:
        raise RuntimeError(f"Downloaded backup checksum mismatch: {key}")
    with tempfile.TemporaryDirectory() as directory:
        with closing(sqlite3.connect(Path(directory) / "restore.sqlite")) as restored:
            restored.executescript(gzip.decompress(restored_bytes).decode("utf-8"))
            if restored.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise RuntimeError(f"Restored database failed SQLite integrity check: {key}")
            if not restored.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' LIMIT 1").fetchone():
                raise RuntimeError(f"No application tables in restored backup: {key}")
    print(f"Verified download and isolated SQLite restore: {key} ({len(payload)} bytes)")

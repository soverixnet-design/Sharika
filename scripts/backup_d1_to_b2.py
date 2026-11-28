#!/usr/bin/env python3
"""Upload gzip-compressed D1 SQL exports to B2, verify remote SHA256 metadata."""
import datetime
import gzip
import hashlib
import os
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
    print(f"Verified uploaded object: {key} ({len(payload)} bytes)")

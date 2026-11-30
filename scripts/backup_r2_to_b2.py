"""Copy Sharika media into immutable B2 objects and publish a snapshot manifest."""
import datetime
import hashlib
import json
import os
import tempfile
from contextlib import closing

import boto3
from botocore.exceptions import ClientError

source = boto3.client("s3", endpoint_url="https://" + os.environ["CLOUDFLARE_ACCOUNT_ID"] + ".r2.cloudflarestorage.com",
                      aws_access_key_id=os.environ["R2_BACKUP_KEY_ID"], aws_secret_access_key=os.environ["R2_BACKUP_KEY_SECRET"], region_name="auto")
target = boto3.client("s3", endpoint_url=os.environ["B2_ENDPOINT"],
                      aws_access_key_id=os.environ["B2_KEY_ID"], aws_secret_access_key=os.environ["B2_APPLICATION_KEY"])
destination = os.environ["B2_BUCKET"]
run_id = os.environ["GITHUB_RUN_ID"] + "-" + os.environ["GITHUB_RUN_ATTEMPT"]

def verify_remote(key, expected):
    with closing(target.get_object(Bucket=destination, Key=key)["Body"]) as body:
        actual = hashlib.file_digest(body, "sha256").hexdigest()
    if actual != expected:
        raise ValueError("B2 media checksum mismatch")

for bucket in ("sharika-production-media", "sharika-staging-media", "sharika-play-virtual-media"):
    entries = []
    for page in source.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        for item in page.get("Contents", []):
            response = source.get_object(Bucket=bucket, Key=item["Key"], IfMatch=item["ETag"])
            with closing(response["Body"]) as body, tempfile.TemporaryFile() as tmp:
                for chunk in body.iter_chunks(1024 * 1024):
                    tmp.write(chunk)
                if tmp.tell() != item["Size"]:
                    raise ValueError("Incomplete media download")
                tmp.seek(0)
                digest = hashlib.file_digest(tmp, "sha256").hexdigest()
                key = "sharika/media/objects/" + digest
                try:
                    head = target.head_object(Bucket=destination, Key=key)
                except ClientError as error:
                    if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                        raise
                    tmp.seek(0)
                    target.upload_fileobj(tmp, destination, key, ExtraArgs={"Metadata": {"sha256": digest}})
                    verify_remote(key, digest)
                else:
                    if head["ContentLength"] != item["Size"] or head["Metadata"].get("sha256") != digest:
                        raise ValueError("Existing media backup failed validation")
                entries.append({"key": item["Key"], "sha256": digest, "bytes": item["Size"],
                                "content_type": response.get("ContentType"), "metadata": response.get("Metadata", {}),
                                "cache_control": response.get("CacheControl"), "content_encoding": response.get("ContentEncoding")})
    manifest = json.dumps({"bucket": bucket, "objects": entries,
                           "completed_at": datetime.datetime.now(datetime.timezone.utc).isoformat()}).encode()
    key = f"sharika/media/manifests/{run_id}/{bucket}.json"
    target.put_object(Bucket=destination, Key=key, Body=manifest, ContentType="application/json")
    verify_remote(key, hashlib.sha256(manifest).hexdigest())
    print(f"Verified {len(entries)} media entries for {bucket}")

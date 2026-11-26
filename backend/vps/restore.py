"""Build an isolated recovery directory from a D1 SQL export and matching R2 studio mirror."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import shutil
import tempfile

TYPES = {"png":"image/png","jpg":"image/jpeg","webp":"image/webp","mp4":"video/mp4",
         "webm":"video/webm","mp3":"audio/mpeg","m4a":"audio/mp4","ogg":"audio/ogg"}

def restore(dump, studio, destination):
    # Own the destination exclusively; never replace a running server's data.
    destination.mkdir(mode=0o700)
    try:
        with tempfile.TemporaryDirectory(dir=destination) as work:
            data = Path(work) / "data"
            objects = data / "media" / "studio"
            objects.mkdir(parents=True)
            db = sqlite3.connect(data / "staging.sqlite")
            try:
                db.executescript(dump.read_text())
                db.execute("SELECT auth_uid, coins FROM sharika_users LIMIT 0")
                db.execute("SELECT id FROM sharika_wallet_ledger LIMIT 0")
                if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or db.execute("PRAGMA foreign_key_check").fetchone():
                    raise ValueError("Database integrity check failed")
            finally:
                db.close()
            for src in studio.iterdir():
                if not src.is_file() or src.is_symlink() or not re.fullmatch(r"[0-9a-f-]{36}\.[a-z0-9]+", src.name):
                    raise ValueError("Unexpected file in studio mirror")
                mime = TYPES[src.suffix[1:]]
                obj = objects / src.name
                obj.mkdir()
                body = obj / "body"
                shutil.copyfile(src, body)
                with body.open("rb") as f:
                    etag = hashlib.file_digest(f, "sha256").hexdigest()
                (obj / "metadata.json").write_text(json.dumps({"size":body.stat().st_size,
                    "httpEtag":'"'+etag+'"',"httpMetadata":{"contentType":mime}}))
            data.rename(destination / "data")
    except BaseException:
        destination.rmdir()
        raise

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dump", "studio", "destination"):
        parser.add_argument(name,type=Path)
    args = parser.parse_args()
    restore(args.dump,args.studio,args.destination)

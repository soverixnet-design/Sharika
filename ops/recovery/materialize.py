"""Build a fresh SQLite database from a D1 SQL export and verify its contents."""
import argparse
import sqlite3
from pathlib import Path


def materialize(source, target, tables):
    if target.exists():
        raise ValueError("Restore requires a new database")
    with sqlite3.connect(target) as db:
        db.executescript(source.read_text())
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Foreign key check failed")
        found = {row[0] for row in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )}
        if missing := set(tables) - found:
            raise ValueError(f"Missing expected tables: {sorted(missing)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("tables", nargs="+")
    args = parser.parse_args()
    materialize(args.source, args.target, args.tables)

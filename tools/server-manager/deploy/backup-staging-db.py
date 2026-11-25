"""Copy a local Sharika SQLite database to a new verified backup file."""
import argparse
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile


def backup(source, destination):
    source = source.resolve(strict=True)
    if not source.is_file():
        raise ValueError("The source must be a SQLite database file.")
    if destination.exists() or destination.is_symlink():
        raise FileExistsError(f"Backup destination already exists: {destination}")

    # A private temporary directory keeps incomplete snapshots out of the
    # backup inventory. Create it on the destination filesystem for os.link.
    with tempfile.TemporaryDirectory(dir=destination.parent) as directory:
        pending = Path(directory) / "snapshot.sqlite"
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as original:
            with closing(sqlite3.connect(pending)) as snapshot:
                # SQLite's backup API reads committed transactions, including WAL data.
                original.backup(snapshot)
                if snapshot.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("SQLite integrity check failed.")
                if snapshot.execute("PRAGMA foreign_key_check").fetchone():
                    raise ValueError("SQLite foreign key check failed.")
                snapshot.execute("PRAGMA journal_mode=DELETE")
        pending.chmod(0o600)
        with pending.open("rb") as file:
            os.fsync(file.fileno())
        # Publish without replacing a file created by a concurrent backup.
        os.link(pending, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Existing local SQLite database")
    parser.add_argument("destination", type=Path, help="New backup or restore file")
    arguments = parser.parse_args()
    try:
        backup(arguments.source, arguments.destination)
    except (OSError, ValueError, sqlite3.Error) as error:
        parser.exit(1, f"{error}\n")
    print(f"Verified SQLite snapshot saved to {arguments.destination}.")


if __name__ == "__main__":
    main()

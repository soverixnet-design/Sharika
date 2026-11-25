"""Create a new local Sharika staging database from the checked-in D1 schema."""
import argparse
import os
from pathlib import Path
import sqlite3
import tempfile


def create_database(destination, migrations):
    if destination.exists():
        raise FileExistsError(f"Database already exists: {destination}")
    if not migrations:
        raise ValueError("No staging migrations were found.")

    with tempfile.TemporaryDirectory(dir=destination.parent) as directory:
        pending = Path(directory) / "staging.sqlite"
        connection = sqlite3.connect(pending)
        try:
            for migration in migrations:
                try:
                    connection.executescript(migration.read_text(encoding="utf-8"))
                except sqlite3.Error as error:
                    raise RuntimeError(f"Migration {migration.name} failed: {error}") from error
            checks = connection.execute("PRAGMA integrity_check").fetchall()
            if checks != [("ok",)]:
                raise RuntimeError("SQLite reported a failed database integrity check.")
            if connection.execute("PRAGMA foreign_key_check").fetchone():
                raise RuntimeError("SQLite reported a foreign key violation.")
            connection.commit()
        finally:
            connection.close()

        # Publish atomically without replacing an existing database.
        pending.chmod(0o600)
        os.link(pending, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New SQLite database file")
    arguments = parser.parse_args()
    migration_dir = Path(__file__).resolve().parents[3] / "cloudflare" / "migrations"
    migrations = sorted(migration_dir.glob("*.sql"))
    try:
        create_database(arguments.destination, migrations)
    except (OSError, ValueError, RuntimeError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Created {arguments.destination} using {len(migrations)} staging migrations.")


if __name__ == "__main__":
    main()

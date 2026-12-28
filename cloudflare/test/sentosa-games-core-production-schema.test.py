"""Validate the empty Production D1 schema used by the Monkey Greedy wallet service."""
from pathlib import Path
import sqlite3

root=Path(__file__).resolve().parents[1]
sql=(root/'migrations'/'production-games'/'0001_sentosa_games_core_schema.sql').read_text()
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
db.executescript(sql)
tables=db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()
indexes=db.execute("SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").fetchall()
triggers=db.execute("SELECT name FROM sqlite_master WHERE type='trigger'").fetchall()
assert len(tables)==56, f'expected 56 isolated game-session tables, got {len(tables)}'
assert len(indexes)==41, f'expected 41 game-session indexes, got {len(indexes)}'
assert len(triggers)==15, f'expected 15 game-session triggers, got {len(triggers)}'
for (table,) in tables:
    count=db.execute('SELECT COUNT(*) FROM "'+table.replace('"','""')+'"').fetchone()[0]
    assert count==0, f'Production schema fixture unexpectedly seeded rows in {table}'
print('Production game-session schema validated: 56 empty tables, 41 indexes, 15 triggers; no staging data imported')

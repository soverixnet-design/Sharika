"""Check the real Flags catalog without touching staging or Play balances."""
from pathlib import Path
import sqlite3

repo = Path(__file__).resolve().parents[2]
db = sqlite3.connect(':memory:')
# Integration metadata is provisioned outside the historical migration chain in D1.
# Provide its minimal shape so additive registry migrations can be exercised offline.
db.execute("""CREATE TABLE sharika_game_integrations(
 game_slug TEXT PRIMARY KEY, launch_path TEXT NOT NULL DEFAULT '',
 multiplayer INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 0,
 wallet_mode TEXT NOT NULL DEFAULT 'sharika-coins')""")
for migration in sorted((repo / 'cloudflare' / 'migrations').glob('*.sql')):
    db.executescript(migration.read_text(encoding='utf-8'))

flags = db.execute("SELECT name,emoji,price_coins,tab,active FROM sharika_gifts WHERE gift_group='flag'").fetchall()
assert len(flags) == 249, f'Expected 249 country/territory flags; got {len(flags)}'
assert len({name for name,*_ in flags}) == len(flags)
assert all(price == 100 and tab == 0 and active == 1 for _,_,price,tab,active in flags)
assert db.execute("SELECT emoji FROM sharika_gifts WHERE name='Bangladesh Flag'").fetchone() == ('🇧🇩',)
assert db.execute("SELECT emoji FROM sharika_gifts WHERE name='Germany Flag'").fetchone() == ('🇩🇪',)
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM sharika_users").fetchone()[0] == 0
# Historical tab constraints are left untouched; gift_group handles new tabs.
try:
    db.execute("INSERT INTO sharika_gifts(name,tab,price_coins,gift_group) VALUES('Invalid',3,10,'flag')")
    raise AssertionError('Historical gift tab check unexpectedly relaxed')
except sqlite3.IntegrityError:
    pass
print(f'Country flag gift collection: {len(flags)} active gifts, no wallet changes')

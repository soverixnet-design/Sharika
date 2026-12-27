"""Registry reconciliation migration: safe metadata sync, no auto-activation."""
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_game_catalog(id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE sharika_game_integrations(
 game_slug TEXT PRIMARY KEY, launch_path TEXT NOT NULL, multiplayer INTEGER NOT NULL,
 enabled INTEGER NOT NULL, wallet_mode TEXT NOT NULL
);
CREATE TABLE sharika_center_publishing(id TEXT NOT NULL, kind TEXT NOT NULL, published INTEGER NOT NULL,
 PRIMARY KEY(id,kind));
""")
games = [
 ("star-ludo-1",1,1,"sharika-coins"),
 ("star-ludo-2",1,1,"sharika-coins"),
 ("star-ludo-3",1,1,"sharika-coins"),
 ("star-domino-1",1,1,"sharika-coins"),
 ("star-domino-2",1,1,"sharika-coins"),
 ("star-domino-3",1,1,"sharika-coins"),
 ("star-jackaroo-1",1,1,"sharika-coins"),
 ("star-jackaroo-2",1,1,"sharika-coins"),
 ("star-jackaroo-3",1,1,"sharika-coins"),
 ("star-royal-1",0,1,"sharika-coins"),
 ("star-777",0,1,"sharika-coins"),
 ("arabnations",0,1,"sharika-coins"),
 ("mrmar",0,1,"sharika-coins"),
 ("star-box",0,1,"sharika-coins"),
 ("disabled-game",0,0,"sharika-coins"),
]
for slug,multi,enabled,wallet in games:
 db.execute("INSERT INTO sharika_game_catalog(id,enabled) VALUES(?,?)",(slug,0 if slug=="disabled-game" else 1))
 db.execute("INSERT INTO sharika_game_integrations VALUES(?,?,?,?,?)",
            (slug,f"/games/{slug}/index.html",multi,enabled,wallet))
 db.execute("INSERT INTO sharika_center_publishing VALUES(?,?,?)",(slug,"game",0 if slug=="disabled-game" else 1))

# Run the real base migration first so foreign keys and registry defaults match D1.
base = (root/"migrations"/"0150_game_license_registry.sql").read_text()
db.executescript(base)
migration = (root/"migrations"/"0151_game_license_registry_reconcile.sql").read_text()
db.executescript(migration)
products = {r[0]:r[1:] for r in db.execute(
 "SELECT game_id,launch_path,wallet_mode,adapter_key,adapter_state,license_enforced FROM sharika_game_license_products")}
for slug in ("star-ludo-1","star-ludo-2","star-ludo-3","star-domino-1","star-domino-2","star-domino-3","star-jackaroo-1","star-jackaroo-2","star-jackaroo-3"):
 assert products[slug][0]==f"/games/{slug}/index.html"
 assert products[slug][1]=="none", (slug,products[slug])
 assert products[slug][2]=="sharika-free-multiplayer-v1"
 assert products[slug][3]=="ready_for_qa"
for slug in ("star-royal-1","star-777","arabnations"):
 assert products[slug][1]=="sharika-coins"
 assert products[slug][2]=="sharika-hosted-wallet-v1"
 assert products[slug][3]=="ready_for_qa"
# Mr Mar and Star Box remain blocked from auto-readiness; disabled integration remains pending.
assert products["mrmar"][3]=="pending_adapter"
assert products["star-box"][3]=="pending_adapter"
assert products["disabled-game"][3]=="pending_adapter"
assert all(row[4]==0 for row in products.values()), products
assert db.execute("SELECT COUNT(*) FROM sharika_game_licenses WHERE status='active'").fetchone()[0]==0
# Idempotent rerun.
db.executescript(migration)
assert db.execute("SELECT COUNT(*) FROM sharika_game_license_products").fetchone()[0]==len(games)
print("Registry reconciliation: metadata sync, free-mode policy, allowlisted adapters, no auto-activation and idempotency verified")

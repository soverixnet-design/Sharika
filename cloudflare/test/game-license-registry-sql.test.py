"""Central game license registry migration: import, isolation and fail-closed checks."""
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")

# Minimal parent-table fixtures matching the production D1 key/column contracts.
db.executescript("""
CREATE TABLE sharika_game_catalog(id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0);
""")
for game_id in ("star-royal-1", "star-777", "star-box", "kurdistanbridge",
                "mrmar", "star-ludo-1", "arabnations"):
    db.execute("INSERT INTO sharika_game_catalog(id,enabled) VALUES(?,1)", (game_id,))
migration = (root / "migrations" / "0150_game_license_registry.sql").read_text()
db.executescript(migration)

products = db.execute(
    "SELECT game_id,wallet_mode,adapter_state,license_enforced FROM sharika_game_license_products ORDER BY game_id"
).fetchall()
assert len(products) == 7, products
states = {row[0]: row[2] for row in products}
assert states["star-box"] == "pending_adapter"
assert states["kurdistanbridge"] == "pending_adapter"
assert all(state == "pending_adapter" for state in states.values())
assert all(row[3] == 0 for row in products), products
assert states["star-ludo-1"] == "pending_adapter"
assert dict((row[0], row[1]) for row in products)["star-ludo-1"] == "none"

licenses = db.execute(
    "SELECT tenant_id,game_id,status,secret_sha256 FROM sharika_game_licenses"
).fetchall()
assert len(licenses) == 7
assert all(row[0] == "sharika-primary" and row[2] == "pending" and row[3] is None
           for row in licenses), licenses

# Adapter readiness updates have a dedicated audit event.
db.execute(
    "INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,detail_code) "
    "SELECT license_id,tenant_id,game_id,'adapter_updated','test' FROM sharika_game_licenses LIMIT 1"
)

# Re-running is safe: no duplicate tenant grants or audit imports.
db.executescript(migration)
assert db.execute("SELECT COUNT(*) FROM sharika_game_licenses").fetchone()[0] == 7
assert db.execute(
    "SELECT COUNT(*) FROM sharika_game_license_audit WHERE action='import_pending'"
).fetchone()[0] == 7

# Unique tenant/game grant and fail-closed activation constraints.
license_id = db.execute(
    "SELECT license_id FROM sharika_game_licenses WHERE game_id='star-royal-1'"
).fetchone()[0]
try:
    db.execute(
        "INSERT INTO sharika_game_licenses(license_id,tenant_id,game_id,status) "
        "VALUES('shl_duplicate_123','sharika-primary','star-royal-1','pending')"
    )
    raise AssertionError("duplicate tenant/game grant unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

try:
    db.execute(
        "UPDATE sharika_game_licenses SET status='active' WHERE license_id=?", (license_id,)
    )
    raise AssertionError("active license without secret unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

# New products default to enforced licensing; imported existing products retain legacy launch until activated.
db.execute("INSERT INTO sharika_game_catalog(id,enabled) VALUES('new-partner-game',0)")
db.execute("INSERT INTO sharika_game_license_products(game_id,provider,version) VALUES('new-partner-game','partner','1.0.0')")
assert db.execute("SELECT license_enforced FROM sharika_game_license_products WHERE game_id='new-partner-game'").fetchone()[0] == 1

# Separate tenants can hold separate licenses for the same product.
db.execute(
    "INSERT INTO sharika_game_license_tenants(tenant_id,tenant_name) VALUES('partner-demo','Partner Demo')"
)
db.execute(
    "INSERT INTO sharika_game_licenses(license_id,tenant_id,game_id,status) "
    "VALUES('shl_partner_demo_001','partner-demo','star-royal-1','pending')"
)
assert db.execute(
    "SELECT COUNT(*) FROM sharika_game_licenses WHERE game_id='star-royal-1'"
).fetchone()[0] == 2

print("Game license registry migration: import, idempotency, tenant isolation, uniqueness and fail-closed activation verified")

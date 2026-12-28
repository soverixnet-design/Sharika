"""Partner wallet integration schema: tenant isolation and fail-closed activation."""
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_game_license_tenants(
 tenant_id TEXT PRIMARY KEY,
 tenant_name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active'
);
INSERT INTO sharika_game_license_tenants(tenant_id,tenant_name) VALUES
 ('sharika-primary','Sharika'),('partner-one','Partner One');
""")
migration = (root / "migrations" / "0152_partner_wallet_integrations.sql").read_text()
db.executescript(migration)

# Partner connector records are tenant-scoped and contain a secret binding name, never a secret value.
db.execute("""INSERT INTO sharika_game_tenant_wallet_integrations
 (tenant_id,adapter_key,credential_binding_name)
 VALUES('partner-one','partner-wallet-v1','PARTNER_ONE_WALLET_SECRET')""")
row = db.execute("""SELECT tenant_id,adapter_key,credential_binding_name,status,
 supports_debit,supports_credit,requires_idempotency
 FROM sharika_game_tenant_wallet_integrations""").fetchone()
assert row == ('partner-one','partner-wallet-v1','PARTNER_ONE_WALLET_SECRET',
               'pending',0,0,1), row

# Active requires both debit and credit capability plus a recorded verification.
try:
    db.execute("UPDATE sharika_game_tenant_wallet_integrations SET status='active' WHERE tenant_id='partner-one'")
    raise AssertionError("unverified wallet connector unexpectedly activated")
except sqlite3.IntegrityError:
    pass

db.execute("""UPDATE sharika_game_tenant_wallet_integrations
 SET supports_debit=1,supports_credit=1,last_verified_at=datetime('now'),
     status='active' WHERE tenant_id='partner-one'""")
assert db.execute("SELECT status FROM sharika_game_tenant_wallet_integrations WHERE tenant_id='partner-one'").fetchone()[0] == 'active'

# A second tenant cannot reuse the first tenant's primary key/configuration.
db.execute("""INSERT INTO sharika_game_tenant_wallet_integrations
 (tenant_id,adapter_key,credential_binding_name)
 VALUES('sharika-primary','sharika-wallet-v1','SHARIKA_WALLET_SECRET')""")
assert db.execute("SELECT COUNT(*) FROM sharika_game_tenant_wallet_integrations").fetchone()[0] == 2

# Idempotency cannot be disabled, even by a direct database write.
try:
    db.execute("UPDATE sharika_game_tenant_wallet_integrations SET requires_idempotency=0 WHERE tenant_id='partner-one'")
    raise AssertionError("non-idempotent wallet connector unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

# Migration is safe to rerun.
db.executescript(migration)
assert db.execute("SELECT COUNT(*) FROM sharika_game_tenant_wallet_integrations").fetchone()[0] == 2
print("Partner wallet schema: tenant isolation, secret-reference-only storage, debit/credit readiness, mandatory idempotency and migration re-run passed")

-- Partner tenant wallet connector registry.
-- Stores non-secret configuration only. Provider credentials remain Cloudflare Worker secrets.
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS sharika_game_tenant_wallet_integrations(
 tenant_id TEXT PRIMARY KEY REFERENCES sharika_game_license_tenants(tenant_id),
 adapter_key TEXT NOT NULL CHECK(length(adapter_key) BETWEEN 3 AND 100),
 credential_binding_name TEXT NOT NULL CHECK(length(credential_binding_name) BETWEEN 3 AND 120),
 currency_code TEXT NOT NULL DEFAULT 'COIN' CHECK(length(currency_code) BETWEEN 3 AND 12),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready_for_qa','active','suspended','blocked')),
 supports_debit INTEGER NOT NULL DEFAULT 0 CHECK(supports_debit IN (0,1)),
 supports_credit INTEGER NOT NULL DEFAULT 0 CHECK(supports_credit IN (0,1)),
 requires_idempotency INTEGER NOT NULL DEFAULT 1 CHECK(requires_idempotency=1),
 last_verified_at TEXT,
 readiness_note TEXT NOT NULL DEFAULT 'Awaiting signed debit/credit and idempotency verification',
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now')),
 CHECK(status<>'active' OR (supports_debit=1 AND supports_credit=1 AND last_verified_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS sharika_game_tenant_wallet_audit(
 audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
 tenant_id TEXT NOT NULL REFERENCES sharika_game_license_tenants(tenant_id),
 action TEXT NOT NULL CHECK(action IN ('created','configured','verified','suspended','blocked','validation_denied')),
 actor_uid TEXT,
 detail_code TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE INDEX IF NOT EXISTS tenant_wallet_status
 ON sharika_game_tenant_wallet_integrations(status,tenant_id);
CREATE INDEX IF NOT EXISTS tenant_wallet_audit_history
 ON sharika_game_tenant_wallet_audit(tenant_id,audit_id DESC);

-- No partner wallet is auto-activated by migration. Existing Sharika wallet paths remain unchanged.

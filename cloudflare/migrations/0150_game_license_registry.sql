-- Central tenant-aware Game License Registry.
-- Additive only. Existing game catalog, publishing, integrations and wallet data are untouched.
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS sharika_game_license_tenants(
 tenant_id TEXT PRIMARY KEY CHECK(length(tenant_id) BETWEEN 3 AND 80),
 tenant_name TEXT NOT NULL CHECK(length(tenant_name) BETWEEN 1 AND 120),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE TABLE IF NOT EXISTS sharika_game_license_products(
 game_id TEXT PRIMARY KEY REFERENCES sharika_game_catalog(id),
 provider TEXT NOT NULL DEFAULT 'sharika' CHECK(length(provider) BETWEEN 1 AND 80),
 version TEXT NOT NULL DEFAULT '1.0.0' CHECK(length(version) BETWEEN 1 AND 40),
 launch_path TEXT,
 adapter_key TEXT,
 wallet_mode TEXT NOT NULL DEFAULT 'pending' CHECK(wallet_mode IN ('none','sharika-coins','external','pending')),
 adapter_state TEXT NOT NULL DEFAULT 'pending_adapter'
   CHECK(adapter_state IN ('pending_adapter','ready_for_qa','active','blocked')),
 readiness_note TEXT NOT NULL DEFAULT 'Awaiting adapter and runtime verification',
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE TABLE IF NOT EXISTS sharika_game_licenses(
 license_id TEXT PRIMARY KEY CHECK(length(license_id) BETWEEN 12 AND 80),
 tenant_id TEXT NOT NULL REFERENCES sharika_game_license_tenants(tenant_id),
 game_id TEXT NOT NULL REFERENCES sharika_game_license_products(game_id),
 secret_sha256 TEXT CHECK(secret_sha256 IS NULL OR length(secret_sha256)=64),
 status TEXT NOT NULL DEFAULT 'pending'
   CHECK(status IN ('pending','active','suspended','revoked','expired')),
 issued_at TEXT NOT NULL DEFAULT(datetime('now')),
 expires_at TEXT,
 activated_at TEXT,
 revoked_at TEXT,
 created_by TEXT,
 updated_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(tenant_id,game_id),
 CHECK(status<>'active' OR (secret_sha256 IS NOT NULL AND activated_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS sharika_game_license_audit(
 audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
 license_id TEXT NOT NULL REFERENCES sharika_game_licenses(license_id),
 tenant_id TEXT NOT NULL,
 game_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN
  ('import_pending','secret_issued','activated','rotated','suspended','revoked','expired','validation_denied')),
 actor_uid TEXT,
 detail_code TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE INDEX IF NOT EXISTS game_license_tenant_status
 ON sharika_game_licenses(tenant_id,status,game_id);
CREATE INDEX IF NOT EXISTS game_license_game_status
 ON sharika_game_licenses(game_id,status,tenant_id);
CREATE INDEX IF NOT EXISTS game_license_audit_history
 ON sharika_game_license_audit(license_id,audit_id DESC);

-- Sharika is the first tenant. Other companies are added through the super-admin workflow.
INSERT OR IGNORE INTO sharika_game_license_tenants(tenant_id,tenant_name,status)
 VALUES('sharika-primary','Sharika','active');

-- Import every currently registered game, but do not infer adapter readiness from
-- catalogue enabled/published flags. Those flags have historically been inconsistent.
INSERT OR IGNORE INTO sharika_game_license_products
 (game_id,provider,version,launch_path,adapter_key,wallet_mode,adapter_state,readiness_note)
SELECT c.id,'sharika','1.0.0',i.launch_path,
       CASE WHEN i.game_slug IS NOT NULL THEN 'sharika:'||c.id ELSE NULL END,
       CASE
         WHEN c.id GLOB 'star-ludo-[1-3]' OR c.id GLOB 'star-domino-[1-3]' OR c.id GLOB 'star-jackaroo-[1-3]' THEN 'none'
         WHEN i.wallet_mode IN ('none','sharika-coins') THEN i.wallet_mode
         ELSE 'pending'
       END,
       CASE WHEN i.game_slug IS NOT NULL AND i.enabled=1
                  AND i.launch_path='/games/'||c.id||'/index.html'
            THEN 'ready_for_qa' ELSE 'pending_adapter' END,
       CASE WHEN i.game_slug IS NULL THEN 'No integration registry row; adapter verification required'
            WHEN i.enabled<>1 THEN 'Integration is disabled; adapter verification required'
            WHEN i.launch_path<>'/games/'||c.id||'/index.html' THEN 'Launch path mismatch; adapter verification required'
            ELSE 'Integration row exists; runtime launch and settlement QA required' END
FROM sharika_game_catalog c
LEFT JOIN sharika_game_integrations i ON i.game_slug=c.id;

-- Create one distinct pending license record per registered game for Sharika.
-- No reusable secret is generated or exposed by a database migration.
INSERT OR IGNORE INTO sharika_game_licenses
 (license_id,tenant_id,game_id,status)
SELECT 'shl_'||lower(hex(randomblob(16))),'sharika-primary',game_id,'pending'
FROM sharika_game_license_products;

INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,detail_code)
SELECT l.license_id,l.tenant_id,l.game_id,'import_pending','initial_registry_import'
FROM sharika_game_licenses l
WHERE l.tenant_id='sharika-primary'
 AND NOT EXISTS(SELECT 1 FROM sharika_game_license_audit a
  WHERE a.license_id=l.license_id AND a.action='import_pending');

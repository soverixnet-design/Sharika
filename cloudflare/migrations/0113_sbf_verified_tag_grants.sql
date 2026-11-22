-- Club/SBF distinction: SBF is a verified per-account staff grant,
-- never inferred from a picture, VIP icon, coin balance or client input.
-- Additive-only migration. Admin must separately authorize each grant.
CREATE TABLE IF NOT EXISTS sharika_sbf_grants (
  auth_uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid),
  level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 8),
  expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms > 0),
  granted_by TEXT NOT NULL,
  granted_at_ms INTEGER NOT NULL DEFAULT (unixepoch('now') * 1000)
);
CREATE INDEX IF NOT EXISTS idx_sharika_sbf_grants_expiry
ON sharika_sbf_grants(expires_at_ms);

-- Commercial game merchant registry.
-- This migration is intentionally schema-only. Do not apply to production until reviewed.
-- Wallet secrets must be AES-GCM encrypted by the Worker with a separately managed
-- Cloudflare secret; never store plaintext credentials or return ciphertext to clients.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_commercial_merchants (
  merchant_id TEXT PRIMARY KEY
    CHECK(length(merchant_id) BETWEEN 3 AND 128),
  display_name TEXT NOT NULL
    CHECK(length(trim(display_name)) BETWEEN 2 AND 120),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','active','suspended','closed')),
  wallet_origin TEXT NOT NULL
    CHECK(length(wallet_origin) BETWEEN 9 AND 255),
  verified_host TEXT,
  domain_challenge_hash TEXT,
  domain_challenge_expires_ms INTEGER,
  wallet_secret_ciphertext TEXT,
  wallet_secret_key_version TEXT,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now')),
  activated_at TEXT,
  CHECK(
    (status='active' AND verified_host IS NOT NULL
      AND domain_challenge_hash IS NULL
      AND wallet_secret_ciphertext IS NOT NULL
      AND wallet_secret_key_version IS NOT NULL)
    OR status!='active'
  ),
  CHECK(
    (domain_challenge_hash IS NULL AND domain_challenge_expires_ms IS NULL)
    OR (domain_challenge_hash IS NOT NULL AND domain_challenge_expires_ms IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS sharika_commercial_merchants_verified_host
  ON sharika_commercial_merchants(verified_host)
  WHERE verified_host IS NOT NULL;

CREATE TABLE IF NOT EXISTS sharika_commercial_game_licenses (
  merchant_id TEXT NOT NULL
    REFERENCES sharika_commercial_merchants(merchant_id) ON DELETE RESTRICT,
  game_id TEXT NOT NULL
    CHECK(length(game_id) BETWEEN 2 AND 80),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','active','suspended','revoked')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(merchant_id,game_id)
);

CREATE INDEX IF NOT EXISTS sharika_commercial_game_licenses_status
  ON sharika_commercial_game_licenses(status,merchant_id);

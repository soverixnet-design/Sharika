-- Replay protection for signed partner token requests.
-- Draft migration only; do not apply until staging review.
CREATE TABLE IF NOT EXISTS sharika_commercial_partner_nonces (
  merchant_id TEXT NOT NULL
    REFERENCES sharika_commercial_merchants(merchant_id) ON DELETE CASCADE,
  nonce TEXT NOT NULL CHECK(length(nonce) BETWEEN 32 AND 64),
  expires_at_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(merchant_id, nonce)
);
CREATE INDEX IF NOT EXISTS sharika_commercial_partner_nonces_expiry
  ON sharika_commercial_partner_nonces(expires_at_ms);

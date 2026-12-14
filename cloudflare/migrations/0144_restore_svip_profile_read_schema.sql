-- Restore the SVIP recharge read model required by publicSvipSelect()/readSvipLevel().
-- Production was bootstrapped from a reduced baseline and did not receive migrations
-- 0085/0086. The recharge tables are empty in staging; no historical recharge
-- transactions are replayed here. Existing premium settings and levels are untouched.

CREATE TABLE IF NOT EXISTS sharika_svip_recharge_cycles (
  id INTEGER PRIMARY KEY,
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid) ON DELETE CASCADE,
  started_at_ms INTEGER,
  expires_at_ms INTEGER
);
CREATE INDEX IF NOT EXISTS sharika_svip_cycles_user
  ON sharika_svip_recharge_cycles(auth_uid,id DESC);

CREATE TABLE IF NOT EXISTS sharika_svip_recharge_orders (
  id INTEGER PRIMARY KEY,
  token_hash TEXT UNIQUE REFERENCES sharika_google_play_purchases(token_hash) ON DELETE CASCADE,
  seller_transfer_id INTEGER UNIQUE REFERENCES sharika_coin_seller_transfers(id) ON DELETE CASCADE,
  manual_recharge_id INTEGER UNIQUE REFERENCES sharika_manual_recharge_reviews(support_message_id) ON DELETE CASCADE,
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid) ON DELETE CASCADE,
  credited_at_ms INTEGER NOT NULL,
  base_coins INTEGER NOT NULL CHECK(base_coins>0),
  cycle_id INTEGER REFERENCES sharika_svip_recharge_cycles(id) ON DELETE CASCADE,
  CHECK((token_hash IS NOT NULL)+(seller_transfer_id IS NOT NULL)+(manual_recharge_id IS NOT NULL)=1)
);
CREATE INDEX IF NOT EXISTS sharika_svip_orders_cycle
  ON sharika_svip_recharge_orders(cycle_id);

CREATE TABLE IF NOT EXISTS sharika_svip_voided_orders (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64)
);
CREATE TABLE IF NOT EXISTS sharika_svip_refund_sync (
  id INTEGER PRIMARY KEY CHECK(id=1),
  checked_at_ms INTEGER NOT NULL
);

CREATE VIEW IF NOT EXISTS sharika_svip_recharge_status AS
SELECT c.id,c.auth_uid,c.started_at_ms,c.expires_at_ms,
  COALESCE(SUM(CASE WHEN v.token_hash IS NULL THEN o.base_coins ELSE 0 END),0) AS base_coins
FROM sharika_svip_recharge_cycles c
JOIN sharika_svip_recharge_orders o ON o.cycle_id=c.id
LEFT JOIN sharika_svip_voided_orders v ON v.token_hash=o.token_hash
GROUP BY c.id;

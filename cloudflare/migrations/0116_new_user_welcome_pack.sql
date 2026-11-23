-- 0116 New-user welcome pack. Additive; never changes balances, old users,
-- existing cosmetics, or Play virtual-only policy.
-- The deployment-time switch means pre-existing accounts do NOT become eligible.
CREATE TABLE IF NOT EXISTS sharika_new_user_welcome_rollout(
  id INTEGER PRIMARY KEY CHECK(id=1),
  started_at_ms INTEGER NOT NULL CHECK(started_at_ms>0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
INSERT OR IGNORE INTO sharika_new_user_welcome_rollout(id,started_at_ms)
VALUES(1,CAST(unixepoch('now') AS INTEGER)*1000);

CREATE TABLE IF NOT EXISTS sharika_new_user_welcome_claims(
  auth_uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid),
  claimed_at_ms INTEGER NOT NULL CHECK(claimed_at_ms>0),
  expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms=claimed_at_ms+604800000)
);
CREATE INDEX IF NOT EXISTS idx_new_user_welcome_expiry ON sharika_new_user_welcome_claims(expires_at_ms);

-- Intentionally not for purchase. All four assets say NEW USER only; never
-- print a year or an expiration label on the artwork.
INSERT OR IGNORE INTO sharika_cosmetics_catalog
  (id,kind,name,art_key,price_coins,active)
VALUES
 ('frame_style:new-user-welcome','frame_style','NEW USER Frame','new-user-welcome',1,0),
 ('entry_style:new-user-welcome','entry_style','NEW USER Entry','new-user-welcome',1,0),
 ('medal_style:new-user-welcome','medal_style','NEW USER Medal','new-user-welcome',1,0),
 ('name_tag_style:new-user-welcome','name_tag_style','NEW USER Tag','new-user-welcome',1,0);

-- Mr. Mar live-server recovery and payout retry state.
-- This is staging-only schema; it does not enable or publish the game.
ALTER TABLE sharika_mrmar_players ADD COLUMN session_id TEXT;
ALTER TABLE sharika_mrmar_players ADD COLUMN life_id INTEGER NOT NULL DEFAULT 0 CHECK(life_id>=0);

CREATE TABLE IF NOT EXISTS sharika_mrmar_settlements (
  settlement_id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES sharika_mrmar_matches(match_id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  session_id TEXT NOT NULL REFERENCES sharika_hosted_game_sessions(id),
  life_id INTEGER NOT NULL CHECK(life_id>0),
  amount INTEGER NOT NULL CHECK(amount>=0),
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','complete')),
  balance_after INTEGER CHECK(balance_after IS NULL OR balance_after>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  completed_at TEXT,
  UNIQUE(match_id,user_uid,life_id)
);
CREATE INDEX IF NOT EXISTS idx_mrmar_settlements_pending
  ON sharika_mrmar_settlements(status,created_at);

-- Bridge Sharika staging matches to the original hosted Ludo/Domino/Jackaroo board engine.
ALTER TABLE sharika_game_matches ADD COLUMN engine_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE sharika_game_matches ADD COLUMN engine_error TEXT;

CREATE TABLE IF NOT EXISTS sharika_game_engine_sessions (
  match_id TEXT NOT NULL REFERENCES sharika_game_matches(match_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  game_slug TEXT NOT NULL,
  engine_ticket TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(match_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_sharika_game_engine_sessions_expiry
  ON sharika_game_engine_sessions(expires_at);

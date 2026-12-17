-- Keep one original board-engine player identity per Sharika user and game.
CREATE TABLE IF NOT EXISTS sharika_game_engine_accounts (
  user_id TEXT NOT NULL,
  game_slug TEXT NOT NULL,
  engine_ticket TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_id,game_slug)
);
CREATE INDEX IF NOT EXISTS idx_sharika_game_engine_accounts_expiry
  ON sharika_game_engine_accounts(expires_at);

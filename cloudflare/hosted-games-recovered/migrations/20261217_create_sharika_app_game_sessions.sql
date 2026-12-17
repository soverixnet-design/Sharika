-- Staging-only session mirror for the recovered games Worker.
-- This database stores only a SHA-256 token hash; the raw token exists only
-- in a Secure, HttpOnly, host-only cookie on games.sharika.app.
CREATE TABLE IF NOT EXISTS sharika_app_game_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  game_slug TEXT NOT NULL,
  auth_uid TEXT NOT NULL,
  room_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  game_mode TEXT NOT NULL CHECK(game_mode IN ('room','center')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK((game_mode='center' AND room_id='center') OR (game_mode='room' AND length(room_id)>0))
);
CREATE INDEX IF NOT EXISTS idx_sharika_app_sessions_expiry
  ON sharika_app_game_sessions(expires_at,revoked_at);
CREATE INDEX IF NOT EXISTS idx_sharika_app_sessions_user
  ON sharika_app_game_sessions(auth_uid,expires_at);

-- Bind every hosted-game launch ticket to the exact table and mode.
-- Apply only after confirming the target D1 is the intended staging database.
ALTER TABLE sharika_game_launch_sessions
  ADD COLUMN table_id TEXT NOT NULL DEFAULT 'main'
  CHECK(length(table_id) BETWEEN 1 AND 40);

ALTER TABLE sharika_game_launch_sessions
  ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'room'
  CHECK(game_mode IN ('room'));


-- One-use server-to-server redeemed game sessions. The unique launch_session_id
-- constraint is the atomic replay guard; session_hash stores no bearer plaintext.
CREATE TABLE IF NOT EXISTS sharika_hosted_game_sessions (
  id TEXT PRIMARY KEY,
  launch_session_id TEXT NOT NULL UNIQUE,
  session_hash TEXT NOT NULL UNIQUE,
  game_slug TEXT NOT NULL,
  auth_uid TEXT NOT NULL,
  room_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  game_mode TEXT NOT NULL CHECK(game_mode IN ('room')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_hosted_game_sessions_user_expiry
  ON sharika_hosted_game_sessions(auth_uid, expires_at);

CREATE INDEX IF NOT EXISTS idx_hosted_game_sessions_slug_expiry
  ON sharika_hosted_game_sessions(game_slug, expires_at);

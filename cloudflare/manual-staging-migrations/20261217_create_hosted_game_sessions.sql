-- Create the server-only redeemed session store for hosted games.
-- Apply only to the confirmed Sharika staging D1 after launch-binding columns exist.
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

-- Consuming the launch ticket and creating the unique session happen in the
-- same INSERT statement. This trigger also marks the original ticket consumed.
CREATE TRIGGER IF NOT EXISTS trg_hosted_game_session_consume_ticket
AFTER INSERT ON sharika_hosted_game_sessions
BEGIN
  UPDATE sharika_game_launch_sessions
     SET consumed_at=NEW.created_at
   WHERE id=NEW.launch_session_id AND consumed_at IS NULL;
END;

-- Permit Game Center launches that are not attached to a voice room.
-- Keep the session token hash-only and preserve any active room sessions.
ALTER TABLE sharika_app_game_sessions RENAME TO sharika_app_game_sessions_room_only;

CREATE TABLE sharika_app_game_sessions (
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

INSERT INTO sharika_app_game_sessions
  (id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at,revoked_at)
SELECT id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at,revoked_at
FROM sharika_app_game_sessions_room_only;

DROP TABLE sharika_app_game_sessions_room_only;

CREATE INDEX idx_sharika_app_sessions_expiry
  ON sharika_app_game_sessions(expires_at,revoked_at);
CREATE INDEX idx_sharika_app_sessions_user
  ON sharika_app_game_sessions(auth_uid,expires_at);

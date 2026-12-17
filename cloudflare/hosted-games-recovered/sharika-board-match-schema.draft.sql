-- Draft only: isolated Sharika board-match state for the recovered game Worker.
-- DO NOT apply until the board-match adapter is implemented and reviewed.
-- No wallet, coin, stake, payout, or settlement columns exist by design.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_board_matches (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL CHECK (
    game_slug IN (
      'star-domino-1','star-domino-2','star-domino-3',
      'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3',
      'star-ludo-1','star-ludo-2','star-ludo-3'
    )
  ),
  room_id TEXT NOT NULL CHECK (length(room_id) BETWEEN 1 AND 128),
  table_id TEXT NOT NULL CHECK (length(table_id) BETWEEN 1 AND 128),
  phase TEXT NOT NULL CHECK (phase IN ('lobby','running','finished','cancelled')),
  mode TEXT NOT NULL CHECK (mode IN ('quick','classic','master','standard')),
  max_players INTEGER NOT NULL CHECK (max_players BETWEEN 2 AND 4),
  created_by_uid TEXT NOT NULL CHECK (length(created_by_uid) BETWEEN 1 AND 128),
  state_json TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sharika_board_matches_room
  ON sharika_board_matches(room_id, table_id, game_slug, phase, created_at);

CREATE TABLE IF NOT EXISTS sharika_board_match_players (
  match_id TEXT NOT NULL,
  auth_uid TEXT NOT NULL CHECK (length(auth_uid) BETWEEN 1 AND 128),
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 3),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 64),
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (match_id, auth_uid),
  UNIQUE (match_id, seat),
  FOREIGN KEY (match_id) REFERENCES sharika_board_matches(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sharika_board_match_players_uid
  ON sharika_board_match_players(auth_uid, match_id);

CREATE TABLE IF NOT EXISTS sharika_board_match_commands (
  match_id TEXT NOT NULL,
  auth_uid TEXT NOT NULL CHECK (length(auth_uid) BETWEEN 1 AND 128),
  command_id TEXT NOT NULL CHECK (length(command_id) BETWEEN 8 AND 100),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  response_json TEXT NOT NULL,
  resulting_version INTEGER NOT NULL CHECK (resulting_version >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (match_id, auth_uid, command_id),
  FOREIGN KEY (match_id, auth_uid)
    REFERENCES sharika_board_match_players(match_id, auth_uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sharika_board_match_commands_created
  ON sharika_board_match_commands(match_id, created_at);

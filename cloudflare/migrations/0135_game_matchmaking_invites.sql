-- Multiplayer matchmaking and invitation persistence for Ludo, Domino and Jackaroo.
-- Safe to apply to an isolated staging database; all objects are idempotent.

CREATE TABLE IF NOT EXISTS sharika_game_invites (
  invite_id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL,
  match_id TEXT NOT NULL,
  inviter_user_id TEXT NOT NULL,
  invitee_user_id TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK(source_type IN ('room','friend')),
  source_room_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','accepted','declined','expired','cancelled','joined','failed')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  responded_at INTEGER,
  joined_at INTEGER,
  notification_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  CHECK(inviter_user_id <> invitee_user_id)
);

CREATE INDEX IF NOT EXISTS idx_sharika_game_invites_inbox
  ON sharika_game_invites(invitee_user_id,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_sharika_game_invites_match
  ON sharika_game_invites(match_id,status);
CREATE INDEX IF NOT EXISTS idx_sharika_game_invites_sender
  ON sharika_game_invites(inviter_user_id,created_at);

CREATE TABLE IF NOT EXISTS sharika_game_invite_events (
  event_id TEXT PRIMARY KEY,
  invite_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK(event_type IN ('created','accepted','declined','expired','cancelled','joined','failed')),
  created_at INTEGER NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY(invite_id) REFERENCES sharika_game_invites(invite_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sharika_game_invite_events_invite
  ON sharika_game_invite_events(invite_id,created_at);

CREATE TABLE IF NOT EXISTS sharika_game_matches (
  match_id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL REFERENCES sharika_game_integrations(game_slug),
  table_id TEXT NOT NULL DEFAULT 'main',
  source_type TEXT NOT NULL CHECK(source_type IN ('room','friend','random')),
  source_room_id TEXT REFERENCES sharika_rooms(id),
  host_user_id TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK(status IN ('waiting','running','finished','cancelled','expired')),
  capacity INTEGER NOT NULL DEFAULT 4 CHECK(capacity BETWEEN 2 AND 4),
  engine_match_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
  started_at INTEGER,
  finished_at INTEGER,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  CHECK(
    (source_type='room' AND source_room_id IS NOT NULL) OR
    (source_type IN ('friend','random') AND source_room_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_game_matches_expiry
  ON sharika_game_matches(status,expires_at);
CREATE INDEX IF NOT EXISTS idx_game_matches_status_game
  ON sharika_game_matches(game_slug,status,created_at);

CREATE TABLE IF NOT EXISTS sharika_game_match_players (
  match_id TEXT NOT NULL REFERENCES sharika_game_matches(match_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  seat_index INTEGER NOT NULL CHECK(seat_index BETWEEN 0 AND 3),
  state TEXT NOT NULL DEFAULT 'joined'
    CHECK(state IN ('invited','accepted','joined','declined','left')),
  invite_id TEXT UNIQUE REFERENCES sharika_game_invites(invite_id),
  joined_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(match_id,user_id),
  UNIQUE(match_id,seat_index)
);

CREATE INDEX IF NOT EXISTS idx_game_match_players_invite
  ON sharika_game_match_players(invite_id);
CREATE INDEX IF NOT EXISTS idx_game_match_players_user
  ON sharika_game_match_players(user_id,state,updated_at);

CREATE TABLE IF NOT EXISTS sharika_game_matchmaking_queue (
  queue_id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL REFERENCES sharika_game_integrations(game_slug),
  user_id TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  table_id TEXT NOT NULL DEFAULT 'main',
  status TEXT NOT NULL DEFAULT 'searching'
    CHECK(status IN ('searching','matched','cancelled','timed_out')),
  request_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
  match_id TEXT REFERENCES sharika_game_matches(match_id),
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_game_queue_expiry
  ON sharika_game_matchmaking_queue(status,expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_game_queue_one_searching_user
  ON sharika_game_matchmaking_queue(game_slug,user_id) WHERE status='searching';
CREATE INDEX IF NOT EXISTS idx_game_queue_search
  ON sharika_game_matchmaking_queue(game_slug,status,created_at);

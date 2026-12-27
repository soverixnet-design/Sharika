-- Staging schema for the two recovered live-game server adapters.
-- These tables are intentionally separate from the existing betting-game tables.
-- No game is enabled by this migration; server routes and settlement must pass QA first.

CREATE TABLE IF NOT EXISTS sharika_kurdistan_bridge_runs (
  run_id TEXT PRIMARY KEY CHECK(length(run_id) BETWEEN 20 AND 80),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  build TEXT NOT NULL CHECK(length(build) BETWEEN 1 AND 32),
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started','verified','rejected','expired')),
  input_trace_json TEXT CHECK(input_trace_json IS NULL OR json_valid(input_trace_json)),
  input_sha256 TEXT,
  server_distance INTEGER NOT NULL DEFAULT 0 CHECK(server_distance>=0),
  server_gems INTEGER NOT NULL DEFAULT 0 CHECK(server_gems>=0),
  server_score INTEGER NOT NULL DEFAULT 0 CHECK(server_score>=0),
  reward_coins INTEGER NOT NULL DEFAULT 0 CHECK(reward_coins>=0),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  expires_at TEXT NOT NULL,
  CHECK((status='started' AND finished_at IS NULL AND reward_coins=0) OR
        (status<>'started' AND finished_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_kurdistan_bridge_runs_user
  ON sharika_kurdistan_bridge_runs(user_uid,started_at DESC);
CREATE INDEX IF NOT EXISTS idx_kurdistan_bridge_runs_status
  ON sharika_kurdistan_bridge_runs(status,expires_at);

CREATE TABLE IF NOT EXISTS sharika_mrmar_matches (
  match_id TEXT PRIMARY KEY CHECK(length(match_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','running','finished','cancelled')),
  server_seed TEXT NOT NULL CHECK(length(server_seed)=64),
  tick INTEGER NOT NULL DEFAULT 0 CHECK(tick>=0),
  entry_fee INTEGER NOT NULL DEFAULT 100 CHECK(entry_fee>=0),
  house_coins INTEGER NOT NULL DEFAULT 0 CHECK(house_coins>=0),
  pool_coins INTEGER NOT NULL DEFAULT 0 CHECK(pool_coins>=0),
  state_json TEXT CHECK(state_json IS NULL OR json_valid(state_json)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mrmar_matches_status
  ON sharika_mrmar_matches(status,updated_at);

CREATE TABLE IF NOT EXISTS sharika_mrmar_players (
  match_id TEXT NOT NULL REFERENCES sharika_mrmar_matches(match_id) ON DELETE CASCADE,
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  snake_id INTEGER,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 80),
  avatar_url TEXT,
  skin INTEGER NOT NULL DEFAULT 0 CHECK(skin BETWEEN 0 AND 9),
  entry_coins INTEGER NOT NULL DEFAULT 0 CHECK(entry_coins>=0),
  carried_coins INTEGER NOT NULL DEFAULT 0 CHECK(carried_coins>=0),
  payout_coins INTEGER NOT NULL DEFAULT 0 CHECK(payout_coins>=0),
  status TEXT NOT NULL DEFAULT 'joined' CHECK(status IN ('joined','alive','dead','cashed_out','disconnected')),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  PRIMARY KEY(match_id,user_uid)
);
CREATE INDEX IF NOT EXISTS idx_mrmar_players_user
  ON sharika_mrmar_players(user_uid,joined_at DESC);

CREATE TABLE IF NOT EXISTS sharika_mrmar_leaderboard (
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  period_key TEXT NOT NULL CHECK(length(period_key) BETWEEN 8 AND 16),
  best_mass REAL NOT NULL DEFAULT 0 CHECK(best_mass>=0),
  kills INTEGER NOT NULL DEFAULT 0 CHECK(kills>=0),
  cashed_coins INTEGER NOT NULL DEFAULT 0 CHECK(cashed_coins>=0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_uid,period_key)
);

-- Production-only additive D1 schema for the Mr Mar multiplayer Durable Object.
-- No balances are written by this migration; wallet settlement occurs only through
-- the authenticated, idempotent MrMarRoom transaction flow after deployment QA.
CREATE TABLE IF NOT EXISTS sharika_mrmar_leaderboard (
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  period_key TEXT NOT NULL CHECK(length(period_key) BETWEEN 8 AND 16),
  best_mass REAL NOT NULL DEFAULT 0 CHECK(best_mass>=0),
  kills INTEGER NOT NULL DEFAULT 0 CHECK(kills>=0),
  cashed_coins INTEGER NOT NULL DEFAULT 0 CHECK(cashed_coins>=0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_uid,period_key)
);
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
  session_id TEXT,
  life_id INTEGER NOT NULL DEFAULT 0 CHECK(life_id>=0),
  PRIMARY KEY(match_id,user_uid)
);
CREATE TABLE IF NOT EXISTS sharika_mrmar_settlements (
  settlement_id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES sharika_mrmar_matches(match_id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  session_id TEXT NOT NULL REFERENCES sharika_hosted_game_sessions(id),
  life_id INTEGER NOT NULL CHECK(life_id>0),
  amount INTEGER NOT NULL CHECK(amount>=0),
  lost INTEGER NOT NULL DEFAULT 0 CHECK(lost>=0),
  best_mass REAL NOT NULL DEFAULT 0 CHECK(best_mass>=0),
  kills INTEGER NOT NULL DEFAULT 0 CHECK(kills>=0),
  seconds INTEGER NOT NULL DEFAULT 0 CHECK(seconds>=0),
  result TEXT NOT NULL DEFAULT 'cashed' CHECK(result IN ('cashed','lost','restored')),
  reason TEXT NOT NULL DEFAULT 'cashout' CHECK(reason IN ('cashout','disconnect','eaten','wall','server_restart')),
  by_name TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','complete')),
  balance_after INTEGER CHECK(balance_after IS NULL OR balance_after>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  completed_at TEXT,
  UNIQUE(match_id,user_uid,life_id)
);
CREATE INDEX IF NOT EXISTS idx_mrmar_matches_status
  ON sharika_mrmar_matches(status,updated_at);
CREATE INDEX IF NOT EXISTS idx_mrmar_players_user
  ON sharika_mrmar_players(user_uid,joined_at DESC);
CREATE INDEX IF NOT EXISTS idx_mrmar_settlements_pending
  ON sharika_mrmar_settlements(status,created_at);

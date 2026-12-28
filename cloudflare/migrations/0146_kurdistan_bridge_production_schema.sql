-- Production-only additive schema for the recovered Kurdistan Bridge runner.
-- The score replay is server-verified; this game has no entry fee or coin payout.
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
CREATE INDEX IF NOT EXISTS idx_kurdistan_bridge_runs_status
  ON sharika_kurdistan_bridge_runs(status,expires_at);
CREATE INDEX IF NOT EXISTS idx_kurdistan_bridge_runs_user
  ON sharika_kurdistan_bridge_runs(user_uid,started_at DESC);

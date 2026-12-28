CREATE TABLE IF NOT EXISTS sharika_monkey_greedy_round_windows (
  round_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  betting_ends_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','locked','settled','expired')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_monkey_greedy_windows_user_status
  ON sharika_monkey_greedy_round_windows(user_id, session_id, status, opened_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_monkey_greedy_one_open_window
  ON sharika_monkey_greedy_round_windows(user_id, session_id) WHERE status='open';

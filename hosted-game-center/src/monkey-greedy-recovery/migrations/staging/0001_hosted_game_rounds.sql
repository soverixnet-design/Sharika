-- Staging hosted-game durable round state.
-- Apply only to sharika staging D1 after review; never apply to production implicitly.
CREATE TABLE IF NOT EXISTS sharika_hosted_game_rounds (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  round_id TEXT NOT NULL CHECK(length(round_id) BETWEEN 1 AND 100),
  stake INTEGER NOT NULL CHECK(typeof(stake)='integer' AND stake BETWEEN 1 AND 1000000),
  debit_request_id TEXT NOT NULL CHECK(length(debit_request_id) BETWEEN 12 AND 80),
  credit_request_id TEXT NOT NULL CHECK(length(credit_request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL CHECK(status IN ('reserved','debited','outcome_saved','settled','refunded','cancelled')),
  outcome_json TEXT,
  payout INTEGER CHECK(payout IS NULL OR (typeof(payout)='integer' AND payout BETWEEN 0 AND 100000000)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  debited_at INTEGER,
  settled_at INTEGER,
  UNIQUE(game_slug,user_id,round_id),
  UNIQUE(game_slug,user_id,debit_request_id),
  UNIQUE(game_slug,user_id,credit_request_id),
  CHECK(
    (status='reserved' AND outcome_json IS NULL AND payout IS NULL AND debited_at IS NULL AND settled_at IS NULL) OR
    (status='debited' AND debited_at IS NOT NULL AND outcome_json IS NULL AND payout IS NULL AND settled_at IS NULL) OR
    (status='outcome_saved' AND debited_at IS NOT NULL AND outcome_json IS NOT NULL AND payout IS NOT NULL AND settled_at IS NULL) OR
    (status='settled' AND debited_at IS NOT NULL AND outcome_json IS NOT NULL AND payout IS NOT NULL AND settled_at IS NOT NULL) OR
    status IN ('refunded','cancelled')
  )
);
CREATE INDEX IF NOT EXISTS idx_hosted_round_recovery
  ON sharika_hosted_game_rounds(status,updated_at);

-- Draft only: durable wallet saga intents for the recovered-game Worker.
-- DO NOT apply until the room-round adapter and reconciliation worker are reviewed.
-- No wallet balance is stored here; Sharika's wallet ledger remains authoritative.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS hosted_game_wallet_intents (
  id TEXT PRIMARY KEY CHECK (length(id)=64),
  game_slug TEXT NOT NULL CHECK (length(game_slug) BETWEEN 2 AND 64),
  auth_uid TEXT NOT NULL CHECK (length(auth_uid) BETWEEN 1 AND 128),
  room_id TEXT NOT NULL CHECK (length(room_id) BETWEEN 1 AND 128),
  table_id TEXT NOT NULL CHECK (length(table_id) BETWEEN 1 AND 128),
  action TEXT NOT NULL CHECK (action IN ('debit','credit')),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 250000000000000),
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 12 AND 80),
  round_id TEXT NOT NULL CHECK (length(round_id) BETWEEN 1 AND 100),
  payload_hash TEXT NOT NULL CHECK (length(payload_hash)=64),
  payload_json TEXT NOT NULL CHECK (length(payload_json)<=16000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','complete','manual_review')),
  receipt_coins INTEGER CHECK (receipt_coins IS NULL OR receipt_coins>=0),
  receipt_duplicate INTEGER CHECK (receipt_duplicate IS NULL OR receipt_duplicate IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  UNIQUE(game_slug,auth_uid,request_id),
  CHECK ((status='complete' AND receipt_coins IS NOT NULL AND completed_at IS NOT NULL)
      OR (status<>'complete' AND receipt_coins IS NULL AND completed_at IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_hosted_game_wallet_intents_pending
  ON hosted_game_wallet_intents(status,created_at);
CREATE INDEX IF NOT EXISTS idx_hosted_game_wallet_intents_round
  ON hosted_game_wallet_intents(game_slug,auth_uid,round_id,action);


-- Stale-intent review queue. This table records exceptions only; the scheduled
-- scanner never retries or moves coins. An operator must reconcile against the
-- authoritative Sharika wallet ledger before taking any further action.
CREATE TABLE IF NOT EXISTS hosted_game_wallet_reviews (
  id TEXT PRIMARY KEY CHECK (length(id)=64),
  intent_id TEXT NOT NULL UNIQUE REFERENCES hosted_game_wallet_intents(id),
  game_slug TEXT NOT NULL CHECK (length(game_slug) BETWEEN 2 AND 64),
  reason TEXT NOT NULL CHECK (reason IN ('stale_pending')),
  first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observations INTEGER NOT NULL DEFAULT 1 CHECK (observations>=1),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','closed'))
);
CREATE INDEX IF NOT EXISTS idx_hosted_game_wallet_reviews_open
  ON hosted_game_wallet_reviews(status,last_seen_at);

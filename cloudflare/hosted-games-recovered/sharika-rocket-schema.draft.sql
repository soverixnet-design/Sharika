-- Draft only. Apply with hosted-game-wallet-saga-schema.draft.sql.
-- Durable game state references wallet saga intents; no local coin balance.
CREATE TABLE IF NOT EXISTS hosted_game_rocket_positions (
 round_id TEXT NOT NULL CHECK(length(round_id) BETWEEN 8 AND 120),
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 slot INTEGER NOT NULL CHECK(slot IN (0,1)),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 100000),
 status TEXT NOT NULL CHECK(status IN ('debit_pending','joined','cashout_pending','cashed','lost','manual_review')),
 bet_request_hash TEXT NOT NULL CHECK(length(bet_request_hash)=64),
 debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 cashout_request_hash TEXT CHECK(cashout_request_hash IS NULL OR length(cashout_request_hash)=64),
 credit_intent_id TEXT CHECK(credit_intent_id IS NULL OR length(credit_intent_id)=64),
 cashout_point REAL CHECK(cashout_point IS NULL OR cashout_point>=1.01),
 reward INTEGER CHECK(reward IS NULL OR reward>=0),
 debit_receipt_coins INTEGER CHECK(debit_receipt_coins IS NULL OR debit_receipt_coins>=0),
 credit_receipt_coins INTEGER CHECK(credit_receipt_coins IS NULL OR credit_receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(round_id,auth_uid,slot),
 UNIQUE(game_slug,auth_uid,bet_request_hash),
 UNIQUE(game_slug,auth_uid,cashout_request_hash)
);
CREATE INDEX IF NOT EXISTS idx_hosted_rocket_pending ON hosted_game_rocket_positions(status,updated_at);
CREATE TABLE IF NOT EXISTS hosted_game_rocket_rounds (
 round_id TEXT PRIMARY KEY CHECK(length(round_id) BETWEEN 8 AND 120),
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 rate REAL NOT NULL CHECK(rate>0 AND rate<=1),
 takeoff_at INTEGER NOT NULL,
 crash_point REAL NOT NULL CHECK(crash_point>=1.01 AND crash_point<=1000),
 phase TEXT NOT NULL CHECK(phase IN ('bet','run','crashed','settle')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

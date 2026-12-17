-- Draft only. This schema is for the isolated Sharika Star Rocket adapter.
-- Apply together with hosted-game-wallet-saga-schema.draft.sql only after review.
-- It contains no local coin balance; Sharika wallet ledger remains authoritative.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS hosted_game_rocket_control (
 game_slug TEXT PRIMARY KEY CHECK(game_slug='star-rocket'),
 round_id TEXT,
 updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS hosted_game_rocket_rounds (
 round_id TEXT PRIMARY KEY CHECK(length(round_id) BETWEEN 8 AND 120),
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 rate REAL NOT NULL CHECK(rate>0 AND rate<=1),
 takeoff_at INTEGER NOT NULL,
 crash_point REAL NOT NULL CHECK(crash_point>=1.01 AND crash_point<=1000),
 phase TEXT NOT NULL CHECK(phase IN ('bet','run','crashed','settle')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hosted_rocket_round_history
 ON hosted_game_rocket_rounds(phase,created_at);

CREATE TABLE IF NOT EXISTS hosted_game_rocket_positions (
 round_id TEXT NOT NULL REFERENCES hosted_game_rocket_rounds(round_id),
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 auth_uid TEXT NOT NULL CHECK(length(auth_uid) BETWEEN 1 AND 128),
 room_id TEXT NOT NULL CHECK(length(room_id) BETWEEN 1 AND 128),
 table_id TEXT NOT NULL CHECK(length(table_id) BETWEEN 1 AND 128),
 slot INTEGER NOT NULL CHECK(slot IN (0,1)),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 100000),
 status TEXT NOT NULL CHECK(status IN ('debit_pending','joined','cashout_pending','cashed','lost','manual_review')),
 bet_request_hash TEXT NOT NULL CHECK(length(bet_request_hash)=64),
 debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 cashout_request_hash TEXT CHECK(cashout_request_hash IS NULL OR length(cashout_request_hash)=64),
 cashout_type TEXT CHECK(cashout_type IS NULL OR cashout_type IN ('manual','auto')),
 credit_intent_id TEXT CHECK(credit_intent_id IS NULL OR length(credit_intent_id)=64),
 cashout_point REAL CHECK(cashout_point IS NULL OR cashout_point>=1.01),
 reward INTEGER CHECK(reward IS NULL OR reward>=0),
 debit_receipt_coins INTEGER CHECK(debit_receipt_coins IS NULL OR debit_receipt_coins>=0),
 credit_receipt_coins INTEGER CHECK(credit_receipt_coins IS NULL OR credit_receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(round_id,auth_uid,slot),
 UNIQUE(game_slug,auth_uid,bet_request_hash),
 UNIQUE(game_slug,auth_uid,cashout_request_hash),
 CHECK(
  (status='debit_pending' AND debit_receipt_coins IS NULL AND credit_receipt_coins IS NULL)
  OR (status='joined' AND debit_receipt_coins IS NOT NULL AND credit_receipt_coins IS NULL)
  OR (status='cashout_pending' AND debit_receipt_coins IS NOT NULL AND cashout_point IS NOT NULL AND reward IS NOT NULL AND cashout_type IN ('manual','auto') AND credit_receipt_coins IS NULL)
  OR (status='cashed' AND debit_receipt_coins IS NOT NULL AND cashout_point IS NOT NULL AND reward IS NOT NULL AND cashout_type IN ('manual','auto') AND credit_receipt_coins IS NOT NULL)
  OR (status='lost' AND debit_receipt_coins IS NOT NULL AND credit_receipt_coins IS NULL)
  OR status='manual_review'
 )
);
CREATE INDEX IF NOT EXISTS idx_hosted_rocket_positions_user
 ON hosted_game_rocket_positions(auth_uid,room_id,table_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_hosted_rocket_positions_pending
 ON hosted_game_rocket_positions(status,updated_at);

CREATE TRIGGER IF NOT EXISTS hosted_rocket_validate_bet_insert
BEFORE INSERT ON hosted_game_rocket_positions
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM hosted_game_rocket_rounds r
  JOIN hosted_game_rocket_control c ON c.game_slug=r.game_slug AND c.round_id=r.round_id
  WHERE r.round_id=NEW.round_id AND r.phase='bet'
    AND r.takeoff_at > CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 ) THEN RAISE(ABORT,'rocket_round_not_betting') END;
 SELECT CASE WHEN COALESCE((
  SELECT SUM(amount) FROM hosted_game_rocket_positions
  WHERE round_id=NEW.round_id AND auth_uid=NEW.auth_uid
 ),0)+NEW.amount>200000 THEN RAISE(ABORT,'rocket_round_stake_limit') END;
END;

CREATE TRIGGER IF NOT EXISTS hosted_rocket_immutable_bet_fields
BEFORE UPDATE OF round_id,game_slug,auth_uid,room_id,table_id,slot,amount,bet_request_hash,debit_intent_id
ON hosted_game_rocket_positions
BEGIN
 SELECT RAISE(ABORT,'rocket_bet_fields_immutable');
END;

CREATE TRIGGER IF NOT EXISTS hosted_rocket_cashout_intent_immutable
BEFORE UPDATE OF cashout_request_hash,cashout_type,cashout_point,reward
ON hosted_game_rocket_positions
WHEN OLD.status<>'joined'
BEGIN
 SELECT RAISE(ABORT,'rocket_cashout_intent_immutable');
END;

CREATE TRIGGER IF NOT EXISTS hosted_rocket_credit_intent_immutable
BEFORE UPDATE OF credit_intent_id
ON hosted_game_rocket_positions
WHEN OLD.credit_intent_id IS NOT NULL AND NEW.credit_intent_id IS NOT OLD.credit_intent_id
BEGIN
 SELECT RAISE(ABORT,'rocket_credit_intent_immutable');
END;

CREATE TRIGGER IF NOT EXISTS hosted_rocket_wallet_receipts_immutable
BEFORE UPDATE OF debit_receipt_coins,credit_receipt_coins
ON hosted_game_rocket_positions
WHEN (OLD.debit_receipt_coins IS NOT NULL AND NEW.debit_receipt_coins IS NOT OLD.debit_receipt_coins)
  OR (OLD.credit_receipt_coins IS NOT NULL AND NEW.credit_receipt_coins IS NOT OLD.credit_receipt_coins)
BEGIN
 SELECT RAISE(ABORT,'rocket_wallet_receipt_immutable');
END;

CREATE TABLE IF NOT EXISTS hosted_game_rocket_auto_settings (
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 auth_uid TEXT NOT NULL CHECK(length(auth_uid) BETWEEN 1 AND 128),
 room_id TEXT NOT NULL CHECK(length(room_id) BETWEEN 1 AND 128),
 table_id TEXT NOT NULL CHECK(length(table_id) BETWEEN 1 AND 128),
 enabled_a INTEGER NOT NULL DEFAULT 0 CHECK(enabled_a IN (0,1)),
 enabled_b INTEGER NOT NULL DEFAULT 0 CHECK(enabled_b IN (0,1)),
 target_a REAL NOT NULL DEFAULT 2 CHECK(target_a BETWEEN 1.01 AND 1000000),
 target_b REAL NOT NULL DEFAULT 2 CHECK(target_b BETWEEN 1.01 AND 1000000),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(auth_uid,room_id,table_id)
);

CREATE TABLE IF NOT EXISTS hosted_game_rocket_visits (
 lifecycle TEXT PRIMARY KEY CHECK(length(lifecycle)=64),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 last_seen_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','closed'))
);
CREATE INDEX IF NOT EXISTS idx_hosted_rocket_visits_user
 ON hosted_game_rocket_visits(auth_uid,status,expires_at);

CREATE TABLE IF NOT EXISTS hosted_game_rocket_stream_tickets (
 ticket_hash TEXT PRIMARY KEY CHECK(length(ticket_hash)=64),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 lifecycle TEXT NOT NULL REFERENCES hosted_game_rocket_visits(lifecycle),
 expires_at INTEGER NOT NULL,
 used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_hosted_rocket_stream_expiry
 ON hosted_game_rocket_stream_tickets(expires_at,used_at);

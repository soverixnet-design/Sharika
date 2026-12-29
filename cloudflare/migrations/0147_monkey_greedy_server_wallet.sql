-- Server-authoritative Monkey Greedy rounds and D1 wallet settlement.
-- Existing Monkey Greedy product flags and all other game tables are preserved.
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS sharika_original_greedy_rounds (
  id TEXT PRIMARY KEY,
  round_no INTEGER NOT NULL UNIQUE CHECK(round_no>=0),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  draw_ends_ms INTEGER NOT NULL,
  ends_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  result_id TEXT CHECK(result_id IS NULL OR result_id IN
    ('steak','drumstick','pizza','shrimp','tomato','lime','lettuce','mangosteen')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<draw_ends_ms AND draw_ends_ms<ends_ms)
);
CREATE TABLE IF NOT EXISTS sharika_original_greedy_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id TEXT NOT NULL REFERENCES sharika_original_greedy_rounds(id),
  round_no INTEGER NOT NULL,
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  target_id TEXT NOT NULL CHECK(target_id IN
    ('steak','drumstick','pizza','shrimp','tomato','lime','lettuce','mangosteen','veg','meat')),
  amount INTEGER NOT NULL CHECK(amount IN (1000,5000,10000,20000)),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','settled')),
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0),
  result_id TEXT,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  CHECK((status='accepted' AND payout=0 AND result_id IS NULL AND settled_at IS NULL)
    OR (status='settled' AND result_id IS NOT NULL AND settled_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_original_greedy_bets_round
  ON sharika_original_greedy_bets(round_id,status);
CREATE INDEX IF NOT EXISTS idx_original_greedy_bets_user_round
  ON sharika_original_greedy_bets(user_uid,round_no);

CREATE TRIGGER IF NOT EXISTS sharika_original_greedy_bet_validate
BEFORE INSERT ON sharika_original_greedy_bets
BEGIN
  SELECT RAISE(ABORT,'original_greedy_round_mismatch')
    WHERE NOT EXISTS (SELECT 1 FROM sharika_original_greedy_rounds
      WHERE id=NEW.round_id AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'original_greedy_betting_closed')
    WHERE NOT EXISTS (SELECT 1 FROM sharika_original_greedy_rounds
      WHERE id=NEW.round_id
        AND starts_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
        AND bet_closes_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER));
  SELECT RAISE(ABORT,'original_greedy_user_ineligible')
    WHERE NOT EXISTS (SELECT 1 FROM sharika_users
      WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
END;

CREATE TRIGGER IF NOT EXISTS sharika_original_greedy_bet_debit
AFTER INSERT ON sharika_original_greedy_bets
BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount AND minor=0 AND status='active';
  SELECT RAISE(ABORT,'original_greedy_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
    VALUES(NEW.user_uid,'coins',-NEW.amount,
      (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
      'original_greedy_bet','original-greedy:bet:'||NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS sharika_original_greedy_bet_settle_validate
BEFORE UPDATE OF status ON sharika_original_greedy_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
BEGIN
  SELECT RAISE(ABORT,'original_greedy_result_mismatch')
    WHERE NOT EXISTS (SELECT 1 FROM sharika_original_greedy_rounds
      WHERE id=NEW.round_id AND result_id=NEW.result_id AND settled_at IS NOT NULL);
  SELECT RAISE(ABORT,'original_greedy_payout_mismatch')
    WHERE NEW.payout != CASE
      WHEN NEW.target_id='steak' AND NEW.result_id='steak' THEN NEW.amount*50
      WHEN NEW.target_id='drumstick' AND NEW.result_id='drumstick' THEN NEW.amount*24
      WHEN NEW.target_id='pizza' AND NEW.result_id='pizza' THEN NEW.amount*14
      WHEN NEW.target_id='shrimp' AND NEW.result_id='shrimp' THEN NEW.amount*10
      WHEN NEW.target_id='tomato' AND NEW.result_id='tomato' THEN NEW.amount*9
      WHEN NEW.target_id='lime' AND NEW.result_id='lime' THEN NEW.amount*7
      WHEN NEW.target_id='lettuce' AND NEW.result_id='lettuce' THEN NEW.amount*5
      WHEN NEW.target_id='mangosteen' AND NEW.result_id='mangosteen' THEN NEW.amount*3
      WHEN NEW.target_id='veg' AND NEW.result_id='lime' THEN CAST(NEW.amount*1.27 AS INTEGER)
      WHEN NEW.target_id='meat' AND NEW.result_id='shrimp' THEN CAST(NEW.amount*4.3 AS INTEGER)
      ELSE 0 END;
END;

CREATE TRIGGER IF NOT EXISTS sharika_original_greedy_bet_payout
AFTER UPDATE OF status ON sharika_original_greedy_bets
WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'original_greedy_payout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
    VALUES(NEW.user_uid,'coins',NEW.payout,
      (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
      'original_greedy_win','original-greedy:win:'||NEW.id);
END;

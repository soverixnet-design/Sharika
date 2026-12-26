-- Crash Rocket server-owned rounds, cashouts and isolated jackpot reserve.
-- Not applied automatically. Keep this game disabled/unpublished until full staging QA.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_crashrocket_jackpot (
  id INTEGER PRIMARY KEY CHECK(id=1),
  coins INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0 AND coins<=2000000000000),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
INSERT OR IGNORE INTO sharika_crashrocket_jackpot(id,coins) VALUES(1,0);

CREATE TABLE IF NOT EXISTS sharika_crashrocket_rounds (
  id TEXT PRIMARY KEY,
  round_no INTEGER NOT NULL UNIQUE CHECK(round_no>=1),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  fly_event_ms INTEGER NOT NULL,
  flight_ms INTEGER NOT NULL,
  jackpot_trigger_ms INTEGER,
  crash_at_ms INTEGER NOT NULL,
  result_ready_ms INTEGER NOT NULL,
  closes_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  crash_cents INTEGER NOT NULL CHECK(crash_cents BETWEEN 100 AND 10000),
  jackpot_prepared INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_prepared IN (0,1)),
  jackpot_awarded INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_awarded IN (0,1)),
  jackpot_balance INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_balance>=0),
  jackpot_total INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_total>=0),
  jackpot_winners INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_winners>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<fly_event_ms AND fly_event_ms<=flight_ms
    AND flight_ms<=crash_at_ms AND crash_at_ms<result_ready_ms AND result_ready_ms<closes_ms),
  CHECK(jackpot_trigger_ms IS NULL OR (jackpot_trigger_ms>=flight_ms AND jackpot_trigger_ms<=crash_at_ms))
);
CREATE INDEX IF NOT EXISTS crashrocket_round_recent ON sharika_crashrocket_rounds(round_no DESC);

CREATE TABLE IF NOT EXISTS sharika_crashrocket_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id TEXT NOT NULL REFERENCES sharika_crashrocket_rounds(id),
  round_no INTEGER NOT NULL CHECK(round_no>=1),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  slot INTEGER NOT NULL CHECK(slot IN (0,1)),
  amount INTEGER NOT NULL CHECK(amount IN (100,400,1000,5000,10000,50000)),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','cashed','lost')),
  cashout_mult_cents INTEGER,
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=10000000),
  jackpot_payout INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_payout>=0 AND jackpot_payout<=2000000000000),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  UNIQUE(round_id,user_uid,slot),
  CHECK((status='accepted' AND cashout_mult_cents IS NULL AND payout=0 AND settled_at IS NULL) OR
        (status='cashed' AND cashout_mult_cents BETWEEN 100 AND 10000 AND payout>0 AND settled_at IS NOT NULL) OR
        (status='lost' AND cashout_mult_cents IS NULL AND payout=0 AND settled_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS crashrocket_bets_round ON sharika_crashrocket_bets(round_id,status,slot);
CREATE INDEX IF NOT EXISTS crashrocket_bets_user ON sharika_crashrocket_bets(user_uid,round_no DESC,id DESC);

CREATE TRIGGER IF NOT EXISTS crashrocket_bet_validate
BEFORE INSERT ON sharika_crashrocket_bets
BEGIN
  SELECT RAISE(ABORT,'crashrocket_round_mismatch') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_crashrocket_rounds WHERE id=NEW.round_id AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'crashrocket_betting_closed') WHERE
    (SELECT bet_closes_ms FROM sharika_crashrocket_rounds WHERE id=NEW.round_id)
      <= CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
  SELECT RAISE(ABORT,'crashrocket_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
  SELECT RAISE(ABORT,'crashrocket_round_limit') WHERE
    (SELECT COALESCE(SUM(amount),0) FROM sharika_crashrocket_bets
      WHERE round_id=NEW.round_id AND user_uid=NEW.user_uid)+NEW.amount>100000;
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_bet_debit
AFTER INSERT ON sharika_crashrocket_bets
BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount AND status='active' AND minor=0;
  SELECT RAISE(ABORT,'crashrocket_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',-NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'crashrocket_bet','crashrocket:bet:'||NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_cashout_validate
BEFORE UPDATE OF status ON sharika_crashrocket_bets
WHEN OLD.status='accepted' AND NEW.status='cashed'
BEGIN
  SELECT RAISE(ABORT,'crashrocket_not_flying') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_crashrocket_rounds r WHERE r.id=NEW.round_id
      AND r.flight_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND r.crash_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND NEW.cashout_mult_cents<r.crash_cents);
  SELECT RAISE(ABORT,'crashrocket_cashout_math') WHERE
    NEW.payout!=CAST(NEW.amount*NEW.cashout_mult_cents/100 AS INTEGER);
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_cashout_credit
AFTER UPDATE OF status ON sharika_crashrocket_bets
WHEN OLD.status='accepted' AND NEW.status='cashed' AND NEW.payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'crashrocket_cashout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'crashrocket_cashout','crashrocket:cashout:'||NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_prepare_time_guard
BEFORE UPDATE OF jackpot_prepared ON sharika_crashrocket_rounds
WHEN OLD.jackpot_prepared=0 AND NEW.jackpot_prepared=1
BEGIN
  SELECT RAISE(ABORT,'crashrocket_jackpot_prepare_early') WHERE
    NEW.fly_event_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_award_time_guard
BEFORE UPDATE OF jackpot_awarded ON sharika_crashrocket_rounds
WHEN OLD.jackpot_awarded=0 AND NEW.jackpot_awarded=1
BEGIN
  SELECT RAISE(ABORT,'crashrocket_jackpot_award_early') WHERE
    NEW.jackpot_trigger_ms IS NULL OR
    NEW.jackpot_trigger_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_jackpot_prepare
AFTER UPDATE OF jackpot_prepared ON sharika_crashrocket_rounds
WHEN OLD.jackpot_prepared=0 AND NEW.jackpot_prepared=1
BEGIN
  UPDATE sharika_crashrocket_rounds
    SET jackpot_balance=(SELECT coins FROM sharika_crashrocket_jackpot WHERE id=1)
    WHERE id=NEW.id;
  UPDATE sharika_crashrocket_jackpot
    SET coins=coins+CAST((SELECT COALESCE(SUM(amount),0) FROM sharika_crashrocket_bets WHERE round_id=NEW.id)/100 AS INTEGER),
        updated_at=datetime('now') WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_jackpot_award
AFTER UPDATE OF jackpot_awarded ON sharika_crashrocket_rounds
WHEN OLD.jackpot_awarded=0 AND NEW.jackpot_awarded=1
  AND NEW.jackpot_prepared=1 AND NEW.crash_cents>1000
BEGIN
  UPDATE sharika_crashrocket_bets
    SET jackpot_payout=(
      SELECT CASE WHEN x.total>0 THEN CAST(r.jackpot_balance*sharika_crashrocket_bets.amount/(10*x.total) AS INTEGER) ELSE 0 END
      FROM sharika_crashrocket_rounds r,
        (SELECT COALESCE(SUM(amount),0) AS total FROM sharika_crashrocket_bets
          WHERE round_id=NEW.id AND status='accepted') x
      WHERE r.id=NEW.id
    )
    WHERE round_id=NEW.id AND status='accepted' AND jackpot_payout=0
      AND (SELECT COALESCE(SUM(amount),0) FROM sharika_crashrocket_bets
        WHERE round_id=NEW.id AND status='accepted')>0;
  UPDATE sharika_crashrocket_jackpot
    SET coins=coins-(SELECT COALESCE(SUM(jackpot_payout),0) FROM sharika_crashrocket_bets WHERE round_id=NEW.id),
        updated_at=datetime('now') WHERE id=1;
  UPDATE sharika_crashrocket_rounds
    SET jackpot_total=(SELECT COALESCE(SUM(jackpot_payout),0) FROM sharika_crashrocket_bets WHERE round_id=NEW.id),
        jackpot_winners=(SELECT COUNT(*) FROM sharika_crashrocket_bets WHERE round_id=NEW.id AND jackpot_payout>0)
    WHERE id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_jackpot_credit
AFTER UPDATE OF jackpot_payout ON sharika_crashrocket_bets
WHEN OLD.jackpot_payout=0 AND NEW.jackpot_payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.jackpot_payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'crashrocket_jackpot_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.jackpot_payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'crashrocket_jackpot','crashrocket:jackpot:'||NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS crashrocket_bet_lost
BEFORE UPDATE OF status ON sharika_crashrocket_bets
WHEN OLD.status='accepted' AND NEW.status='lost'
BEGIN
  SELECT RAISE(ABORT,'crashrocket_not_crashed') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_crashrocket_rounds r WHERE r.id=NEW.round_id
      AND r.crash_at_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER));
END;

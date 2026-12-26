-- B45 isolated server-owned rounds, picks and virtual-coin ledger.
-- This migration is not applied automatically; keep B45 disabled/unpublished until QA.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_b45_rounds (
  id TEXT PRIMARY KEY,
  round_no INTEGER NOT NULL UNIQUE CHECK(round_no>=0),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  draw_ms INTEGER NOT NULL,
  pick_closes_ms INTEGER NOT NULL,
  result_ms INTEGER NOT NULL,
  closes_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  outcome_json TEXT NOT NULL CHECK(json_valid(outcome_json)),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<draw_ms AND draw_ms<=pick_closes_ms AND pick_closes_ms<=result_ms AND result_ms<closes_ms)
);
CREATE INDEX IF NOT EXISTS b45_rounds_recent ON sharika_b45_rounds(round_no DESC);

CREATE TABLE IF NOT EXISTS sharika_b45_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_no INTEGER NOT NULL CHECK(round_no>=0),
  round_id TEXT NOT NULL REFERENCES sharika_b45_rounds(id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  target TEXT NOT NULL CHECK(target IN ('1','2','5','10','coin','chest','ocean','aurora')),
  amount INTEGER NOT NULL CHECK(amount IN (500,1000,5000,10000,15000)),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','settled')),
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=200000000),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  CHECK((status='accepted' AND payout=0 AND settled_at IS NULL AND result_json IS NULL) OR
        (status='settled' AND settled_at IS NOT NULL AND result_json IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS b45_bets_pending ON sharika_b45_bets(status,round_no,id);
CREATE INDEX IF NOT EXISTS b45_bets_user ON sharika_b45_bets(user_uid,round_no DESC,id DESC);
CREATE INDEX IF NOT EXISTS b45_bets_round ON sharika_b45_bets(round_id,status,target);

CREATE TABLE IF NOT EXISTS sharika_b45_picks (
  round_id TEXT NOT NULL REFERENCES sharika_b45_rounds(id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 35),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(round_id,user_uid)
);

CREATE TRIGGER IF NOT EXISTS b45_bet_validate
BEFORE INSERT ON sharika_b45_bets
BEGIN
  SELECT RAISE(ABORT,'b45_round_mismatch') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_b45_rounds WHERE id=NEW.round_id AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'b45_betting_closed') WHERE
    (SELECT bet_closes_ms FROM sharika_b45_rounds WHERE id=NEW.round_id)
      <= CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) OR
    (SELECT starts_ms FROM sharika_b45_rounds WHERE id=NEW.round_id)
      > CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
  SELECT RAISE(ABORT,'b45_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
END;

CREATE TRIGGER IF NOT EXISTS b45_bet_debit
AFTER INSERT ON sharika_b45_bets
BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount AND status='active' AND minor=0;
  SELECT RAISE(ABORT,'b45_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',-NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'b45_game_bet','b45:bet:'||NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS b45_pick_validate
BEFORE INSERT ON sharika_b45_picks
BEGIN
  SELECT RAISE(ABORT,'b45_pick_closed') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_b45_rounds r WHERE r.id=NEW.round_id
      AND r.draw_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND r.pick_closes_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND json_extract(r.outcome_json,'$.bonus.kind') IN ('chest','aurora'));
  SELECT RAISE(ABORT,'b45_pick_no_bet') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_b45_bets b JOIN sharika_b45_rounds r ON r.id=b.round_id
      WHERE b.round_id=NEW.round_id AND b.user_uid=NEW.user_uid
        AND b.target=json_extract(r.outcome_json,'$.spot') AND b.status='accepted');
  SELECT RAISE(ABORT,'b45_pick_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
  SELECT RAISE(ABORT,'b45_pick_choice_range') WHERE
    (SELECT json_extract(outcome_json,'$.bonus.kind') FROM sharika_b45_rounds WHERE id=NEW.round_id)='aurora'
      AND NEW.choice>2;
END;

CREATE TRIGGER IF NOT EXISTS b45_bet_payout
AFTER UPDATE OF status ON sharika_b45_bets
WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'b45_payout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'b45_game_payout','b45:payout:'||NEW.id);
END;

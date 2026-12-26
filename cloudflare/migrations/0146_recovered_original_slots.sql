-- Server-owned spin receipts and atomic wallet ledger entries for five recovered slots.
-- Staging only; every new slot stays disabled/unpublished until full app QA.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS sharika_recovered_original_slot_spins(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 game_slug TEXT NOT NULL CHECK(game_slug IN ('blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures')),
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
 bet INTEGER NOT NULL CHECK(bet>0 AND bet<=20000),
 payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=100000000),
 seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
 commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),
 status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','settled')),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 settled_at TEXT,
 UNIQUE(user_uid,request_id),
 CHECK((status='accepted' AND payout=0 AND settled_at IS NULL) OR
       (status='settled' AND settled_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS recovered_original_slots_user
 ON sharika_recovered_original_slot_spins(user_uid,game_slug,id DESC);
CREATE INDEX IF NOT EXISTS recovered_original_slots_pending
 ON sharika_recovered_original_slot_spins(status,id);
CREATE TRIGGER IF NOT EXISTS recovered_original_slot_validate
BEFORE INSERT ON sharika_recovered_original_slot_spins
BEGIN
 SELECT RAISE(ABORT,'recovered_original_slot_user_ineligible') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
 SELECT RAISE(ABORT,'recovered_original_slot_invalid_bet') WHERE
  (NEW.game_slug IN ('blackbeard','egyptianqueen','zeustreasures') AND
   NEW.bet NOT IN (100,200,400,1000,2000,4000,10000,20000)) OR
  (NEW.game_slug IN ('gateszagros','kawayasngar') AND
   NEW.bet NOT IN (50,100,200,500,1000,2000,5000,10000));
END;
CREATE TRIGGER IF NOT EXISTS recovered_original_slot_debit
AFTER INSERT ON sharika_recovered_original_slot_spins
BEGIN
 UPDATE sharika_users SET coins=coins-NEW.bet,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid AND coins>=NEW.bet AND status='active' AND minor=0;
 SELECT RAISE(ABORT,'recovered_original_slot_insufficient_coins') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',-NEW.bet,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'recovered_original_slot_bet','recovered-original-slot:bet:'||NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS recovered_original_slot_payout
AFTER UPDATE OF status ON sharika_recovered_original_slot_spins
WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
BEGIN
 UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid;
 SELECT RAISE(ABORT,'recovered_original_slot_payout_user_missing') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',NEW.payout,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'recovered_original_slot_win','recovered-original-slot:win:'||NEW.id);
END;

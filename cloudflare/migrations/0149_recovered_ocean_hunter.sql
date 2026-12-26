-- Isolated server-authoritative Ocean Hunter shots, fish and wallet ledger.
-- Keep the game unpublished until its bridge and D1 E2E checks are complete.
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS sharika_ocean_hunter_sessions(
 user_uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid),
 table_id TEXT NOT NULL DEFAULT 'normal' CHECK(table_id IN ('beginner','normal','vip')),
 seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
 next_spawn_ms INTEGER NOT NULL,
 next_boss_ms INTEGER NOT NULL,
 next_uid INTEGER NOT NULL DEFAULT 1 CHECK(next_uid>0),
 spawn_count INTEGER NOT NULL DEFAULT 0 CHECK(spawn_count>=0),
 event_seq INTEGER NOT NULL DEFAULT 0 CHECK(event_seq>=0),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE TABLE IF NOT EXISTS sharika_ocean_hunter_fish(
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 uid INTEGER NOT NULL CHECK(uid>0),
 fish_id TEXT NOT NULL,
 mult INTEGER NOT NULL CHECK(mult BETWEEN 2 AND 100),
 path_json TEXT NOT NULL CHECK(json_valid(path_json)),
 t0_ms INTEGER NOT NULL,
 dur_ms INTEGER NOT NULL CHECK(dur_ms>0),
 created_seq INTEGER NOT NULL CHECK(created_seq>0),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','caught','expired')),
 caught_by_shot_id TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 PRIMARY KEY(user_uid,uid),
 UNIQUE(user_uid,created_seq)
);
CREATE UNIQUE INDEX IF NOT EXISTS ocean_fish_claim_once ON sharika_ocean_hunter_fish(caught_by_shot_id) WHERE caught_by_shot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ocean_fish_events ON sharika_ocean_hunter_fish(user_uid,created_seq);
CREATE INDEX IF NOT EXISTS ocean_fish_alive ON sharika_ocean_hunter_fish(user_uid,status,t0_ms);
CREATE TABLE IF NOT EXISTS sharika_ocean_hunter_shots(
 shot_id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 10 AND 10000),
 table_id TEXT NOT NULL CHECK(table_id IN ('beginner','normal','vip')),
 angle REAL NOT NULL CHECK(angle BETWEEN -1.4 AND 1.4),
 lock_uid INTEGER,
 fired_ms INTEGER NOT NULL,
 request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
 status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','caught','missed','expired')),
 fish_uid INTEGER,
 payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=1000000),
 settled_at TEXT,
 UNIQUE(user_uid,request_id),
 CHECK((status='accepted' AND payout=0 AND settled_at IS NULL) OR
       (status='caught' AND payout>0 AND fish_uid IS NOT NULL AND settled_at IS NOT NULL) OR
       (status='missed' AND payout=0 AND settled_at IS NOT NULL) OR
       (status='expired' AND payout=0 AND settled_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ocean_shots_user ON sharika_ocean_hunter_shots(user_uid,fired_ms DESC);
CREATE TABLE IF NOT EXISTS sharika_ocean_hunter_records(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 shot_id TEXT NOT NULL UNIQUE REFERENCES sharika_ocean_hunter_shots(shot_id),
 fish_id TEXT NOT NULL,
 mult INTEGER NOT NULL,
 bet INTEGER NOT NULL,
 win INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS ocean_records_user ON sharika_ocean_hunter_records(user_uid,id DESC);

CREATE TRIGGER IF NOT EXISTS ocean_shot_validate
BEFORE INSERT ON sharika_ocean_hunter_shots
BEGIN
 SELECT RAISE(ABORT,'ocean_user_ineligible') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
 SELECT RAISE(ABORT,'ocean_table_mismatch') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_ocean_hunter_sessions WHERE user_uid=NEW.user_uid AND table_id=NEW.table_id);
 SELECT RAISE(ABORT,'ocean_invalid_bet') WHERE
  (NEW.table_id='beginner' AND (NEW.amount<10 OR NEW.amount>100 OR NEW.amount%10<>0)) OR
  (NEW.table_id='normal' AND (NEW.amount<100 OR NEW.amount>1000 OR NEW.amount%100<>0)) OR
  (NEW.table_id='vip' AND (NEW.amount<1000 OR NEW.amount>10000 OR NEW.amount%1000<>0));
 SELECT RAISE(ABORT,'ocean_bullet_limit') WHERE
  (SELECT COUNT(*) FROM sharika_ocean_hunter_shots WHERE user_uid=NEW.user_uid
   AND status='accepted' AND fired_ms>NEW.fired_ms-12000)>=20;
END;
CREATE TRIGGER IF NOT EXISTS ocean_shot_debit
AFTER INSERT ON sharika_ocean_hunter_shots
BEGIN
 UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0 AND coins>=NEW.amount;
 SELECT RAISE(ABORT,'ocean_insufficient_coins') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',-NEW.amount,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'ocean_hunter_shot','ocean:shot:'||NEW.shot_id);
END;
CREATE TRIGGER IF NOT EXISTS ocean_shot_payout
AFTER UPDATE OF status ON sharika_ocean_hunter_shots
WHEN OLD.status='accepted' AND NEW.status='caught' AND NEW.payout>0
BEGIN
 SELECT RAISE(ABORT,'ocean_fish_claim_lost') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_ocean_hunter_fish WHERE user_uid=NEW.user_uid AND uid=NEW.fish_uid AND status='caught' AND caught_by_shot_id=NEW.shot_id);
 UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid;
 SELECT RAISE(ABORT,'ocean_payout_user_missing') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',NEW.payout,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'ocean_hunter_catch','ocean:catch:'||NEW.shot_id);
 INSERT INTO sharika_ocean_hunter_records(user_uid,shot_id,fish_id,mult,bet,win)
 SELECT NEW.user_uid,NEW.shot_id,f.fish_id,f.mult,NEW.amount,NEW.payout
 FROM sharika_ocean_hunter_fish f WHERE f.user_uid=NEW.user_uid AND f.uid=NEW.fish_uid;
END;
CREATE TRIGGER IF NOT EXISTS ocean_shot_expire_validate
BEFORE UPDATE OF status ON sharika_ocean_hunter_shots
WHEN OLD.status='accepted' AND NEW.status='expired'
BEGIN
 SELECT RAISE(ABORT,'ocean_refund_too_early') WHERE
  OLD.fired_ms+12000>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
END;
CREATE TRIGGER IF NOT EXISTS ocean_shot_refund
AFTER UPDATE OF status ON sharika_ocean_hunter_shots
WHEN OLD.status='accepted' AND NEW.status='expired'
BEGIN
 UPDATE sharika_users SET coins=coins+NEW.amount,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid;
 SELECT RAISE(ABORT,'ocean_refund_user_missing') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid, 'coins',NEW.amount,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'ocean_hunter_shot_refund','ocean:refund:'||NEW.shot_id);
END;

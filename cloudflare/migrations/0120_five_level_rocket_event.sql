-- Five-level Rocket Launcher, staging only. Additive; default OFF.
-- All thresholds are verified settled ordinary gift transactions (no wagers).
-- Historical users, wallets, gifts, club and room rows are unchanged.
CREATE TABLE IF NOT EXISTS sharika_rocket_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  campaign_id INTEGER NOT NULL DEFAULT 1 CHECK(campaign_id>0),
  target_1 INTEGER NOT NULL DEFAULT 1000000 CHECK(target_1>0),
  target_2 INTEGER NOT NULL DEFAULT 5000000 CHECK(target_2>target_1),
  target_3 INTEGER NOT NULL DEFAULT 20000000 CHECK(target_3>target_2),
  target_4 INTEGER NOT NULL DEFAULT 50000000 CHECK(target_4>target_3),
  target_5 INTEGER NOT NULL DEFAULT 100000000 CHECK(target_5>target_4),
  reward_1 INTEGER NOT NULL DEFAULT 100000 CHECK(reward_1 BETWEEN 0 AND 1000000),
  reward_2 INTEGER NOT NULL DEFAULT 250000 CHECK(reward_2 BETWEEN 0 AND 1000000),
  reward_3 INTEGER NOT NULL DEFAULT 500000 CHECK(reward_3 BETWEEN 0 AND 1000000),
  reward_4 INTEGER NOT NULL DEFAULT 750000 CHECK(reward_4 BETWEEN 0 AND 1000000),
  reward_5 INTEGER NOT NULL DEFAULT 1000000 CHECK(reward_5 BETWEEN 0 AND 1000000),
  hold_seconds INTEGER NOT NULL DEFAULT 30 CHECK(hold_seconds BETWEEN 10 AND 90),
  min_claims INTEGER NOT NULL DEFAULT 10 CHECK(min_claims BETWEEN 2 AND 100),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
INSERT OR IGNORE INTO sharika_rocket_settings(id,enabled) VALUES(1,0);

CREATE TABLE IF NOT EXISTS sharika_rocket_room_progress (
  room_id TEXT NOT NULL REFERENCES sharika_rooms(id),
  campaign_id INTEGER NOT NULL,
  total_coins INTEGER NOT NULL DEFAULT 0 CHECK(total_coins>=0),
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY(room_id,campaign_id)
);
CREATE TABLE IF NOT EXISTS sharika_rocket_contributions (
  transaction_id INTEGER PRIMARY KEY REFERENCES sharika_gift_transactions(id),
  room_id TEXT NOT NULL REFERENCES sharika_rooms(id),
  campaign_id INTEGER NOT NULL,
  total_coins INTEGER NOT NULL CHECK(total_coins>0),
  created_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sharika_rocket_launches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES sharika_rooms(id),
  campaign_id INTEGER NOT NULL,
  level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 5),
  required_coins INTEGER NOT NULL CHECK(required_coins>0),
  reward_pool_coins INTEGER NOT NULL CHECK(reward_pool_coins BETWEEN 0 AND 1000000),
  starts_at_ms INTEGER NOT NULL,
  closes_at_ms INTEGER NOT NULL,
  ends_at_ms INTEGER NOT NULL,
  settled_at_ms INTEGER,
  UNIQUE(room_id,campaign_id,level),
  CHECK(closes_at_ms>starts_at_ms AND ends_at_ms>closes_at_ms)
);
CREATE INDEX IF NOT EXISTS sharika_rocket_launch_active
  ON sharika_rocket_launches(starts_at_ms,ends_at_ms);
CREATE TABLE IF NOT EXISTS sharika_rocket_claims (
  launch_id INTEGER NOT NULL REFERENCES sharika_rocket_launches(id),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  claimed_at_ms INTEGER NOT NULL,
  PRIMARY KEY(launch_id,auth_uid)
);
CREATE INDEX IF NOT EXISTS sharika_rocket_claims_lookup
  ON sharika_rocket_claims(launch_id,claimed_at_ms);
CREATE TABLE IF NOT EXISTS sharika_rocket_awards (
  launch_id INTEGER NOT NULL REFERENCES sharika_rocket_launches(id),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  coins INTEGER NOT NULL CHECK(coins>0 AND coins<=1000000),
  awarded_at_ms INTEGER NOT NULL,
  PRIMARY KEY(launch_id,auth_uid)
);

-- A gift counts only once because contribution.transaction_id is unique.
-- The AFTER INSERT trigger keeps totals and all five threshold transitions
-- in the same D1 transaction as the user's verified gift debit.
CREATE TRIGGER IF NOT EXISTS sharika_rocket_contribute
AFTER INSERT ON sharika_rocket_contributions
BEGIN
  INSERT OR IGNORE INTO sharika_rocket_room_progress
    (room_id,campaign_id,total_coins,updated_at_ms)
    VALUES(NEW.room_id,NEW.campaign_id,0,NEW.created_at_ms);
  UPDATE sharika_rocket_room_progress
    SET total_coins=total_coins+NEW.total_coins,updated_at_ms=NEW.created_at_ms
    WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id;
  INSERT OR IGNORE INTO sharika_rocket_launches
    (room_id,campaign_id,level,required_coins,reward_pool_coins,starts_at_ms,closes_at_ms,ends_at_ms)
    SELECT NEW.room_id,NEW.campaign_id,1,s.target_1,s.reward_1,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0)),
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+2)*1000,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+5)*1000
    FROM sharika_rocket_settings s JOIN sharika_rocket_room_progress p
      ON p.room_id=NEW.room_id AND p.campaign_id=NEW.campaign_id
    WHERE s.id=1 AND s.enabled=1 AND s.campaign_id=NEW.campaign_id
      AND p.total_coins>=s.target_1
      AND p.total_coins-NEW.total_coins<s.target_1;
  INSERT OR IGNORE INTO sharika_rocket_launches
    (room_id,campaign_id,level,required_coins,reward_pool_coins,starts_at_ms,closes_at_ms,ends_at_ms)
    SELECT NEW.room_id,NEW.campaign_id,2,s.target_2,s.reward_2,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0)),
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+2)*1000,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+5)*1000
    FROM sharika_rocket_settings s JOIN sharika_rocket_room_progress p
      ON p.room_id=NEW.room_id AND p.campaign_id=NEW.campaign_id
    WHERE s.id=1 AND s.enabled=1 AND s.campaign_id=NEW.campaign_id
      AND p.total_coins>=s.target_2
      AND p.total_coins-NEW.total_coins<s.target_2;
  INSERT OR IGNORE INTO sharika_rocket_launches
    (room_id,campaign_id,level,required_coins,reward_pool_coins,starts_at_ms,closes_at_ms,ends_at_ms)
    SELECT NEW.room_id,NEW.campaign_id,3,s.target_3,s.reward_3,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0)),
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+2)*1000,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+5)*1000
    FROM sharika_rocket_settings s JOIN sharika_rocket_room_progress p
      ON p.room_id=NEW.room_id AND p.campaign_id=NEW.campaign_id
    WHERE s.id=1 AND s.enabled=1 AND s.campaign_id=NEW.campaign_id
      AND p.total_coins>=s.target_3
      AND p.total_coins-NEW.total_coins<s.target_3;
  INSERT OR IGNORE INTO sharika_rocket_launches
    (room_id,campaign_id,level,required_coins,reward_pool_coins,starts_at_ms,closes_at_ms,ends_at_ms)
    SELECT NEW.room_id,NEW.campaign_id,4,s.target_4,s.reward_4,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0)),
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+2)*1000,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+5)*1000
    FROM sharika_rocket_settings s JOIN sharika_rocket_room_progress p
      ON p.room_id=NEW.room_id AND p.campaign_id=NEW.campaign_id
    WHERE s.id=1 AND s.enabled=1 AND s.campaign_id=NEW.campaign_id
      AND p.total_coins>=s.target_4
      AND p.total_coins-NEW.total_coins<s.target_4;
  INSERT OR IGNORE INTO sharika_rocket_launches
    (room_id,campaign_id,level,required_coins,reward_pool_coins,starts_at_ms,closes_at_ms,ends_at_ms)
    SELECT NEW.room_id,NEW.campaign_id,5,s.target_5,s.reward_5,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0)),
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+2)*1000,
      MAX(NEW.created_at_ms,COALESCE((SELECT MAX(ends_at_ms)+3000 FROM sharika_rocket_launches WHERE room_id=NEW.room_id AND campaign_id=NEW.campaign_id),0))+(s.hold_seconds+5)*1000
    FROM sharika_rocket_settings s JOIN sharika_rocket_room_progress p
      ON p.room_id=NEW.room_id AND p.campaign_id=NEW.campaign_id
    WHERE s.id=1 AND s.enabled=1 AND s.campaign_id=NEW.campaign_id
      AND p.total_coins>=s.target_5
      AND p.total_coins-NEW.total_coins<s.target_5;
END;

-- One immutable award row means one possible wallet credit. This trigger
-- atomically validates eligibility, credits virtual coins and adds a receipt.
CREATE TRIGGER IF NOT EXISTS sharika_rocket_award_credit
AFTER INSERT ON sharika_rocket_awards
BEGIN
  SELECT RAISE(ABORT,'rocket_claim_missing')
    WHERE NOT EXISTS (SELECT 1 FROM sharika_rocket_claims c
      JOIN sharika_rocket_launches l ON l.id=c.launch_id
      WHERE c.launch_id=NEW.launch_id AND c.auth_uid=NEW.auth_uid
      AND NEW.awarded_at_ms>=l.ends_at_ms AND NEW.coins<=l.reward_pool_coins);
  -- Since this is AFTER INSERT the sum includes NEW; the entire statement
  -- is rolled back if a concurrent or mistaken grant exceeds the pool.
  SELECT RAISE(ABORT,'rocket_reward_pool_exceeded')
    WHERE (SELECT COALESCE(SUM(a.coins),0) FROM sharika_rocket_awards a
      WHERE a.launch_id=NEW.launch_id)>
      (SELECT reward_pool_coins FROM sharika_rocket_launches WHERE id=NEW.launch_id);
  UPDATE sharika_users SET coins=coins+NEW.coins,updated_at=datetime('now')
    WHERE auth_uid=NEW.auth_uid AND status='active'
      AND coins<=1000000000000-NEW.coins;
  SELECT RAISE(ABORT,'rocket_wallet_limit') WHERE changes()<>1;
  INSERT INTO sharika_wallet_ledger
    (auth_uid,currency,delta,balance_after,reason,request_id)
    SELECT NEW.auth_uid,'coins',NEW.coins,coins,'rocket_event_reward',
      'rocket:'||NEW.launch_id||':'||public_no
    FROM sharika_users WHERE auth_uid=NEW.auth_uid;
END;
CREATE TRIGGER IF NOT EXISTS sharika_rocket_award_immutable_update
  BEFORE UPDATE ON sharika_rocket_awards
  BEGIN SELECT RAISE(ABORT,'rocket_award_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_rocket_award_immutable_delete
  BEFORE DELETE ON sharika_rocket_awards
  BEGIN SELECT RAISE(ABORT,'rocket_award_immutable'); END;

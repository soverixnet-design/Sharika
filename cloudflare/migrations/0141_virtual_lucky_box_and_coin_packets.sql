-- Play virtual-only Lucky Box points ledger and virtual Coin Lucky Bag packets
-- (1.0.41). New tables only; nothing here reads or writes sharika_users.coins,
-- sharika_wallet_ledger, or any wallet trigger. Practice points/coins are
-- non-redeemable play money in the isolated Play D1 and can never be cashed
-- out, exchanged, or carried to staging.
-- Apply to BOTH live D1s with the rest of the 1.0.41 migrations; the virtual
-- handlers only run when SHARIKA_PLAY_VIRTUAL_ONLY='true', so on staging
-- these tables stay empty.

-- Virtual Lucky Box: one row per virtual open. Practice points only.
CREATE TABLE IF NOT EXISTS sharika_virtual_lucky_box_claims (
  request_id TEXT PRIMARY KEY CHECK(length(request_id) BETWEEN 12 AND 80),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  practice_points INTEGER NOT NULL CHECK(practice_points>0),
  opened_at_ms INTEGER NOT NULL CHECK(opened_at_ms>0),
  next_open_at_ms INTEGER NOT NULL CHECK(next_open_at_ms>opened_at_ms)
);
CREATE INDEX IF NOT EXISTS sharika_virtual_lucky_box_claims_user_time
  ON sharika_virtual_lucky_box_claims(auth_uid,opened_at_ms DESC);

-- Virtual Coin Lucky Bag: per-user non-redeemable practice-coin balance.
-- A first-time sender is granted 1,000 practice coins once (see the send
-- trigger below); the grant is play money only and lives in this table.
CREATE TABLE IF NOT EXISTS sharika_virtual_balances (
  auth_uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid),
  practice_coins INTEGER NOT NULL DEFAULT 0 CHECK(practice_coins>=0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sharika_virtual_packet_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  max_amount INTEGER NOT NULL DEFAULT 1000 CHECK(max_amount BETWEEN 10 AND 1000),
  max_recipients INTEGER NOT NULL DEFAULT 20 CHECK(max_recipients BETWEEN 1 AND 20),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO sharika_virtual_packet_settings(id,enabled) VALUES(1,1);

CREATE TABLE IF NOT EXISTS sharika_virtual_packets (
  packet_id TEXT PRIMARY KEY CHECK(length(packet_id) BETWEEN 12 AND 80),
  room_id TEXT NOT NULL REFERENCES sharika_rooms(id),
  sender_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  mode TEXT NOT NULL CHECK(mode IN ('random','ordinary')),
  note TEXT NOT NULL DEFAULT 'Good luck!' CHECK(length(note)<=80),
  total_coins INTEGER NOT NULL CHECK(total_coins BETWEEN 10 AND 1000),
  remaining_coins INTEGER NOT NULL CHECK(remaining_coins>=0 AND remaining_coins<=total_coins),
  recipient_count INTEGER NOT NULL CHECK(recipient_count BETWEEN 1 AND 20),
  claimed_count INTEGER NOT NULL DEFAULT 0 CHECK(claimed_count BETWEEN 0 AND recipient_count),
  created_at_ms INTEGER NOT NULL,
  opens_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','expired')),
  CHECK(opens_at_ms=created_at_ms+5000),
  CHECK(expires_at_ms=created_at_ms+3600000),
  CHECK(remaining_coins>=recipient_count-claimed_count OR remaining_coins=0)
);
CREATE INDEX IF NOT EXISTS sharika_virtual_packets_room_time
  ON sharika_virtual_packets(room_id,created_at_ms DESC);

CREATE TABLE IF NOT EXISTS sharika_virtual_packet_claims (
  packet_id TEXT NOT NULL REFERENCES sharika_virtual_packets(packet_id),
  recipient_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  claim_request_id TEXT NOT NULL UNIQUE CHECK(length(claim_request_id) BETWEEN 12 AND 80),
  coins INTEGER NOT NULL CHECK(coins BETWEEN 1 AND 1000),
  claimed_at_ms INTEGER NOT NULL,
  PRIMARY KEY(packet_id,recipient_uid)
);
CREATE INDEX IF NOT EXISTS sharika_virtual_claims_packet_time
  ON sharika_virtual_packet_claims(packet_id,claimed_at_ms);

CREATE TABLE IF NOT EXISTS sharika_virtual_packet_refunds (
  packet_id TEXT PRIMARY KEY REFERENCES sharika_virtual_packets(packet_id),
  sender_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  coins INTEGER NOT NULL CHECK(coins BETWEEN 1 AND 1000),
  refunded_at_ms INTEGER NOT NULL
);

-- Do not allow an unfunded packet or a second concurrently-active packet.
-- AFTER INSERT means duplicate packet IDs cannot cause a second debit.
-- The debit/credit below touch ONLY sharika_virtual_balances: the real
-- wallet (sharika_users.coins / sharika_wallet_ledger) is never referenced.
CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_send_settle
AFTER INSERT ON sharika_virtual_packets
BEGIN
  SELECT RAISE(ABORT,'virtual_packet_disabled')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_virtual_packet_settings
      WHERE id=1 AND enabled=1 AND NEW.total_coins<=max_amount
      AND NEW.recipient_count<=max_recipients);
  SELECT RAISE(ABORT,'virtual_packet_invalid_sender')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_users u
      JOIN sharika_room_members m ON m.user_id=u.auth_uid
      WHERE u.auth_uid=NEW.sender_uid AND u.status='active' AND m.room_id=NEW.room_id);
  SELECT RAISE(ABORT,'virtual_packet_other_active')
    WHERE EXISTS(SELECT 1 FROM sharika_virtual_packets p
      WHERE p.room_id=NEW.room_id AND p.packet_id<>NEW.packet_id
      AND p.status='active' AND p.expires_at_ms>NEW.created_at_ms);
  SELECT RAISE(ABORT,'virtual_packet_invalid_amount')
    WHERE NEW.remaining_coins<>NEW.total_coins OR NEW.claimed_count<>0;
  -- One-time 1,000 practice-coin starting grant for a first-time sender.
  INSERT OR IGNORE INTO sharika_virtual_balances(auth_uid,practice_coins)
    VALUES(NEW.sender_uid,1000);
  UPDATE sharika_virtual_balances SET practice_coins=practice_coins-NEW.total_coins,
    updated_at=datetime('now')
    WHERE auth_uid=NEW.sender_uid AND practice_coins>=NEW.total_coins;
  SELECT RAISE(ABORT,'virtual_packet_insufficient_balance') WHERE changes()<>1;
END;

-- A claim is an indivisible packet decrement and practice-coin credit.
-- Competing claims for the last slot are serialized by D1: only one can pass.
CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_claim_settle
AFTER INSERT ON sharika_virtual_packet_claims
BEGIN
  SELECT RAISE(ABORT,'virtual_packet_invalid_recipient')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_virtual_packets p
      JOIN sharika_room_members m ON m.room_id=p.room_id AND m.user_id=NEW.recipient_uid
      JOIN sharika_users u ON u.auth_uid=NEW.recipient_uid
      WHERE p.packet_id=NEW.packet_id AND u.status='active'
      AND p.sender_uid<>NEW.recipient_uid);
  UPDATE sharika_virtual_packets
    SET remaining_coins=remaining_coins-NEW.coins,
      claimed_count=claimed_count+1,
      status=CASE WHEN claimed_count+1=recipient_count OR remaining_coins=NEW.coins
        THEN 'completed' ELSE 'active' END
    WHERE packet_id=NEW.packet_id AND status='active'
      AND NEW.claimed_at_ms>=opens_at_ms AND NEW.claimed_at_ms<expires_at_ms
      AND claimed_count<recipient_count
      AND remaining_coins>=NEW.coins+(recipient_count-claimed_count-1);
  SELECT RAISE(ABORT,'virtual_packet_claim_closed') WHERE changes()<>1;
  INSERT OR IGNORE INTO sharika_virtual_balances(auth_uid,practice_coins)
    VALUES(NEW.recipient_uid,0);
  UPDATE sharika_virtual_balances SET practice_coins=practice_coins+NEW.coins,
    updated_at=datetime('now')
    WHERE auth_uid=NEW.recipient_uid
      AND practice_coins<=9007199254740991-NEW.coins;
  SELECT RAISE(ABORT,'virtual_packet_recipient_balance_overflow') WHERE changes()<>1;
END;

-- Expired unclaimed practice coins return once to the original sender,
-- never the claimant.
CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_refund_settle
AFTER INSERT ON sharika_virtual_packet_refunds
BEGIN
  SELECT RAISE(ABORT,'virtual_packet_invalid_refund')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_virtual_packets p
      WHERE p.packet_id=NEW.packet_id AND p.sender_uid=NEW.sender_uid
      AND p.status='active' AND p.expires_at_ms<=NEW.refunded_at_ms
      AND p.remaining_coins=NEW.coins);
  UPDATE sharika_virtual_packets SET remaining_coins=0,status='expired'
    WHERE packet_id=NEW.packet_id;
  INSERT OR IGNORE INTO sharika_virtual_balances(auth_uid,practice_coins)
    VALUES(NEW.sender_uid,0);
  UPDATE sharika_virtual_balances SET practice_coins=practice_coins+NEW.coins,
    updated_at=datetime('now')
    WHERE auth_uid=NEW.sender_uid
      AND practice_coins<=9007199254740991-NEW.coins;
  SELECT RAISE(ABORT,'virtual_packet_refund_balance_blocked') WHERE changes()<>1;
END;

CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_claim_no_change
BEFORE UPDATE ON sharika_virtual_packet_claims
BEGIN SELECT RAISE(ABORT,'virtual_packet_claim_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_claim_no_delete
BEFORE DELETE ON sharika_virtual_packet_claims
BEGIN SELECT RAISE(ABORT,'virtual_packet_claim_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_refund_no_change
BEFORE UPDATE ON sharika_virtual_packet_refunds
BEGIN SELECT RAISE(ABORT,'virtual_packet_refund_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_virtual_packet_refund_no_delete
BEFORE DELETE ON sharika_virtual_packet_refunds
BEGIN SELECT RAISE(ABORT,'virtual_packet_refund_immutable'); END;

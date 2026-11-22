-- Staging-only, disabled-by-default, server-authoritative virtual coin packets.
-- New tables only; no existing room, user, coin, or ledger records are reset.
-- The wallet is debited atomically when a packet is created. Claims and
-- expiration refunds are settled by SQLite triggers in the same D1 statement.
CREATE TABLE IF NOT EXISTS sharika_coin_packet_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  max_amount INTEGER NOT NULL DEFAULT 1000000 CHECK(max_amount BETWEEN 500 AND 1000000),
  max_recipients INTEGER NOT NULL DEFAULT 20 CHECK(max_recipients BETWEEN 1 AND 20),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO sharika_coin_packet_settings(id,enabled) VALUES(1,0);

CREATE TABLE IF NOT EXISTS sharika_coin_packets (
  packet_id TEXT PRIMARY KEY CHECK(length(packet_id) BETWEEN 12 AND 80),
  room_id TEXT NOT NULL REFERENCES sharika_rooms(id),
  sender_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  mode TEXT NOT NULL CHECK(mode IN ('random','ordinary')),
  note TEXT NOT NULL DEFAULT 'Good luck!' CHECK(length(note)<=80),
  total_coins INTEGER NOT NULL CHECK(total_coins BETWEEN 500 AND 1000000),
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
CREATE INDEX IF NOT EXISTS sharika_coin_packets_room_time
  ON sharika_coin_packets(room_id,created_at_ms DESC);

CREATE TABLE IF NOT EXISTS sharika_coin_packet_claims (
  packet_id TEXT NOT NULL REFERENCES sharika_coin_packets(packet_id),
  recipient_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  claim_request_id TEXT NOT NULL UNIQUE CHECK(length(claim_request_id) BETWEEN 12 AND 80),
  coins INTEGER NOT NULL CHECK(coins BETWEEN 1 AND 1000000),
  claimed_at_ms INTEGER NOT NULL,
  PRIMARY KEY(packet_id,recipient_uid)
);
CREATE INDEX IF NOT EXISTS sharika_coin_claims_packet_time
  ON sharika_coin_packet_claims(packet_id,claimed_at_ms);

CREATE TABLE IF NOT EXISTS sharika_coin_packet_refunds (
  packet_id TEXT PRIMARY KEY REFERENCES sharika_coin_packets(packet_id),
  sender_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  coins INTEGER NOT NULL CHECK(coins BETWEEN 1 AND 1000000),
  refunded_at_ms INTEGER NOT NULL
);

-- Do not allow an unfunded packet or a second concurrently-active packet.
-- AFTER INSERT means duplicate packet IDs cannot cause a second debit.
CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_send_settle
AFTER INSERT ON sharika_coin_packets
BEGIN
  SELECT RAISE(ABORT,'coin_packet_disabled')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_coin_packet_settings
      WHERE id=1 AND enabled=1 AND NEW.total_coins<=max_amount
      AND NEW.recipient_count<=max_recipients);
  SELECT RAISE(ABORT,'coin_packet_invalid_sender')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_users u
      JOIN sharika_room_members m ON m.user_id=u.auth_uid
      WHERE u.auth_uid=NEW.sender_uid AND u.status='active' AND m.room_id=NEW.room_id);
  SELECT RAISE(ABORT,'coin_packet_other_active')
    WHERE EXISTS(SELECT 1 FROM sharika_coin_packets p
      WHERE p.room_id=NEW.room_id AND p.packet_id<>NEW.packet_id
      AND p.status='active' AND p.expires_at_ms>NEW.created_at_ms);
  SELECT RAISE(ABORT,'coin_packet_invalid_amount')
    WHERE NEW.remaining_coins<>NEW.total_coins OR NEW.claimed_count<>0;
  UPDATE sharika_users SET coins=coins-NEW.total_coins,updated_at=datetime('now')
    WHERE auth_uid=NEW.sender_uid AND status='active' AND coins>=NEW.total_coins;
  SELECT RAISE(ABORT,'coin_packet_insufficient_balance') WHERE changes()<>1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
    SELECT NEW.sender_uid,'coins',-NEW.total_coins,coins,'coin_packet_send',
      'coin-packet-send:'||NEW.packet_id FROM sharika_users WHERE auth_uid=NEW.sender_uid;
END;

-- A claim is an indivisible packet decrement, wallet credit and ledger write.
-- Competing claims for the last slot are serialized by D1: only one can pass.
CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_claim_settle
AFTER INSERT ON sharika_coin_packet_claims
BEGIN
  SELECT RAISE(ABORT,'coin_packet_invalid_recipient')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_coin_packets p
      JOIN sharika_room_members m ON m.room_id=p.room_id AND m.user_id=NEW.recipient_uid
      JOIN sharika_users u ON u.auth_uid=NEW.recipient_uid
      WHERE p.packet_id=NEW.packet_id AND u.status='active'
      AND p.sender_uid<>NEW.recipient_uid);
  UPDATE sharika_coin_packets
    SET remaining_coins=remaining_coins-NEW.coins,
      claimed_count=claimed_count+1,
      status=CASE WHEN claimed_count+1=recipient_count OR remaining_coins=NEW.coins
        THEN 'completed' ELSE 'active' END
    WHERE packet_id=NEW.packet_id AND status='active'
      AND NEW.claimed_at_ms>=opens_at_ms AND NEW.claimed_at_ms<expires_at_ms
      AND claimed_count<recipient_count
      AND remaining_coins>=NEW.coins+(recipient_count-claimed_count-1);
  SELECT RAISE(ABORT,'coin_packet_claim_closed') WHERE changes()<>1;
  UPDATE sharika_users SET coins=coins+NEW.coins,updated_at=datetime('now')
    WHERE auth_uid=NEW.recipient_uid AND status='active'
      AND coins<=9007199254740991-NEW.coins;
  SELECT RAISE(ABORT,'coin_packet_recipient_balance_overflow') WHERE changes()<>1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
    SELECT NEW.recipient_uid,'coins',NEW.coins,coins,'coin_packet_claim',
      'coin-packet-claim:'||NEW.claim_request_id
      FROM sharika_users WHERE auth_uid=NEW.recipient_uid;
END;

-- Expired unclaimed coins return once to the original sender, never the claimant.
CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_refund_settle
AFTER INSERT ON sharika_coin_packet_refunds
BEGIN
  SELECT RAISE(ABORT,'coin_packet_invalid_refund')
    WHERE NOT EXISTS(SELECT 1 FROM sharika_coin_packets p
      WHERE p.packet_id=NEW.packet_id AND p.sender_uid=NEW.sender_uid
      AND p.status='active' AND p.expires_at_ms<=NEW.refunded_at_ms
      AND p.remaining_coins=NEW.coins);
  UPDATE sharika_coin_packets SET remaining_coins=0,status='expired'
    WHERE packet_id=NEW.packet_id;
  -- Escrow remains owned by the sender even if the account is later suspended.
  -- Keep the wallet's normal authorization checks independent of this refund.
  UPDATE sharika_users SET coins=coins+NEW.coins,updated_at=datetime('now')
    WHERE auth_uid=NEW.sender_uid
      AND coins<=9007199254740991-NEW.coins;
  SELECT RAISE(ABORT,'coin_packet_refund_balance_blocked') WHERE changes()<>1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
    SELECT NEW.sender_uid,'coins',NEW.coins,coins,'coin_packet_refund',
      'coin-packet-refund:'||NEW.packet_id
    FROM sharika_users WHERE auth_uid=NEW.sender_uid;
END;

CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_claim_no_change
BEFORE UPDATE ON sharika_coin_packet_claims
BEGIN SELECT RAISE(ABORT,'coin_packet_claim_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_claim_no_delete
BEFORE DELETE ON sharika_coin_packet_claims
BEGIN SELECT RAISE(ABORT,'coin_packet_claim_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_refund_no_change
BEFORE UPDATE ON sharika_coin_packet_refunds
BEGIN SELECT RAISE(ABORT,'coin_packet_refund_immutable'); END;
CREATE TRIGGER IF NOT EXISTS sharika_coin_packet_refund_no_delete
BEFORE DELETE ON sharika_coin_packet_refunds
BEGIN SELECT RAISE(ABORT,'coin_packet_refund_immutable'); END;

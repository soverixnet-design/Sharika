-- Sharika hosted-game wallet schema for the existing canonical D1 wallet.
-- Prepared after read-only comparison of sharika-staging and sharika-production.
-- This migration creates only launch/session/receipt tables, indexes and triggers.
-- It deliberately does NOT enable any game integration or alter existing balances.
-- Production remains untouched until an explicitly approved release.

CREATE TABLE sharika_game_launch_sessions (
  id TEXT PRIMARY KEY,
  ticket_hash TEXT NOT NULL UNIQUE,
  game_slug TEXT NOT NULL REFERENCES sharika_game_integrations(game_slug),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  room_id TEXT REFERENCES sharika_rooms(id),
  match_id TEXT,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  table_id TEXT NOT NULL DEFAULT 'main' CHECK(length(table_id) BETWEEN 1 AND 40),
  game_mode TEXT NOT NULL DEFAULT 'room' CHECK(game_mode IN ('room','center')),
  CHECK(consumed_at IS NULL OR consumed_at>0),
  CHECK((game_mode='room' AND room_id IS NOT NULL) OR (game_mode='center' AND room_id IS NULL))
);

CREATE TABLE sharika_hosted_game_sessions (
  id TEXT PRIMARY KEY,
  launch_session_id TEXT NOT NULL UNIQUE,
  session_hash TEXT NOT NULL UNIQUE,
  game_slug TEXT NOT NULL,
  auth_uid TEXT NOT NULL,
  room_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  game_mode TEXT NOT NULL CHECK(game_mode IN ('room','center')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK((game_mode='center' AND room_id='center') OR (game_mode='room' AND length(room_id)>0))
);

CREATE TABLE sharika_hosted_game_transactions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sharika_hosted_game_sessions(id),
  game_slug TEXT NOT NULL REFERENCES sharika_game_integrations(game_slug),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  round_id TEXT NOT NULL CHECK(length(round_id) BETWEEN 1 AND 100),
  action TEXT NOT NULL CHECK(action IN ('debit','credit')),
  amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount BETWEEN 1 AND 250000000000000),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  balance_after INTEGER CHECK(balance_after IS NULL OR balance_after>=0),
  created_at INTEGER NOT NULL,
  UNIQUE(auth_uid,game_slug,request_id)
);

CREATE INDEX idx_hosted_game_sessions_slug_expiry
  ON sharika_hosted_game_sessions(game_slug,expires_at);
CREATE INDEX idx_hosted_game_sessions_user_expiry
  ON sharika_hosted_game_sessions(auth_uid,expires_at);
CREATE INDEX idx_hosted_game_tx_user_round
  ON sharika_hosted_game_transactions(auth_uid,game_slug,round_id,created_at);

CREATE TRIGGER hosted_game_tx_validate
BEFORE INSERT ON sharika_hosted_game_transactions
BEGIN
  SELECT RAISE(ABORT,'hosted_game_session_invalid') WHERE NOT EXISTS (
    SELECT 1
    FROM sharika_hosted_game_sessions s
    JOIN sharika_game_integrations i ON i.game_slug=s.game_slug
    JOIN sharika_users u ON u.auth_uid=s.auth_uid
    LEFT JOIN sharika_room_members m ON m.room_id=s.room_id AND m.user_id=s.auth_uid
    WHERE s.id=NEW.session_id
      AND s.game_slug=NEW.game_slug
      AND s.auth_uid=NEW.auth_uid
      AND s.expires_at>CAST(strftime('%s','now') AS INTEGER)
      AND s.revoked_at IS NULL
      AND ((s.game_mode='center' AND s.room_id='center') OR (s.game_mode='room' AND m.user_id=s.auth_uid))
      AND i.enabled=1
      AND i.wallet_mode='sharika-coins'
      AND u.status='active'
      AND u.minor=0
  );
  SELECT RAISE(ABORT,'hosted_game_insufficient_coins')
    WHERE NEW.action='debit' AND NOT EXISTS (
      SELECT 1 FROM sharika_users
      WHERE auth_uid=NEW.auth_uid AND status='active'
        AND minor=0 AND coins>=NEW.amount
    );
  SELECT RAISE(ABORT,'hosted_game_wallet_limit')
    WHERE NEW.action='credit' AND NOT EXISTS (
      SELECT 1 FROM sharika_users
      WHERE auth_uid=NEW.auth_uid AND status='active'
        AND coins<=1000000000000-NEW.amount
    );
END;

CREATE TRIGGER hosted_game_tx_apply_wallet
AFTER INSERT ON sharika_hosted_game_transactions
BEGIN
  UPDATE sharika_users
    SET coins=CASE WHEN NEW.action='debit' THEN coins-NEW.amount ELSE coins+NEW.amount END,
        updated_at=datetime('now')
    WHERE auth_uid=NEW.auth_uid
      AND status='active'
      AND (NEW.action='credit' OR (minor=0 AND coins>=NEW.amount))
      AND (NEW.action='debit' OR coins<=1000000000000-NEW.amount);
  SELECT RAISE(ABORT,'hosted_game_wallet_apply_failed') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger
    (auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES (
    NEW.auth_uid,
    'coins',
    CASE WHEN NEW.action='debit' THEN -NEW.amount ELSE NEW.amount END,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid),
    CASE WHEN NEW.action='debit' THEN 'game_bet' ELSE 'game_win' END,
    'hosted-game:'||NEW.action||':'||NEW.game_slug||':'||NEW.request_id
  );
  UPDATE sharika_hosted_game_transactions
    SET balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid)
    WHERE id=NEW.id;
END;

CREATE TRIGGER trg_hosted_game_session_consume_ticket
AFTER INSERT ON sharika_hosted_game_sessions
BEGIN
  UPDATE sharika_game_launch_sessions
     SET consumed_at=NEW.created_at
   WHERE id=NEW.launch_session_id AND consumed_at IS NULL;
END;

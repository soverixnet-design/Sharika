-- Staging hosted-game wallet trigger repair.
-- Ensure the hosted-game schema exists in isolated migration-chain tests and fresh staging restores.
-- Existing staging tables are left unchanged by these CREATE IF NOT EXISTS statements.
CREATE TABLE IF NOT EXISTS sharika_game_launch_sessions (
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

CREATE TABLE IF NOT EXISTS sharika_hosted_game_sessions (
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

CREATE TABLE IF NOT EXISTS sharika_hosted_game_transactions (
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

-- The live trigger referenced sharika_users.updated_at, which is not present
-- in the Sharika users schema. Wallet mutations and ledger writes are applied
-- atomically by this trigger; the API service only inserts transaction rows.
ALTER TABLE sharika_hosted_game_transactions
  ADD COLUMN ledger_reason TEXT NOT NULL DEFAULT '';

DROP TRIGGER IF EXISTS hosted_game_tx_apply_wallet;

CREATE TRIGGER hosted_game_tx_apply_wallet
AFTER INSERT ON sharika_hosted_game_transactions
BEGIN
  UPDATE sharika_users
    SET coins=CASE WHEN NEW.action='debit' THEN coins-NEW.amount ELSE coins+NEW.amount END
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
    CASE
      WHEN NEW.ledger_reason!='' THEN NEW.ledger_reason
      WHEN NEW.action='debit' THEN 'game_bet'
      ELSE 'game_win'
    END,
    'hosted-game:'||NEW.action||':'||NEW.game_slug||':'||NEW.request_id
  );

  UPDATE sharika_hosted_game_transactions
    SET balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid)
    WHERE id=NEW.id;
END;

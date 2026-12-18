-- Original-debit-linked hosted-game refunds for Sharika Coins.
-- Apply only to sharika-staging after review; never run against production without approval.
CREATE TABLE IF NOT EXISTS sharika_hosted_game_refunds (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sharika_hosted_game_sessions(id),
  game_slug TEXT NOT NULL REFERENCES sharika_game_integrations(game_slug),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  round_id TEXT NOT NULL CHECK(length(round_id) BETWEEN 1 AND 100),
  original_debit_request_id TEXT NOT NULL CHECK(length(original_debit_request_id) BETWEEN 12 AND 80),
  amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount BETWEEN 1 AND 250000000000000),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  balance_after INTEGER CHECK(balance_after IS NULL OR balance_after>=0),
  created_at INTEGER NOT NULL,
  UNIQUE(auth_uid,game_slug,request_id)
);
CREATE INDEX IF NOT EXISTS idx_hosted_game_refund_original
  ON sharika_hosted_game_refunds(auth_uid,game_slug,original_debit_request_id);
CREATE TRIGGER IF NOT EXISTS hosted_game_refund_validate
BEFORE INSERT ON sharika_hosted_game_refunds
BEGIN
  SELECT RAISE(ABORT,'hosted_game_session_invalid') WHERE NOT EXISTS (
    SELECT 1 FROM sharika_hosted_game_sessions s
    JOIN sharika_game_integrations i ON i.game_slug=s.game_slug
    JOIN sharika_users u ON u.auth_uid=s.auth_uid
    LEFT JOIN sharika_room_members m ON m.room_id=s.room_id AND m.user_id=s.auth_uid
    WHERE s.id=NEW.session_id AND s.game_slug=NEW.game_slug AND s.auth_uid=NEW.auth_uid
      AND s.expires_at>CAST(strftime('%s','now') AS INTEGER) AND s.revoked_at IS NULL
      AND ((s.game_mode='center' AND s.room_id='center') OR (s.game_mode='room' AND m.user_id=s.auth_uid))
      AND i.enabled=1 AND i.wallet_mode='sharika-coins'
      AND u.status='active' AND u.minor=0
  );
  SELECT RAISE(ABORT,'hosted_game_refund_original_debit_missing') WHERE NOT EXISTS (
    SELECT 1 FROM sharika_hosted_game_transactions d
    WHERE d.auth_uid=NEW.auth_uid AND d.game_slug=NEW.game_slug
      AND d.session_id=NEW.session_id AND d.round_id=NEW.round_id
      AND d.action='debit' AND d.request_id=NEW.original_debit_request_id
  );
  SELECT RAISE(ABORT,'hosted_game_refund_over_limit') WHERE NEW.amount >
    COALESCE((
      SELECT d.amount - COALESCE((
        SELECT SUM(r.amount) FROM sharika_hosted_game_refunds r
        WHERE r.auth_uid=d.auth_uid AND r.game_slug=d.game_slug
          AND r.original_debit_request_id=d.request_id
      ),0)
      FROM sharika_hosted_game_transactions d
      WHERE d.auth_uid=NEW.auth_uid AND d.game_slug=NEW.game_slug
        AND d.session_id=NEW.session_id AND d.round_id=NEW.round_id
        AND d.action='debit' AND d.request_id=NEW.original_debit_request_id
    ),0);
  SELECT RAISE(ABORT,'hosted_game_wallet_limit') WHERE NOT EXISTS (
    SELECT 1 FROM sharika_users
    WHERE auth_uid=NEW.auth_uid AND status='active'
      AND coins<=1000000000000-NEW.amount
  );
END;
CREATE TRIGGER IF NOT EXISTS hosted_game_refund_apply_wallet
AFTER INSERT ON sharika_hosted_game_refunds
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.auth_uid AND status='active'
      AND coins<=1000000000000-NEW.amount;
  SELECT RAISE(ABORT,'hosted_game_wallet_apply_failed') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger
    (auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES (
    NEW.auth_uid,'coins',NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid),
    'game_refund',
    'hosted-game:refund:'||NEW.game_slug||':'||NEW.request_id
  );
  UPDATE sharika_hosted_game_refunds
    SET balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid)
    WHERE id=NEW.id;
END;

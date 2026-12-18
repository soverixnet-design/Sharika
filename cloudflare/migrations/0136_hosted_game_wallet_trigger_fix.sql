-- Staging hosted-game wallet trigger repair.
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

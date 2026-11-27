CREATE TABLE IF NOT EXISTS sharika_theme_purchases (
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  theme_key TEXT NOT NULL,
  price INTEGER NOT NULL CHECK(price IN (15000,20000,100000)),
  PRIMARY KEY(auth_uid,theme_key)
);
CREATE TRIGGER IF NOT EXISTS sharika_theme_purchase_debit
AFTER INSERT ON sharika_theme_purchases BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM sharika_users WHERE auth_uid=NEW.auth_uid AND status='active' AND coins>=NEW.price)
    THEN RAISE(ABORT,'theme_insufficient_coins') END;
  UPDATE sharika_users SET coins=coins-NEW.price WHERE auth_uid=NEW.auth_uid;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
    SELECT auth_uid,'coins',-NEW.price,coins,'room_theme','theme:'||NEW.theme_key FROM sharika_users WHERE auth_uid=NEW.auth_uid;
END;

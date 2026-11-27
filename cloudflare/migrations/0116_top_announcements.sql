-- Short-lived copies of public announcement fields. Source transactions remain authoritative.
CREATE TABLE sharika_top_announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  label TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX sharika_top_announcement_time ON sharika_top_announcements(created_at);
CREATE TRIGGER sharika_top_expiry AFTER INSERT ON sharika_top_announcements
WHEN NEW.id % 100 = 0 BEGIN
  DELETE FROM sharika_top_announcements WHERE created_at < unixepoch()-120;
END;

CREATE TRIGGER sharika_top_wallet AFTER INSERT ON sharika_wallet_ledger
WHEN NEW.currency='coins' AND NEW.delta>0 AND
  (NEW.reason IN ('game_win','original_game_win','cleopatra_win','food_deluxe_win','greedy_wheel_win','greedy_classic_win','gaddy_game_win','fruit_royale_win','royal_slots_win','royal_ace_win')
   OR NEW.reason IN ('google_play_recharge','manual_recharge','seller_recharge'))
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  VALUES(CASE WHEN NEW.reason LIKE '%recharge' THEN 'recharge' ELSE 'game' END,
         NEW.auth_uid,'',NEW.delta);
END;

CREATE TRIGGER sharika_top_gift AFTER INSERT ON sharika_gift_transactions
WHEN EXISTS(SELECT 1 FROM sharika_gifts WHERE id=NEW.gift_id AND tab<>2)
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT CASE WHEN lower(coalesce(gift_group,''))='cp' THEN 'cp' ELSE 'gift' END,
         NEW.sender_uid,name,NEW.total_coins FROM sharika_gifts WHERE id=NEW.gift_id;
END;

CREATE TRIGGER sharika_top_lucky AFTER INSERT ON sharika_lucky_gift_outcomes
WHEN NEW.payout_coins>0 AND NEW.payout_coins >=
  (SELECT total_coins FROM sharika_gift_transactions WHERE id=NEW.transaction_id)
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'lucky',NEW.sender_uid,g.name,NEW.payout_coins
  FROM sharika_gift_transactions t JOIN sharika_gifts g ON g.id=t.gift_id
  WHERE t.id=NEW.transaction_id;
END;

CREATE TRIGGER sharika_top_cp AFTER INSERT ON sharika_bond_room_effects
WHEN NEW.type='cp'
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'cp',NEW.sender_uid,name,price_coins FROM sharika_bond_gifts WHERE id=NEW.gift_id;
END;

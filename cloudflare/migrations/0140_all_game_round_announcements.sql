-- One positive announcement per settled player/game/round; no ledger or wallet writes.
-- The output-only GreedyBaby special case is replaced by the equivalent shared rule.
DROP TRIGGER IF EXISTS sharika_top_wallet;
DROP TRIGGER IF EXISTS sharika_top_greedybaby_win;
DROP TRIGGER IF EXISTS sharika_top_greedybaby_round_win;

-- A completed slot spin has one authoritative ledger credit. Preserve recharge.
CREATE TRIGGER sharika_top_wallet AFTER INSERT ON sharika_wallet_ledger
WHEN NEW.currency='coins' AND NEW.delta>0
 AND NEW.reason IN ('cleopatra_win','royal_ace_win','royal_slots_win',
                    'google_play_recharge','manual_recharge','seller_recharge')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  VALUES(CASE WHEN NEW.reason LIKE '%recharge' THEN 'recharge' ELSE 'game' END,
         NEW.auth_uid, CASE NEW.reason WHEN 'cleopatra_win' THEN 'Cleopatra'
         WHEN 'royal_ace_win' THEN 'Royal Ace' WHEN 'royal_slots_win' THEN 'Royal Slots'
         ELSE '' END, NEW.delta);
END;

CREATE TRIGGER sharika_top_legacy_settled_round
AFTER UPDATE OF status ON sharika_game_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_game_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND game=NEW.game AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,CASE NEW.game WHEN 'food-wheel' THEN 'Food Wheel' ELSE 'Jackpot Fruit' END,SUM(payout)
  FROM sharika_game_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND game=NEW.game AND status='settled'
  HAVING SUM(payout)>0;
END;

CREATE TRIGGER sharika_top_original_settled_round
AFTER UPDATE OF status ON sharika_original_game_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_original_game_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND game=NEW.game AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,CASE NEW.game WHEN 'sovera-food' THEN 'Sovera Food' WHEN 'night-food' THEN 'Night Food' ELSE 'Jackpot Fruit' END,SUM(payout)
  FROM sharika_original_game_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND game=NEW.game AND status='settled'
  HAVING SUM(payout)>0;
END;

CREATE TRIGGER sharika_top_food_deluxe_settled_round
AFTER UPDATE OF status ON sharika_food_deluxe_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_food_deluxe_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'Food Wheel Deluxe',SUM(payout)
  FROM sharika_food_deluxe_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='settled'
  HAVING SUM(payout)>0;
END;

-- Match the existing Greedy Wheel app-wide winner-feed cutoff, not its in-game result.
CREATE TRIGGER sharika_top_greedy_wheel_settled_round
AFTER UPDATE OF status ON sharika_greedy_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_greedy_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'Greedy Wheel',SUM(payout)
  FROM sharika_greedy_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='settled'
  HAVING SUM(payout)>500000;
END;

CREATE TRIGGER sharika_top_greedy_classic_settled_round
AFTER UPDATE OF status ON sharika_greedy_classic_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_greedy_classic_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'Greedy Classic',SUM(payout)
  FROM sharika_greedy_classic_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='settled'
  HAVING SUM(payout)>0;
END;

CREATE TRIGGER sharika_top_greedybaby_settled_round
AFTER UPDATE OF status ON sharika_greedybaby_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_greedybaby_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'GreedyBaby',SUM(payout)
  FROM sharika_greedybaby_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='settled'
  HAVING SUM(payout)>0;
END;

CREATE TRIGGER sharika_top_sovera_gaddy_settled_round
AFTER UPDATE OF status ON sharika_gaddy_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_gaddy_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'Sovera Gaddy',SUM(payout)
  FROM sharika_gaddy_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='settled'
  HAVING SUM(payout)>0;
END;

CREATE TRIGGER sharika_top_fruit_royale_settled_round
AFTER UPDATE OF status ON sharika_fruit_royale_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (SELECT 1 FROM sharika_fruit_royale_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='accepted')
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'Fruit Royale',SUM(payout)
  FROM sharika_fruit_royale_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND round_id=NEW.round_id AND status='settled'
  HAVING SUM(payout)>0;
END;

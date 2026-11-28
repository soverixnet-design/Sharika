-- Each player gets one GreedyBaby announcement after all bets in the round settle.
DROP TRIGGER IF EXISTS sharika_top_greedybaby_win;
CREATE TRIGGER IF NOT EXISTS sharika_top_greedybaby_round_win
AFTER UPDATE OF status ON sharika_greedybaby_bets
WHEN OLD.status='accepted' AND NEW.status='settled'
  AND NOT EXISTS (
    SELECT 1 FROM sharika_greedybaby_bets
    WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND status='accepted'
  )
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  SELECT 'game',NEW.user_uid,'GreedyBaby',SUM(payout)
  FROM sharika_greedybaby_bets
  WHERE user_uid=NEW.user_uid AND round_no=NEW.round_no AND status='settled'
  HAVING SUM(payout)>0;
END;

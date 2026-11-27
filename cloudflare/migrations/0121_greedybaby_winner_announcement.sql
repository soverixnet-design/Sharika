-- GreedyBaby has a dedicated settlement reason on the deployed staging game branch.
CREATE TRIGGER IF NOT EXISTS sharika_top_greedybaby_win
AFTER INSERT ON sharika_wallet_ledger
WHEN NEW.currency='coins' AND NEW.delta>0 AND NEW.reason='greedybaby_win'
BEGIN
  INSERT INTO sharika_top_announcements(kind,sender_uid,label,amount)
  VALUES('game',NEW.auth_uid,'GreedyBaby',NEW.delta);
END;

-- Merchant-isolated Fruit Royale 5% jackpot contributions and round reservations.
-- Draft only. No migration is applied to any live D1 database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_jackpot_pools (
  merchant_id TEXT PRIMARY KEY
    REFERENCES sharika_commercial_merchants(merchant_id) ON DELETE RESTRICT,
  coins INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_jackpot_contributions (
  bet_id TEXT PRIMARY KEY
    REFERENCES sharika_commercial_fruit_bets(id) ON DELETE RESTRICT,
  merchant_id TEXT NOT NULL
    REFERENCES sharika_commercial_merchants(merchant_id) ON DELETE RESTRICT,
  amount INTEGER NOT NULL CHECK(amount>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS sharika_commercial_fruit_jackpot_contrib_merchant
  ON sharika_commercial_fruit_jackpot_contributions(merchant_id,created_at);

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_jackpot_reservations (
  merchant_id TEXT NOT NULL,
  game_id TEXT NOT NULL DEFAULT 'fruit-royale' CHECK(game_id='fruit-royale'),
  round_id TEXT NOT NULL,
  budget INTEGER NOT NULL CHECK(budget>=0),
  total_stake INTEGER NOT NULL CHECK(total_stake>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(merchant_id,game_id,round_id),
  FOREIGN KEY(merchant_id,game_id,round_id)
    REFERENCES sharika_commercial_fruit_rounds(merchant_id,game_id,round_id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_jackpot_round_bets (
  merchant_id TEXT NOT NULL,
  game_id TEXT NOT NULL DEFAULT 'fruit-royale' CHECK(game_id='fruit-royale'),
  round_id TEXT NOT NULL,
  bet_id TEXT NOT NULL
    REFERENCES sharika_commercial_fruit_bets(id) ON DELETE RESTRICT,
  stake INTEGER NOT NULL CHECK(stake>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(merchant_id,game_id,round_id,bet_id),
  FOREIGN KEY(merchant_id,game_id,round_id)
    REFERENCES sharika_commercial_fruit_rounds(merchant_id,game_id,round_id)
    ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sharika_commercial_fruit_jackpot_round_bets_idx
  ON sharika_commercial_fruit_jackpot_round_bets(merchant_id,game_id,round_id);

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_jackpot_awards (
  bet_id TEXT PRIMARY KEY
    REFERENCES sharika_commercial_fruit_bets(id) ON DELETE RESTRICT,
  merchant_id TEXT NOT NULL,
  game_id TEXT NOT NULL DEFAULT 'fruit-royale' CHECK(game_id='fruit-royale'),
  round_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  FOREIGN KEY(merchant_id,game_id,round_id)
    REFERENCES sharika_commercial_fruit_rounds(merchant_id,game_id,round_id)
    ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS sharika_commercial_fruit_jackpot_awards_round
  ON sharika_commercial_fruit_jackpot_awards(merchant_id,game_id,round_id);

-- The 5% contribution is posted exactly once on pending -> accepted.
-- It is a Soverix game pool ledger, isolated per merchant; it never touches
-- another merchant's wallet or Sharika's own coin tables.
CREATE TRIGGER IF NOT EXISTS sharika_commercial_fruit_bet_jackpot_contribution
AFTER UPDATE OF status ON sharika_commercial_fruit_bets
WHEN OLD.status='pending' AND NEW.status='accepted'
BEGIN
  INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_pools(merchant_id,coins)
    VALUES(NEW.merchant_id,0);
  INSERT INTO sharika_commercial_fruit_jackpot_contributions(bet_id,merchant_id,amount)
    VALUES(NEW.id,NEW.merchant_id,CAST(NEW.amount/20 AS INTEGER))
    ON CONFLICT(bet_id) DO NOTHING;
  UPDATE sharika_commercial_fruit_jackpot_pools
    SET coins=coins+CAST(NEW.amount/20 AS INTEGER),updated_at=datetime('now')
    WHERE merchant_id=NEW.merchant_id AND changes()=1;
END;

-- Reserving half of the merchant's accumulated pool is atomic and one-time.
CREATE TRIGGER IF NOT EXISTS sharika_commercial_fruit_jackpot_reserve
AFTER INSERT ON sharika_commercial_fruit_jackpot_reservations
BEGIN
  UPDATE sharika_commercial_fruit_jackpot_pools
    SET coins=coins-NEW.budget,updated_at=datetime('now')
    WHERE merchant_id=NEW.merchant_id AND coins>=NEW.budget;
  SELECT RAISE(ABORT,'commercial_fruit_jackpot_pool_insufficient') WHERE changes()!=1;
END;

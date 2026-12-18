-- Durable partner Fruit Royale rounds and bet settlement leases.
-- Draft only: never apply to staging/production without explicit approval.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_rounds (
  merchant_id TEXT NOT NULL,
  game_id TEXT NOT NULL DEFAULT 'fruit-royale' CHECK(game_id='fruit-royale'),
  round_id TEXT NOT NULL,
  round_no INTEGER NOT NULL CHECK(round_no>=0),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  closes_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK(status IN ('open','closed','settling','settled')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(merchant_id,game_id,round_id),
  UNIQUE(merchant_id,game_id,round_no),
  FOREIGN KEY(merchant_id,game_id)
    REFERENCES sharika_commercial_game_licenses(merchant_id,game_id)
    ON DELETE RESTRICT,
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<closes_ms)
);

CREATE TABLE IF NOT EXISTS sharika_commercial_fruit_bets (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL,
  player_ref TEXT NOT NULL CHECK(length(player_ref) BETWEEN 2 AND 128),
  game_id TEXT NOT NULL DEFAULT 'fruit-royale' CHECK(game_id='fruit-royale'),
  round_id TEXT NOT NULL,
  fruit_id TEXT NOT NULL CHECK(fruit_id IN
    ('lemon','strawberry','kiwi','cherry','plum','watermelon','mango','apple')),
  amount INTEGER NOT NULL CHECK(amount>0 AND amount<=1000000000000),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 128),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','accepted','settling','settled','rejected')),
  debit_key TEXT NOT NULL,
  debit_receipt_json TEXT,
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0),
  outcome_json TEXT,
  credit_receipt_json TEXT,
  settlement_lease_token TEXT,
  settlement_lease_expires_ms INTEGER,
  settlement_attempts INTEGER NOT NULL DEFAULT 0 CHECK(settlement_attempts>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  accepted_at_ms INTEGER,
  settled_at_ms INTEGER,
  UNIQUE(merchant_id,player_ref,request_id),
  FOREIGN KEY(merchant_id,game_id,round_id)
    REFERENCES sharika_commercial_fruit_rounds(merchant_id,game_id,round_id)
    ON DELETE RESTRICT,
  CHECK(
    (status='settling' AND settlement_lease_token IS NOT NULL
      AND settlement_lease_expires_ms IS NOT NULL)
    OR
    (status!='settling' AND settlement_lease_token IS NULL
      AND settlement_lease_expires_ms IS NULL)
  ),
  CHECK(status!='settled' OR
    (settled_at_ms IS NOT NULL AND outcome_json IS NOT NULL
      AND credit_receipt_json IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS sharika_commercial_fruit_due
  ON sharika_commercial_fruit_bets(status,settlement_lease_expires_ms,created_at);
CREATE INDEX IF NOT EXISTS sharika_commercial_fruit_round_bets
  ON sharika_commercial_fruit_bets(merchant_id,game_id,round_id,status);

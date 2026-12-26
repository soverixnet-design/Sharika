-- Recovered Original wheel games: isolated D1 ledger-backed wagers.
-- Staging migration only. No production wallet or existing game tables are changed.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sharika_recovered_original_rounds (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL CHECK(game_slug IN ('arabnations','luckywheel','lucky77','roulette','teenpatti','geyzargreedy','kurdishwolf')),
  round_no INTEGER NOT NULL CHECK(round_no>=0),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  result_ms INTEGER NOT NULL,
  closes_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(game_slug,round_no),
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<result_ms AND result_ms<closes_ms)
);
CREATE INDEX IF NOT EXISTS recovered_original_rounds_recent
  ON sharika_recovered_original_rounds(game_slug,round_no DESC);

CREATE TABLE IF NOT EXISTS sharika_recovered_original_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_slug TEXT NOT NULL CHECK(game_slug IN ('arabnations','luckywheel','lucky77','roulette','teenpatti','geyzargreedy','kurdishwolf')),
  round_no INTEGER NOT NULL CHECK(round_no>=0),
  round_id TEXT NOT NULL REFERENCES sharika_recovered_original_rounds(id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  target TEXT NOT NULL CHECK(length(target) BETWEEN 1 AND 24),
  amount INTEGER NOT NULL CHECK(amount>0 AND amount<=100000000),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','settled')),
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=1000000000),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  CHECK((status='accepted' AND payout=0 AND settled_at IS NULL AND result_json IS NULL) OR
        (status='settled' AND settled_at IS NOT NULL AND result_json IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS recovered_original_bets_pending
  ON sharika_recovered_original_bets(status,round_no,id);
CREATE INDEX IF NOT EXISTS recovered_original_bets_user
  ON sharika_recovered_original_bets(user_uid,game_slug,round_no DESC,id DESC);
CREATE INDEX IF NOT EXISTS recovered_original_bets_winners
  ON sharika_recovered_original_bets(game_slug,status,settled_at,payout DESC);
CREATE INDEX IF NOT EXISTS recovered_original_bets_round
  ON sharika_recovered_original_bets(round_id,status,target);

CREATE TRIGGER IF NOT EXISTS recovered_original_bet_validate
BEFORE INSERT ON sharika_recovered_original_bets
BEGIN
  SELECT RAISE(ABORT,'recovered_original_round_mismatch') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_recovered_original_rounds
      WHERE id=NEW.round_id AND game_slug=NEW.game_slug AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'recovered_original_betting_closed') WHERE
    (SELECT bet_closes_ms FROM sharika_recovered_original_rounds WHERE id=NEW.round_id)
      <= CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) OR
    (SELECT starts_ms FROM sharika_recovered_original_rounds WHERE id=NEW.round_id)
      > CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
  SELECT RAISE(ABORT,'recovered_original_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid
      AND status='active' AND minor=0);

  SELECT RAISE(ABORT,'recovered_original_invalid_target') WHERE
    (NEW.game_slug='arabnations' AND NEW.target NOT IN
      ('ma','qa','iq','sa','sy','om','ps','bh','ae','jo')) OR
    (NEW.game_slug='luckywheel' AND NEW.target NOT IN
      ('tiger','fox','elephant','rabbit','hippo','frog')) OR
    (NEW.game_slug='lucky77' AND NEW.target NOT IN ('melon','plum','77')) OR
    (NEW.game_slug='roulette' AND NEW.target NOT IN
      ('zero','d1','d2','d3','red','black','even','odd')) OR
    (NEW.game_slug='teenpatti' AND NEW.target NOT IN ('house','money','marriage')) OR
    (NEW.game_slug='geyzargreedy' AND NEW.target NOT IN ('hotdog','kebab','ham','steak','tomato','corn','bokchoy','carrot','salad','pizza')) OR
    (NEW.game_slug='kurdishwolf' AND NEW.target NOT IN ('wolf','horse','eagle','lion','ibex','hawk','leopard','bear','boar','deer'));

  SELECT RAISE(ABORT,'recovered_original_invalid_chip') WHERE
    (NEW.game_slug='arabnations' AND NEW.amount NOT IN (10,100,1000,10000)) OR
    (NEW.game_slug='luckywheel' AND NEW.amount NOT IN (500,1000,5000,10000,15000)) OR
    (NEW.game_slug='lucky77' AND NEW.amount NOT IN (500,700,1000,5000,10000)) OR
    (NEW.game_slug IN ('roulette','teenpatti') AND NEW.amount NOT IN (50,200,1000,10000)) OR
    (NEW.game_slug IN ('geyzargreedy','kurdishwolf') AND NEW.amount NOT IN (1000,5000,10000,20000));

  SELECT RAISE(ABORT,'recovered_original_targets') WHERE
    NEW.game_slug='luckywheel' AND NOT EXISTS
      (SELECT 1 FROM sharika_recovered_original_bets
        WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id AND target=NEW.target)
      AND (SELECT COUNT(DISTINCT target) FROM sharika_recovered_original_bets
        WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id)>=5;
  SELECT RAISE(ABORT,'recovered_original_targets') WHERE
    NEW.game_slug='teenpatti' AND NOT EXISTS
      (SELECT 1 FROM sharika_recovered_original_bets
        WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id AND target=NEW.target)
      AND (SELECT COUNT(DISTINCT target) FROM sharika_recovered_original_bets
        WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id)>=2;

  SELECT RAISE(ABORT,'recovered_original_item_limit') WHERE
    NEW.game_slug='roulette' AND NEW.amount + COALESCE((
      SELECT SUM(amount) FROM sharika_recovered_original_bets
      WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id AND target=NEW.target),0)>100000;
  SELECT RAISE(ABORT,'recovered_original_item_limit') WHERE
    NEW.game_slug='geyzargreedy' AND NEW.amount + COALESCE((
      SELECT SUM(amount) FROM sharika_recovered_original_bets
      WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id AND target=NEW.target),0)>140000;
  SELECT RAISE(ABORT,'recovered_original_item_limit') WHERE
    NEW.game_slug='kurdishwolf' AND NEW.amount + COALESCE((
      SELECT SUM(amount) FROM sharika_recovered_original_bets
      WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id AND target=NEW.target),0)>180000;
  SELECT RAISE(ABORT,'recovered_original_round_limit') WHERE
    NEW.game_slug='roulette' AND NEW.amount + COALESCE((
      SELECT SUM(amount) FROM sharika_recovered_original_bets
      WHERE user_uid=NEW.user_uid AND round_id=NEW.round_id),0)>300000;
END;

CREATE TRIGGER IF NOT EXISTS recovered_original_bet_debit
AFTER INSERT ON sharika_recovered_original_bets
BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount
      AND status='active' AND minor=0;
  SELECT RAISE(ABORT,'recovered_original_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger
    (auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',-NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'recovered_original_game_bet','recovered-original:bet:'||NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS recovered_original_bet_payout
AFTER UPDATE OF status ON sharika_recovered_original_bets
WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'recovered_original_payout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger
    (auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'recovered_original_game_win','recovered-original:win:'||NEW.id);
END;


-- Register adapter-ready games as explicitly disabled and unpublished.
-- The Super Admin's existing Games switch enables both flags atomically.
INSERT OR IGNORE INTO sharika_game_catalog(id,enabled) VALUES
 ('arabnations',0),('geyzargreedy',0),('kurdishwolf',0),
 ('lucky77',0),('luckywheel',0),('roulette',0),('teenpatti',0);
INSERT OR IGNORE INTO sharika_center_publishing(id,kind,title,published,sort_order) VALUES
 ('arabnations','game','Arab Nations',0,101),
 ('geyzargreedy','game','Geyzar Greedy',0,102),
 ('kurdishwolf','game','Kurdish Wolf',0,103),
 ('lucky77','game','Lucky 77 Pro',0,104),
 ('luckywheel','game','Lucky Wheel',0,105),
 ('roulette','game','Roulette',0,106),
 ('teenpatti','game','Teen Patti',0,107);

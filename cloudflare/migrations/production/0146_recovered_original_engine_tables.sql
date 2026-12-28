-- Exact recovered-game engine schema copied from the validated Staging D1 schema.
-- This creates tables, indexes, and wallet-safe settlement triggers only; it inserts no member or wallet rows.
-- All debit/payout triggers append matching sharika_wallet_ledger entries atomically.

-- table: sharika_b45_bets
CREATE TABLE sharika_b45_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_no INTEGER NOT NULL CHECK(round_no>=0),
  round_id TEXT NOT NULL REFERENCES sharika_b45_rounds(id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  target TEXT NOT NULL CHECK(target IN ('1','2','5','10','coin','chest','ocean','aurora')),
  amount INTEGER NOT NULL CHECK(amount IN (500,1000,5000,10000,15000)),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','settled')),
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=200000000),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  CHECK((status='accepted' AND payout=0 AND settled_at IS NULL AND result_json IS NULL) OR
        (status='settled' AND settled_at IS NOT NULL AND result_json IS NOT NULL))
);

-- table: sharika_b45_picks
CREATE TABLE sharika_b45_picks (
  round_id TEXT NOT NULL REFERENCES sharika_b45_rounds(id),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 35),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(round_id,user_uid)
);

-- table: sharika_b45_rounds
CREATE TABLE sharika_b45_rounds (
  id TEXT PRIMARY KEY,
  round_no INTEGER NOT NULL UNIQUE CHECK(round_no>=0),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  draw_ms INTEGER NOT NULL,
  pick_closes_ms INTEGER NOT NULL,
  result_ms INTEGER NOT NULL,
  closes_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  outcome_json TEXT NOT NULL CHECK(json_valid(outcome_json)),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<draw_ms AND draw_ms<=pick_closes_ms AND pick_closes_ms<=result_ms AND result_ms<closes_ms)
);

-- table: sharika_crashrocket_bets
CREATE TABLE sharika_crashrocket_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id TEXT NOT NULL REFERENCES sharika_crashrocket_rounds(id),
  round_no INTEGER NOT NULL CHECK(round_no>=1),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  slot INTEGER NOT NULL CHECK(slot IN (0,1)),
  amount INTEGER NOT NULL CHECK(amount IN (100,400,1000,5000,10000,50000)),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','cashed','lost')),
  cashout_mult_cents INTEGER,
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=10000000),
  jackpot_payout INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_payout>=0 AND jackpot_payout<=2000000000000),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  UNIQUE(round_id,user_uid,slot),
  CHECK((status='accepted' AND cashout_mult_cents IS NULL AND payout=0 AND settled_at IS NULL) OR
        (status='cashed' AND cashout_mult_cents BETWEEN 100 AND 10000 AND payout>0 AND settled_at IS NOT NULL) OR
        (status='lost' AND cashout_mult_cents IS NULL AND payout=0 AND settled_at IS NOT NULL))
);

-- table: sharika_crashrocket_jackpot
CREATE TABLE sharika_crashrocket_jackpot (
  id INTEGER PRIMARY KEY CHECK(id=1),
  coins INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0 AND coins<=2000000000000),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

-- table: sharika_crashrocket_rounds
CREATE TABLE sharika_crashrocket_rounds (
  id TEXT PRIMARY KEY,
  round_no INTEGER NOT NULL UNIQUE CHECK(round_no>=1),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  fly_event_ms INTEGER NOT NULL,
  flight_ms INTEGER NOT NULL,
  jackpot_trigger_ms INTEGER,
  crash_at_ms INTEGER NOT NULL,
  result_ready_ms INTEGER NOT NULL,
  closes_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  crash_cents INTEGER NOT NULL CHECK(crash_cents BETWEEN 100 AND 10000),
  jackpot_prepared INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_prepared IN (0,1)),
  jackpot_awarded INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_awarded IN (0,1)),
  jackpot_balance INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_balance>=0),
  jackpot_total INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_total>=0),
  jackpot_winners INTEGER NOT NULL DEFAULT 0 CHECK(jackpot_winners>=0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  CHECK(starts_ms<bet_closes_ms AND bet_closes_ms<fly_event_ms AND fly_event_ms<=flight_ms
    AND flight_ms<=crash_at_ms AND crash_at_ms<result_ready_ms AND result_ready_ms<closes_ms),
  CHECK(jackpot_trigger_ms IS NULL OR (jackpot_trigger_ms>=flight_ms AND jackpot_trigger_ms<=crash_at_ms))
);

-- table: sharika_kurdistan_bridge_runs
CREATE TABLE sharika_kurdistan_bridge_runs (run_id TEXT PRIMARY KEY CHECK(length(run_id) BETWEEN 20 AND 80), user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid), build TEXT NOT NULL CHECK(length(build) BETWEEN 1 AND 32), seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64), status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started','verified','rejected','expired')), input_trace_json TEXT CHECK(input_trace_json IS NULL OR json_valid(input_trace_json)), input_sha256 TEXT, server_distance INTEGER NOT NULL DEFAULT 0 CHECK(server_distance>=0), server_gems INTEGER NOT NULL DEFAULT 0 CHECK(server_gems>=0), server_score INTEGER NOT NULL DEFAULT 0 CHECK(server_score>=0), reward_coins INTEGER NOT NULL DEFAULT 0 CHECK(reward_coins>=0), started_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT, expires_at TEXT NOT NULL, CHECK((status='started' AND finished_at IS NULL AND reward_coins=0) OR (status<>'started' AND finished_at IS NOT NULL)));

-- table: sharika_monkey_greedy_round_windows
CREATE TABLE sharika_monkey_greedy_round_windows (
  round_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  betting_ends_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','locked','settled','expired')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, bets_json TEXT NOT NULL DEFAULT '[]', stake INTEGER NOT NULL DEFAULT 0, bet_count INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0);

-- table: sharika_mrmar_leaderboard
CREATE TABLE sharika_mrmar_leaderboard (user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid), period_key TEXT NOT NULL CHECK(length(period_key) BETWEEN 8 AND 16), best_mass REAL NOT NULL DEFAULT 0 CHECK(best_mass>=0), kills INTEGER NOT NULL DEFAULT 0 CHECK(kills>=0), cashed_coins INTEGER NOT NULL DEFAULT 0 CHECK(cashed_coins>=0), updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(user_uid,period_key));

-- table: sharika_mrmar_matches
CREATE TABLE sharika_mrmar_matches (match_id TEXT PRIMARY KEY CHECK(length(match_id) BETWEEN 12 AND 80), status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','running','finished','cancelled')), server_seed TEXT NOT NULL CHECK(length(server_seed)=64), tick INTEGER NOT NULL DEFAULT 0 CHECK(tick>=0), entry_fee INTEGER NOT NULL DEFAULT 100 CHECK(entry_fee>=0), house_coins INTEGER NOT NULL DEFAULT 0 CHECK(house_coins>=0), pool_coins INTEGER NOT NULL DEFAULT 0 CHECK(pool_coins>=0), state_json TEXT CHECK(state_json IS NULL OR json_valid(state_json)), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT);

-- table: sharika_mrmar_players
CREATE TABLE sharika_mrmar_players (match_id TEXT NOT NULL REFERENCES sharika_mrmar_matches(match_id) ON DELETE CASCADE, user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid), snake_id INTEGER, display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 80), avatar_url TEXT, skin INTEGER NOT NULL DEFAULT 0 CHECK(skin BETWEEN 0 AND 9), entry_coins INTEGER NOT NULL DEFAULT 0 CHECK(entry_coins>=0), carried_coins INTEGER NOT NULL DEFAULT 0 CHECK(carried_coins>=0), payout_coins INTEGER NOT NULL DEFAULT 0 CHECK(payout_coins>=0), status TEXT NOT NULL DEFAULT 'joined' CHECK(status IN ('joined','alive','dead','cashed_out','disconnected')), joined_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT, session_id TEXT, life_id INTEGER NOT NULL DEFAULT 0 CHECK(life_id>=0), PRIMARY KEY(match_id,user_uid));

-- table: sharika_mrmar_settlements
CREATE TABLE sharika_mrmar_settlements (
 settlement_id TEXT PRIMARY KEY,
 match_id TEXT NOT NULL REFERENCES sharika_mrmar_matches(match_id),
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 session_id TEXT NOT NULL REFERENCES sharika_hosted_game_sessions(id),
 life_id INTEGER NOT NULL CHECK(life_id>0),
 amount INTEGER NOT NULL CHECK(amount>=0),
 lost INTEGER NOT NULL DEFAULT 0 CHECK(lost>=0),
 best_mass REAL NOT NULL DEFAULT 0 CHECK(best_mass>=0),
 kills INTEGER NOT NULL DEFAULT 0 CHECK(kills>=0),
 seconds INTEGER NOT NULL DEFAULT 0 CHECK(seconds>=0),
 result TEXT NOT NULL DEFAULT 'cashed' CHECK(result IN ('cashed','lost','restored')),
 reason TEXT NOT NULL DEFAULT 'cashout' CHECK(reason IN ('cashout','disconnect','eaten','wall','server_restart')),
 by_name TEXT NOT NULL DEFAULT '',
 request_id TEXT NOT NULL UNIQUE CHECK(length(request_id) BETWEEN 12 AND 80),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','complete')),
 balance_after INTEGER CHECK(balance_after IS NULL OR balance_after>=0),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 completed_at TEXT,
 UNIQUE(match_id,user_uid,life_id)
);

-- table: sharika_ocean_hunter_fish
CREATE TABLE sharika_ocean_hunter_fish(
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 uid INTEGER NOT NULL CHECK(uid>0),
 fish_id TEXT NOT NULL,
 mult INTEGER NOT NULL CHECK(mult BETWEEN 2 AND 100),
 path_json TEXT NOT NULL CHECK(json_valid(path_json)),
 t0_ms INTEGER NOT NULL,
 dur_ms INTEGER NOT NULL CHECK(dur_ms>0),
 created_seq INTEGER NOT NULL CHECK(created_seq>0),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','caught','expired')),
 caught_by_shot_id TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 PRIMARY KEY(user_uid,uid),
 UNIQUE(user_uid,created_seq)
);

-- table: sharika_ocean_hunter_records
CREATE TABLE sharika_ocean_hunter_records(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 shot_id TEXT NOT NULL UNIQUE REFERENCES sharika_ocean_hunter_shots(shot_id),
 fish_id TEXT NOT NULL,
 mult INTEGER NOT NULL,
 bet INTEGER NOT NULL,
 win INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);

-- table: sharika_ocean_hunter_sessions
CREATE TABLE sharika_ocean_hunter_sessions(
 user_uid TEXT PRIMARY KEY REFERENCES sharika_users(auth_uid),
 table_id TEXT NOT NULL DEFAULT 'normal' CHECK(table_id IN ('beginner','normal','vip')),
 seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
 next_spawn_ms INTEGER NOT NULL,
 next_boss_ms INTEGER NOT NULL,
 next_uid INTEGER NOT NULL DEFAULT 1 CHECK(next_uid>0),
 spawn_count INTEGER NOT NULL DEFAULT 0 CHECK(spawn_count>=0),
 event_seq INTEGER NOT NULL DEFAULT 0 CHECK(event_seq>=0),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

-- table: sharika_ocean_hunter_shots
CREATE TABLE sharika_ocean_hunter_shots(
 shot_id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 10 AND 10000),
 table_id TEXT NOT NULL CHECK(table_id IN ('beginner','normal','vip')),
 angle REAL NOT NULL CHECK(angle BETWEEN -1.4 AND 1.4),
 lock_uid INTEGER,
 fired_ms INTEGER NOT NULL,
 request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
 status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','caught','missed','expired')),
 fish_uid INTEGER,
 payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=1000000),
 settled_at TEXT,
 UNIQUE(user_uid,request_id),
 CHECK((status='accepted' AND payout=0 AND settled_at IS NULL) OR
       (status='caught' AND payout>0 AND fish_uid IS NOT NULL AND settled_at IS NOT NULL) OR
       (status='missed' AND payout=0 AND settled_at IS NOT NULL) OR
       (status='expired' AND payout=0 AND settled_at IS NOT NULL))
);

-- table: sharika_original_greedy_bets
CREATE TABLE sharika_original_greedy_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id TEXT NOT NULL REFERENCES sharika_original_greedy_rounds(id),
  round_no INTEGER NOT NULL,
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  target_id TEXT NOT NULL CHECK(target_id IN ('steak','drumstick','pizza','shrimp','tomato','lime','lettuce','mangosteen','veg','meat')),
  amount INTEGER NOT NULL CHECK(amount IN (1000,5000,10000,20000)),
  request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','settled')),
  payout INTEGER NOT NULL DEFAULT 0 CHECK(payout >= 0),
  result_id TEXT,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  UNIQUE(user_uid,request_id),
  CHECK((status='accepted' AND payout=0 AND result_id IS NULL AND settled_at IS NULL)
    OR (status='settled' AND result_id IS NOT NULL AND settled_at IS NOT NULL))
 );

-- table: sharika_original_greedy_rounds
CREATE TABLE sharika_original_greedy_rounds (
  id TEXT PRIMARY KEY,
  round_no INTEGER NOT NULL UNIQUE CHECK(round_no >= 0),
  starts_ms INTEGER NOT NULL,
  bet_closes_ms INTEGER NOT NULL,
  draw_ends_ms INTEGER NOT NULL,
  ends_ms INTEGER NOT NULL,
  seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
  commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
  result_id TEXT CHECK(result_id IS NULL OR result_id IN ('steak','drumstick','pizza','shrimp','tomato','lime','lettuce','mangosteen')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  settled_at TEXT,
  CHECK(starts_ms < bet_closes_ms AND bet_closes_ms < draw_ends_ms AND draw_ends_ms < ends_ms)
 );

-- table: sharika_recovered_original_bets
CREATE TABLE sharika_recovered_original_bets (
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

-- table: sharika_recovered_original_rounds
CREATE TABLE sharika_recovered_original_rounds (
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

-- table: sharika_recovered_original_slot_spins
CREATE TABLE sharika_recovered_original_slot_spins(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 game_slug TEXT NOT NULL CHECK(game_slug IN ('blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures')),
 user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
 request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 12 AND 80),
 bet INTEGER NOT NULL CHECK(bet>0 AND bet<=20000),
 payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0 AND payout<=100000000),
 seed_hex TEXT NOT NULL CHECK(length(seed_hex)=64),
 commit_sha256 TEXT NOT NULL CHECK(length(commit_sha256)=64),
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),
 status TEXT NOT NULL DEFAULT 'settled' CHECK(status='settled'),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 settled_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(user_uid,request_id)
);

-- index: b45_bets_pending
CREATE INDEX b45_bets_pending ON sharika_b45_bets(status,round_no,id);

-- index: b45_bets_round
CREATE INDEX b45_bets_round ON sharika_b45_bets(round_id,status,target);

-- index: b45_bets_user
CREATE INDEX b45_bets_user ON sharika_b45_bets(user_uid,round_no DESC,id DESC);

-- index: b45_rounds_recent
CREATE INDEX b45_rounds_recent ON sharika_b45_rounds(round_no DESC);

-- index: crashrocket_bets_round
CREATE INDEX crashrocket_bets_round ON sharika_crashrocket_bets(round_id,status,slot);

-- index: crashrocket_bets_user
CREATE INDEX crashrocket_bets_user ON sharika_crashrocket_bets(user_uid,round_no DESC,id DESC);

-- index: crashrocket_round_recent
CREATE INDEX crashrocket_round_recent ON sharika_crashrocket_rounds(round_no DESC);

-- index: idx_kurdistan_bridge_runs_status
CREATE INDEX idx_kurdistan_bridge_runs_status ON sharika_kurdistan_bridge_runs(status,expires_at);

-- index: idx_kurdistan_bridge_runs_user
CREATE INDEX idx_kurdistan_bridge_runs_user ON sharika_kurdistan_bridge_runs(user_uid,started_at DESC);

-- index: idx_monkey_greedy_one_open_window
CREATE UNIQUE INDEX idx_monkey_greedy_one_open_window
  ON sharika_monkey_greedy_round_windows(user_id, session_id) WHERE status='open';

-- index: idx_monkey_greedy_windows_user_status
CREATE INDEX idx_monkey_greedy_windows_user_status
  ON sharika_monkey_greedy_round_windows(user_id, session_id, status, opened_at);

-- index: idx_mrmar_matches_status
CREATE INDEX idx_mrmar_matches_status ON sharika_mrmar_matches(status,updated_at);

-- index: idx_mrmar_players_user
CREATE INDEX idx_mrmar_players_user ON sharika_mrmar_players(user_uid,joined_at DESC);

-- index: idx_mrmar_settlements_pending
CREATE INDEX idx_mrmar_settlements_pending ON sharika_mrmar_settlements(status,created_at);

-- index: idx_original_greedy_bets_round
CREATE INDEX idx_original_greedy_bets_round ON sharika_original_greedy_bets(round_id,status);

-- index: idx_original_greedy_bets_user_round
CREATE INDEX idx_original_greedy_bets_user_round ON sharika_original_greedy_bets(user_uid,round_no);

-- index: ocean_fish_alive
CREATE INDEX ocean_fish_alive ON sharika_ocean_hunter_fish(user_uid,status,t0_ms);

-- index: ocean_fish_claim_once
CREATE UNIQUE INDEX ocean_fish_claim_once ON sharika_ocean_hunter_fish(caught_by_shot_id) WHERE caught_by_shot_id IS NOT NULL;

-- index: ocean_fish_events
CREATE INDEX ocean_fish_events ON sharika_ocean_hunter_fish(user_uid,created_seq);

-- index: ocean_records_user
CREATE INDEX ocean_records_user ON sharika_ocean_hunter_records(user_uid,id DESC);

-- index: ocean_shots_user
CREATE INDEX ocean_shots_user ON sharika_ocean_hunter_shots(user_uid,fired_ms DESC);

-- index: recovered_original_bets_pending
CREATE INDEX recovered_original_bets_pending
  ON sharika_recovered_original_bets(status,round_no,id);

-- index: recovered_original_bets_round
CREATE INDEX recovered_original_bets_round
  ON sharika_recovered_original_bets(round_id,status,target);

-- index: recovered_original_bets_user
CREATE INDEX recovered_original_bets_user
  ON sharika_recovered_original_bets(user_uid,game_slug,round_no DESC,id DESC);

-- index: recovered_original_bets_winners
CREATE INDEX recovered_original_bets_winners
  ON sharika_recovered_original_bets(game_slug,status,settled_at,payout DESC);

-- index: recovered_original_rounds_recent
CREATE INDEX recovered_original_rounds_recent
  ON sharika_recovered_original_rounds(game_slug,round_no DESC);

-- index: recovered_original_slots_user
CREATE INDEX recovered_original_slots_user
 ON sharika_recovered_original_slot_spins(user_uid,game_slug,id DESC);

-- trigger: b45_bet_debit
CREATE TRIGGER b45_bet_debit
AFTER INSERT ON sharika_b45_bets
BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount AND status='active' AND minor=0;
  SELECT RAISE(ABORT,'b45_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',-NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'b45_game_bet','b45:bet:'||NEW.id);
END;

-- trigger: b45_bet_payout
CREATE TRIGGER b45_bet_payout
AFTER UPDATE OF status ON sharika_b45_bets
WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'b45_payout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'b45_game_payout','b45:payout:'||NEW.id);
END;

-- trigger: b45_bet_validate
CREATE TRIGGER b45_bet_validate
BEFORE INSERT ON sharika_b45_bets
BEGIN
  SELECT RAISE(ABORT,'b45_round_mismatch') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_b45_rounds WHERE id=NEW.round_id AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'b45_betting_closed') WHERE
    (SELECT bet_closes_ms FROM sharika_b45_rounds WHERE id=NEW.round_id)
      <= CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) OR
    (SELECT starts_ms FROM sharika_b45_rounds WHERE id=NEW.round_id)
      > CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
  SELECT RAISE(ABORT,'b45_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
END;

-- trigger: b45_pick_validate
CREATE TRIGGER b45_pick_validate
BEFORE INSERT ON sharika_b45_picks
BEGIN
  SELECT RAISE(ABORT,'b45_pick_closed') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_b45_rounds r WHERE r.id=NEW.round_id
      AND r.draw_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND r.pick_closes_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND json_extract(r.outcome_json,'$.bonus.kind') IN ('chest','aurora'));
  SELECT RAISE(ABORT,'b45_pick_no_bet') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_b45_bets b JOIN sharika_b45_rounds r ON r.id=b.round_id
      WHERE b.round_id=NEW.round_id AND b.user_uid=NEW.user_uid
        AND b.target=json_extract(r.outcome_json,'$.spot') AND b.status='accepted');
  SELECT RAISE(ABORT,'b45_pick_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
  SELECT RAISE(ABORT,'b45_pick_choice_range') WHERE
    (SELECT json_extract(outcome_json,'$.bonus.kind') FROM sharika_b45_rounds WHERE id=NEW.round_id)='aurora'
      AND NEW.choice>2;
END;

-- trigger: crashrocket_award_time_guard
CREATE TRIGGER crashrocket_award_time_guard
BEFORE UPDATE OF jackpot_awarded ON sharika_crashrocket_rounds
WHEN OLD.jackpot_awarded=0 AND NEW.jackpot_awarded=1
BEGIN
  SELECT RAISE(ABORT,'crashrocket_jackpot_award_early') WHERE
    NEW.jackpot_trigger_ms IS NULL OR
    NEW.jackpot_trigger_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
END;

-- trigger: crashrocket_bet_debit
CREATE TRIGGER crashrocket_bet_debit
AFTER INSERT ON sharika_crashrocket_bets
BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount AND status='active' AND minor=0;
  SELECT RAISE(ABORT,'crashrocket_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',-NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'crashrocket_bet','crashrocket:bet:'||NEW.id);
END;

-- trigger: crashrocket_bet_lost
CREATE TRIGGER crashrocket_bet_lost
BEFORE UPDATE OF status ON sharika_crashrocket_bets
WHEN OLD.status='accepted' AND NEW.status='lost'
BEGIN
  SELECT RAISE(ABORT,'crashrocket_not_crashed') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_crashrocket_rounds r WHERE r.id=NEW.round_id
      AND r.crash_at_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER));
END;

-- trigger: crashrocket_bet_validate
CREATE TRIGGER crashrocket_bet_validate
BEFORE INSERT ON sharika_crashrocket_bets
BEGIN
  SELECT RAISE(ABORT,'crashrocket_round_mismatch') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_crashrocket_rounds WHERE id=NEW.round_id AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'crashrocket_betting_closed') WHERE
    (SELECT bet_closes_ms FROM sharika_crashrocket_rounds WHERE id=NEW.round_id)
      <= CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
  SELECT RAISE(ABORT,'crashrocket_user_ineligible') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
  SELECT RAISE(ABORT,'crashrocket_round_limit') WHERE
    (SELECT COALESCE(SUM(amount),0) FROM sharika_crashrocket_bets
      WHERE round_id=NEW.round_id AND user_uid=NEW.user_uid)+NEW.amount>100000;
END;

-- trigger: crashrocket_cashout_credit
CREATE TRIGGER crashrocket_cashout_credit
AFTER UPDATE OF status ON sharika_crashrocket_bets
WHEN OLD.status='accepted' AND NEW.status='cashed' AND NEW.payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'crashrocket_cashout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'crashrocket_cashout','crashrocket:cashout:'||NEW.id);
END;

-- trigger: crashrocket_cashout_validate
CREATE TRIGGER crashrocket_cashout_validate
BEFORE UPDATE OF status ON sharika_crashrocket_bets
WHEN OLD.status='accepted' AND NEW.status='cashed'
BEGIN
  SELECT RAISE(ABORT,'crashrocket_not_flying') WHERE NOT EXISTS
    (SELECT 1 FROM sharika_crashrocket_rounds r WHERE r.id=NEW.round_id
      AND r.flight_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND r.crash_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND NEW.cashout_mult_cents<r.crash_cents);
  SELECT RAISE(ABORT,'crashrocket_cashout_math') WHERE
    NEW.payout!=CAST(NEW.amount*NEW.cashout_mult_cents/100 AS INTEGER);
END;

-- trigger: crashrocket_jackpot_award
CREATE TRIGGER crashrocket_jackpot_award
AFTER UPDATE OF jackpot_awarded ON sharika_crashrocket_rounds
WHEN OLD.jackpot_awarded=0 AND NEW.jackpot_awarded=1
  AND NEW.jackpot_prepared=1 AND NEW.crash_cents>1000
BEGIN
  UPDATE sharika_crashrocket_bets
    SET jackpot_payout=(
      SELECT CASE WHEN x.total>0 THEN CAST(r.jackpot_balance*sharika_crashrocket_bets.amount/(10*x.total) AS INTEGER) ELSE 0 END
      FROM sharika_crashrocket_rounds r,
        (SELECT COALESCE(SUM(amount),0) AS total FROM sharika_crashrocket_bets
          WHERE round_id=NEW.id AND status='accepted') x
      WHERE r.id=NEW.id
    )
    WHERE round_id=NEW.id AND status='accepted' AND jackpot_payout=0
      AND (SELECT COALESCE(SUM(amount),0) FROM sharika_crashrocket_bets
        WHERE round_id=NEW.id AND status='accepted')>0;
  UPDATE sharika_crashrocket_jackpot
    SET coins=coins-(SELECT COALESCE(SUM(jackpot_payout),0) FROM sharika_crashrocket_bets WHERE round_id=NEW.id),
        updated_at=datetime('now') WHERE id=1;
  UPDATE sharika_crashrocket_rounds
    SET jackpot_total=(SELECT COALESCE(SUM(jackpot_payout),0) FROM sharika_crashrocket_bets WHERE round_id=NEW.id),
        jackpot_winners=(SELECT COUNT(*) FROM sharika_crashrocket_bets WHERE round_id=NEW.id AND jackpot_payout>0)
    WHERE id=NEW.id;
END;

-- trigger: crashrocket_jackpot_credit
CREATE TRIGGER crashrocket_jackpot_credit
AFTER UPDATE OF jackpot_payout ON sharika_crashrocket_bets
WHEN OLD.jackpot_payout=0 AND NEW.jackpot_payout>0
BEGIN
  UPDATE sharika_users SET coins=coins+NEW.jackpot_payout,updated_at=datetime('now')
    WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'crashrocket_jackpot_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
  VALUES(NEW.user_uid,'coins',NEW.jackpot_payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'crashrocket_jackpot','crashrocket:jackpot:'||NEW.id);
END;

-- trigger: crashrocket_jackpot_prepare
CREATE TRIGGER crashrocket_jackpot_prepare
AFTER UPDATE OF jackpot_prepared ON sharika_crashrocket_rounds
WHEN OLD.jackpot_prepared=0 AND NEW.jackpot_prepared=1
BEGIN
  UPDATE sharika_crashrocket_rounds
    SET jackpot_balance=(SELECT coins FROM sharika_crashrocket_jackpot WHERE id=1)
    WHERE id=NEW.id;
  UPDATE sharika_crashrocket_jackpot
    SET coins=coins+CAST((SELECT COALESCE(SUM(amount),0) FROM sharika_crashrocket_bets WHERE round_id=NEW.id)/100 AS INTEGER),
        updated_at=datetime('now') WHERE id=1;
END;

-- trigger: crashrocket_prepare_time_guard
CREATE TRIGGER crashrocket_prepare_time_guard
BEFORE UPDATE OF jackpot_prepared ON sharika_crashrocket_rounds
WHEN OLD.jackpot_prepared=0 AND NEW.jackpot_prepared=1
BEGIN
  SELECT RAISE(ABORT,'crashrocket_jackpot_prepare_early') WHERE
    NEW.fly_event_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
END;

-- trigger: ocean_shot_debit
CREATE TRIGGER ocean_shot_debit
AFTER INSERT ON sharika_ocean_hunter_shots
BEGIN
 UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0 AND coins>=NEW.amount;
 SELECT RAISE(ABORT,'ocean_insufficient_coins') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',-NEW.amount,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'ocean_hunter_shot','ocean:shot:'||NEW.shot_id);
END;

-- trigger: ocean_shot_expire_validate
CREATE TRIGGER ocean_shot_expire_validate
BEFORE UPDATE OF status ON sharika_ocean_hunter_shots
WHEN OLD.status='accepted' AND NEW.status='expired'
BEGIN
 SELECT RAISE(ABORT,'ocean_refund_too_early') WHERE
  OLD.fired_ms+12000>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
END;

-- trigger: ocean_shot_payout
CREATE TRIGGER ocean_shot_payout
AFTER UPDATE OF status ON sharika_ocean_hunter_shots
WHEN OLD.status='accepted' AND NEW.status='caught' AND NEW.payout>0
BEGIN
 SELECT RAISE(ABORT,'ocean_fish_claim_lost') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_ocean_hunter_fish WHERE user_uid=NEW.user_uid AND uid=NEW.fish_uid AND status='caught' AND caught_by_shot_id=NEW.shot_id);
 UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid;
 SELECT RAISE(ABORT,'ocean_payout_user_missing') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',NEW.payout,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'ocean_hunter_catch','ocean:catch:'||NEW.shot_id);
 INSERT INTO sharika_ocean_hunter_records(user_uid,shot_id,fish_id,mult,bet,win)
 SELECT NEW.user_uid,NEW.shot_id,f.fish_id,f.mult,NEW.amount,NEW.payout
 FROM sharika_ocean_hunter_fish f WHERE f.user_uid=NEW.user_uid AND f.uid=NEW.fish_uid;
END;

-- trigger: ocean_shot_refund
CREATE TRIGGER ocean_shot_refund
AFTER UPDATE OF status ON sharika_ocean_hunter_shots
WHEN OLD.status='accepted' AND NEW.status='expired'
BEGIN
 UPDATE sharika_users SET coins=coins+NEW.amount,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid;
 SELECT RAISE(ABORT,'ocean_refund_user_missing') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid, 'coins',NEW.amount,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'ocean_hunter_shot_refund','ocean:refund:'||NEW.shot_id);
END;

-- trigger: ocean_shot_validate
CREATE TRIGGER ocean_shot_validate
BEFORE INSERT ON sharika_ocean_hunter_shots
BEGIN
 SELECT RAISE(ABORT,'ocean_user_ineligible') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
 SELECT RAISE(ABORT,'ocean_table_mismatch') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_ocean_hunter_sessions WHERE user_uid=NEW.user_uid AND table_id=NEW.table_id);
 SELECT RAISE(ABORT,'ocean_invalid_bet') WHERE
  (NEW.table_id='beginner' AND (NEW.amount<10 OR NEW.amount>100 OR NEW.amount%10<>0)) OR
  (NEW.table_id='normal' AND (NEW.amount<100 OR NEW.amount>1000 OR NEW.amount%100<>0)) OR
  (NEW.table_id='vip' AND (NEW.amount<1000 OR NEW.amount>10000 OR NEW.amount%1000<>0));
 SELECT RAISE(ABORT,'ocean_bullet_limit') WHERE
  (SELECT COUNT(*) FROM sharika_ocean_hunter_shots WHERE user_uid=NEW.user_uid
   AND status='accepted' AND fired_ms>NEW.fired_ms-12000)>=24;
END;

-- trigger: recovered_original_bet_debit
CREATE TRIGGER recovered_original_bet_debit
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

-- trigger: recovered_original_bet_payout
CREATE TRIGGER recovered_original_bet_payout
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

-- trigger: recovered_original_bet_validate
CREATE TRIGGER recovered_original_bet_validate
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

-- trigger: recovered_original_slot_validate
CREATE TRIGGER recovered_original_slot_validate
BEFORE INSERT ON sharika_recovered_original_slot_spins
BEGIN
 SELECT RAISE(ABORT,'recovered_original_slot_user_ineligible') WHERE NOT EXISTS
  (SELECT 1 FROM sharika_users WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
 SELECT RAISE(ABORT,'recovered_original_slot_invalid_bet') WHERE
  (NEW.game_slug IN ('blackbeard','egyptianqueen','zeustreasures') AND
   NEW.bet NOT IN (100,200,400,1000,2000,4000,10000,20000)) OR
  (NEW.game_slug IN ('gateszagros','kawayasngar') AND
   NEW.bet NOT IN (50,100,200,500,1000,2000,5000,10000));
END;

-- trigger: recovered_original_slot_wallet_settlement
CREATE TRIGGER recovered_original_slot_wallet_settlement
AFTER INSERT ON sharika_recovered_original_slot_spins
BEGIN
 UPDATE sharika_users SET coins=coins-NEW.bet,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid AND coins>=NEW.bet AND status='active' AND minor=0;
 SELECT RAISE(ABORT,'recovered_original_slot_insufficient_coins') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 VALUES(NEW.user_uid,'coins',-NEW.bet,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'recovered_original_slot_bet','recovered-original-slot:bet:'||NEW.id);
 UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
  WHERE auth_uid=NEW.user_uid;
 SELECT RAISE(ABORT,'recovered_original_slot_payout_user_missing') WHERE changes()!=1;
 INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
 SELECT NEW.user_uid,'coins',NEW.payout,
  (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
  'recovered_original_slot_win','recovered-original-slot:win:'||NEW.id
 WHERE NEW.payout>0;
END;

-- trigger: sharika_original_greedy_bet_debit
CREATE TRIGGER sharika_original_greedy_bet_debit
 AFTER INSERT ON sharika_original_greedy_bets
 BEGIN
  UPDATE sharika_users SET coins=coins-NEW.amount,updated_at=datetime('now')
   WHERE auth_uid=NEW.user_uid AND coins>=NEW.amount AND minor=0 AND status='active';
  SELECT RAISE(ABORT,'original_greedy_insufficient_coins') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
   VALUES(NEW.user_uid,'coins',-NEW.amount,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'original_greedy_bet','original-greedy:bet:'||NEW.id);
 END;

-- trigger: sharika_original_greedy_bet_payout
CREATE TRIGGER sharika_original_greedy_bet_payout
 AFTER UPDATE OF status ON sharika_original_greedy_bets
 WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
 BEGIN
  UPDATE sharika_users SET coins=coins+NEW.payout,updated_at=datetime('now')
   WHERE auth_uid=NEW.user_uid;
  SELECT RAISE(ABORT,'original_greedy_payout_user_missing') WHERE changes()!=1;
  INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id)
   VALUES(NEW.user_uid,'coins',NEW.payout,
    (SELECT coins FROM sharika_users WHERE auth_uid=NEW.user_uid),
    'original_greedy_win','original-greedy:win:'||NEW.id);
 END;

-- trigger: sharika_original_greedy_bet_settle_validate
CREATE TRIGGER sharika_original_greedy_bet_settle_validate
 BEFORE UPDATE OF status ON sharika_original_greedy_bets
 WHEN OLD.status='accepted' AND NEW.status='settled'
 BEGIN
  SELECT RAISE(ABORT,'original_greedy_result_mismatch')
   WHERE NOT EXISTS (SELECT 1 FROM sharika_original_greedy_rounds
    WHERE id=NEW.round_id AND result_id=NEW.result_id AND settled_at IS NOT NULL);
  SELECT RAISE(ABORT,'original_greedy_payout_mismatch')
   WHERE NEW.payout != CASE
    WHEN NEW.target_id='steak' AND NEW.result_id='steak' THEN NEW.amount*50
    WHEN NEW.target_id='drumstick' AND NEW.result_id='drumstick' THEN NEW.amount*24
    WHEN NEW.target_id='pizza' AND NEW.result_id='pizza' THEN NEW.amount*14
    WHEN NEW.target_id='shrimp' AND NEW.result_id='shrimp' THEN NEW.amount*10
    WHEN NEW.target_id='tomato' AND NEW.result_id='tomato' THEN NEW.amount*9
    WHEN NEW.target_id='lime' AND NEW.result_id='lime' THEN NEW.amount*7
    WHEN NEW.target_id='lettuce' AND NEW.result_id='lettuce' THEN NEW.amount*5
    WHEN NEW.target_id='mangosteen' AND NEW.result_id='mangosteen' THEN NEW.amount*3
    WHEN NEW.target_id='veg' AND NEW.result_id='lime' THEN CAST(NEW.amount*1.27 AS INTEGER)
    WHEN NEW.target_id='meat' AND NEW.result_id='shrimp' THEN CAST(NEW.amount*4.3 AS INTEGER)
    ELSE 0 END;
 END;

-- trigger: sharika_original_greedy_bet_validate
CREATE TRIGGER sharika_original_greedy_bet_validate
 BEFORE INSERT ON sharika_original_greedy_bets
 BEGIN
  SELECT RAISE(ABORT,'original_greedy_round_mismatch')
   WHERE NOT EXISTS (SELECT 1 FROM sharika_original_greedy_rounds
    WHERE id=NEW.round_id AND round_no=NEW.round_no);
  SELECT RAISE(ABORT,'original_greedy_betting_closed')
   WHERE NOT EXISTS (SELECT 1 FROM sharika_original_greedy_rounds
    WHERE id=NEW.round_id
     AND starts_ms<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
     AND bet_closes_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER));
  SELECT RAISE(ABORT,'original_greedy_user_ineligible')
   WHERE NOT EXISTS (SELECT 1 FROM sharika_users
    WHERE auth_uid=NEW.user_uid AND status='active' AND minor=0);
 END;

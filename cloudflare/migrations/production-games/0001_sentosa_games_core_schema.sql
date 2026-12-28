-- Empty Production schema for the recovered Monkey Greedy wallet/session service.
-- Structure copied from sentosa-games-core-staging; NO staging rows, balances, sessions or users are copied.
-- All tables, indexes, triggers and views are created without importing user data.

-- table: audit_events
CREATE TABLE audit_events (id TEXT PRIMARY KEY, actor_type TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT, details_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: board_match_commands
CREATE TABLE board_match_commands (
 player_id TEXT NOT NULL REFERENCES players(id), command_id TEXT NOT NULL,
 match_id TEXT NOT NULL REFERENCES board_matches(id) ON DELETE CASCADE,
 response_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(player_id,command_id)
);

-- table: board_match_players
CREATE TABLE board_match_players (
 match_id TEXT NOT NULL REFERENCES board_matches(id) ON DELETE CASCADE,
 player_id TEXT NOT NULL REFERENCES players(id), seat INTEGER NOT NULL,
 joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(match_id,player_id), UNIQUE(match_id,seat)
);

-- table: board_match_results
CREATE TABLE board_match_results (match_id TEXT NOT NULL REFERENCES board_matches(id) ON DELETE CASCADE, game_slug TEXT NOT NULL REFERENCES games(slug), player_id TEXT NOT NULL REFERENCES players(id), player_name TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('win','loss','draw')), finished_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(match_id,player_id));

-- table: board_matches
CREATE TABLE board_matches (
 id TEXT PRIMARY KEY, game_slug TEXT NOT NULL REFERENCES games(slug),
 phase TEXT NOT NULL CHECK(phase IN ('lobby','running','finished','aborted')),
 mode TEXT NOT NULL DEFAULT 'quick', max_players INTEGER NOT NULL DEFAULT 4,
 state_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 created_by TEXT NOT NULL REFERENCES players(id),
 room_id TEXT NOT NULL DEFAULT 'friends', table_id TEXT NOT NULL DEFAULT 'main',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- table: crash_auto_settings
CREATE TABLE crash_auto_settings (
  player_id TEXT NOT NULL REFERENCES players(id),
  game_id TEXT NOT NULL,
  enabled_a INTEGER NOT NULL DEFAULT 0 CHECK(enabled_a IN (0,1)),
  enabled_b INTEGER NOT NULL DEFAULT 0 CHECK(enabled_b IN (0,1)),
  target_a REAL NOT NULL DEFAULT 2.0,
  target_b REAL NOT NULL DEFAULT 2.0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(player_id,game_id)
 );

-- table: crash_events
CREATE TABLE crash_events (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id TEXT NOT NULL REFERENCES crash_rounds(round_id),
  event_name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
 );

-- table: crash_positions
CREATE TABLE crash_positions (
  round_id TEXT NOT NULL REFERENCES crash_rounds(round_id),
  player_id TEXT NOT NULL REFERENCES players(id),
  slot INTEGER NOT NULL CHECK(slot IN (0,1)),
  amount INTEGER NOT NULL CHECK(amount > 0),
  auto_target REAL,
  status TEXT NOT NULL CHECK(status IN ('joined','cashed','lost')),
  cashout_point REAL,
  reward INTEGER NOT NULL DEFAULT 0,
  idempotency_key TEXT NOT NULL,
  PRIMARY KEY(round_id,player_id,slot),
  UNIQUE(player_id,idempotency_key)
 );

-- table: crash_round_control
CREATE TABLE crash_round_control (game_id TEXT PRIMARY KEY, round_id TEXT, updated_at INTEGER NOT NULL DEFAULT 0);

-- table: crash_rounds
CREATE TABLE crash_rounds (
  round_id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK(phase IN ('bet','run','crashed','settle')),
  rate REAL NOT NULL,
  takeoff_at INTEGER NOT NULL,
  crash_point REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 );

-- table: crash_stream_tickets
CREATE TABLE crash_stream_tickets (
  ticket_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  lifecycle TEXT NOT NULL REFERENCES crash_visits(lifecycle),
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 );

-- table: crash_visits
CREATE TABLE crash_visits (
  lifecycle TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  game_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','closed')),
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 );

-- table: game_bets
CREATE TABLE game_bets (id TEXT PRIMARY KEY, round_id TEXT NOT NULL REFERENCES game_rounds(id), selection TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0));

-- table: game_rounds
CREATE TABLE game_rounds (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), game_slug TEXT NOT NULL REFERENCES games(slug), session_id TEXT REFERENCES game_sessions(id), request_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('accepted','settled','rejected','void')), stake INTEGER NOT NULL CHECK(stake>=0), payout INTEGER NOT NULL DEFAULT 0 CHECK(payout>=0), result_json TEXT NOT NULL, balance_after INTEGER NOT NULL CHECK(balance_after>=0), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, settled_at TEXT, UNIQUE(player_id,request_id));

-- table: game_sessions
CREATE TABLE game_sessions (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), game_slug TEXT NOT NULL REFERENCES games(slug), launch_code_hash TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','closed','expired')), expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at TEXT);

-- table: games
CREATE TABLE games (slug TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('board','round','spin','crash')), description TEXT NOT NULL, cover_url TEXT, demo_url TEXT, status TEXT NOT NULL DEFAULT 'preview' CHECK(status IN ('preview','staging','published','disabled')), virtual_only INTEGER NOT NULL DEFAULT 1 CHECK(virtual_only=1), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: hosted_game_rocket_auto_settings
CREATE TABLE hosted_game_rocket_auto_settings (
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 auth_uid TEXT NOT NULL CHECK(length(auth_uid) BETWEEN 1 AND 128),
 room_id TEXT NOT NULL CHECK(length(room_id) BETWEEN 1 AND 128),
 table_id TEXT NOT NULL CHECK(length(table_id) BETWEEN 1 AND 128),
 enabled_a INTEGER NOT NULL DEFAULT 0 CHECK(enabled_a IN (0,1)),
 enabled_b INTEGER NOT NULL DEFAULT 0 CHECK(enabled_b IN (0,1)),
 target_a REAL NOT NULL DEFAULT 2 CHECK(target_a BETWEEN 1.01 AND 1000000),
 target_b REAL NOT NULL DEFAULT 2 CHECK(target_b BETWEEN 1.01 AND 1000000),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(auth_uid,room_id,table_id)
);

-- table: hosted_game_rocket_control
CREATE TABLE hosted_game_rocket_control (
 game_slug TEXT PRIMARY KEY CHECK(game_slug='star-rocket'),
 round_id TEXT,
 updated_at INTEGER NOT NULL
);

-- table: hosted_game_rocket_positions
CREATE TABLE hosted_game_rocket_positions (
 round_id TEXT NOT NULL REFERENCES hosted_game_rocket_rounds(round_id),
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 auth_uid TEXT NOT NULL CHECK(length(auth_uid) BETWEEN 1 AND 128),
 room_id TEXT NOT NULL CHECK(length(room_id) BETWEEN 1 AND 128),
 table_id TEXT NOT NULL CHECK(length(table_id) BETWEEN 1 AND 128),
 slot INTEGER NOT NULL CHECK(slot IN (0,1)),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 100000),
 status TEXT NOT NULL CHECK(status IN ('debit_pending','joined','cashout_pending','cashed','lost','manual_review')),
 bet_request_hash TEXT NOT NULL CHECK(length(bet_request_hash)=64),
 debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 cashout_request_hash TEXT CHECK(cashout_request_hash IS NULL OR length(cashout_request_hash)=64),
 cashout_type TEXT CHECK(cashout_type IS NULL OR cashout_type IN ('manual','auto')),
 credit_intent_id TEXT CHECK(credit_intent_id IS NULL OR length(credit_intent_id)=64),
 cashout_point REAL CHECK(cashout_point IS NULL OR cashout_point>=1.01),
 reward INTEGER CHECK(reward IS NULL OR reward>=0),
 debit_receipt_coins INTEGER CHECK(debit_receipt_coins IS NULL OR debit_receipt_coins>=0),
 credit_receipt_coins INTEGER CHECK(credit_receipt_coins IS NULL OR credit_receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(round_id,auth_uid,slot),
 UNIQUE(game_slug,auth_uid,bet_request_hash),
 UNIQUE(game_slug,auth_uid,cashout_request_hash),
 CHECK(
  (status='debit_pending' AND debit_receipt_coins IS NULL AND credit_receipt_coins IS NULL)
  OR (status='joined' AND debit_receipt_coins IS NOT NULL AND credit_receipt_coins IS NULL)
  OR (status='cashout_pending' AND debit_receipt_coins IS NOT NULL AND cashout_point IS NOT NULL AND reward IS NOT NULL AND cashout_type IN ('manual','auto') AND credit_receipt_coins IS NULL)
  OR (status='cashed' AND debit_receipt_coins IS NOT NULL AND cashout_point IS NOT NULL AND reward IS NOT NULL AND cashout_type IN ('manual','auto') AND credit_receipt_coins IS NOT NULL)
  OR (status='lost' AND debit_receipt_coins IS NOT NULL AND credit_receipt_coins IS NULL)
  OR status='manual_review'
 )
);

-- table: hosted_game_rocket_rounds
CREATE TABLE hosted_game_rocket_rounds (
 round_id TEXT PRIMARY KEY CHECK(length(round_id) BETWEEN 8 AND 120),
 game_slug TEXT NOT NULL DEFAULT 'star-rocket' CHECK(game_slug='star-rocket'),
 rate REAL NOT NULL CHECK(rate>0 AND rate<=1),
 takeoff_at INTEGER NOT NULL,
 crash_point REAL NOT NULL CHECK(crash_point>=1.01 AND crash_point<=1000),
 phase TEXT NOT NULL CHECK(phase IN ('bet','run','crashed','settle')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at INTEGER NOT NULL
);

-- table: hosted_game_rocket_stream_tickets
CREATE TABLE hosted_game_rocket_stream_tickets (
 ticket_hash TEXT PRIMARY KEY CHECK(length(ticket_hash)=64),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 lifecycle TEXT NOT NULL REFERENCES hosted_game_rocket_visits(lifecycle),
 expires_at INTEGER NOT NULL,
 used_at INTEGER
);

-- table: hosted_game_rocket_visits
CREATE TABLE hosted_game_rocket_visits (
 lifecycle TEXT PRIMARY KEY CHECK(length(lifecycle)=64),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 last_seen_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','closed'))
);

-- table: hosted_game_round_commands
CREATE TABLE "hosted_game_round_commands" (
 id TEXT PRIMARY KEY CHECK(length(id)=64), game_slug TEXT NOT NULL, auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL, table_id TEXT NOT NULL, round_no INTEGER NOT NULL, command_id TEXT NOT NULL,
 payload_hash TEXT NOT NULL CHECK(length(payload_hash)=64), bets_json TEXT NOT NULL,
 stake INTEGER NOT NULL CHECK(stake BETWEEN 1 AND 200000000000000), debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 status TEXT NOT NULL CHECK(status IN ('debit_pending','debited','settlement_pending','settled','manual_review')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,command_id),
 FOREIGN KEY(game_slug,round_no) REFERENCES hosted_game_rounds(game_slug,round_no)
);

-- table: hosted_game_round_settlements
CREATE TABLE hosted_game_round_settlements (
 id TEXT PRIMARY KEY CHECK(length(id)=64), game_slug TEXT NOT NULL, auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL, table_id TEXT NOT NULL, round_no INTEGER NOT NULL,
 stake INTEGER NOT NULL CHECK(stake>=0), payout INTEGER NOT NULL CHECK(payout>=0), net INTEGER NOT NULL,
 result_hash TEXT NOT NULL CHECK(length(result_hash)=64), credit_intent_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('credit_pending','settled','manual_review')),
 receipt_coins INTEGER CHECK(receipt_coins IS NULL OR receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,round_no),
 CHECK((status='settled' AND ((payout=0 AND receipt_coins IS NULL) OR (payout>0 AND receipt_coins IS NOT NULL))) OR status<>'settled')
);

-- table: hosted_game_rounds
CREATE TABLE hosted_game_rounds (
 game_slug TEXT NOT NULL, round_no INTEGER NOT NULL CHECK(round_no>=0),
 result_index INTEGER NOT NULL CHECK(result_index>=0), result_extra_json TEXT,
 result_hash TEXT NOT NULL CHECK(length(result_hash)=64),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(game_slug,round_no)
);

-- table: hosted_game_slot_spins
CREATE TABLE "hosted_game_slot_spins" (
 round_id TEXT PRIMARY KEY CHECK(length(round_id) BETWEEN 8 AND 100),
 game_slug TEXT NOT NULL CHECK(game_slug IN ('star-777','star-777-pro','star-box')),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 idempotency_key_hash TEXT NOT NULL CHECK(length(idempotency_key_hash)=64),
 debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 credit_intent_id TEXT CHECK(credit_intent_id IS NULL OR length(credit_intent_id)=64),
 bet INTEGER NOT NULL CHECK(bet BETWEEN 1 AND 100000),
 win INTEGER NOT NULL CHECK(win>=0),
 odds REAL NOT NULL CHECK(odds>=0 AND odds<=5000),
 detail_json TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('debit_pending','spin_pending','credit_pending','settled','manual_review')),
 debit_receipt_coins INTEGER CHECK(debit_receipt_coins IS NULL OR debit_receipt_coins>=0),
 credit_receipt_coins INTEGER CHECK(credit_receipt_coins IS NULL OR credit_receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,idempotency_key_hash),
 CHECK((status='settled' AND ((win=0 AND credit_receipt_coins IS NULL AND debit_receipt_coins IS NOT NULL) OR (win>0 AND credit_receipt_coins IS NOT NULL))) OR status<>'settled')
);

-- table: hosted_game_tpjp_claims
CREATE TABLE hosted_game_tpjp_claims (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 run_id TEXT NOT NULL REFERENCES hosted_game_tpjp_runs(id),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 auth_uid TEXT NOT NULL,
 main_stake INTEGER NOT NULL CHECK(main_stake>0),
 share INTEGER NOT NULL CHECK(share>0),
 credit_intent_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','credit_pending','paid','manual_review')),
 receipt_coins INTEGER CHECK(receipt_coins IS NULL OR receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(run_id,auth_uid),
 CHECK((status='paid' AND receipt_coins IS NOT NULL AND credit_intent_id IS NOT NULL) OR status<>'paid')
);

-- table: hosted_game_tpjp_contributions
CREATE TABLE hosted_game_tpjp_contributions (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 command_id TEXT NOT NULL,
 stake INTEGER NOT NULL CHECK(stake BETWEEN 1 AND 400000),
 contribution INTEGER NOT NULL CHECK(contribution BETWEEN 0 AND 4000),
 bets_json TEXT NOT NULL,
 payload_hash TEXT NOT NULL CHECK(length(payload_hash)=64),
 ledger_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','posted','manual_review')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,command_id),
 FOREIGN KEY(game_slug,auth_uid,command_id) REFERENCES hosted_game_round_commands(game_slug,auth_uid,command_id),
 FOREIGN KEY(ledger_id) REFERENCES hosted_game_tpjp_pool_ledger(id),
 CHECK(contribution=stake/100),
 CHECK((status='posted' AND ((contribution=0 AND ledger_id IS NULL) OR (contribution>0 AND ledger_id IS NOT NULL))) OR status<>'posted')
);

-- table: hosted_game_tpjp_pool_ledger
CREATE TABLE hosted_game_tpjp_pool_ledger (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 entry_type TEXT NOT NULL CHECK(entry_type IN ('contribution','jackpot_reserve')),
 amount INTEGER NOT NULL CHECK(amount>0),
 request_id TEXT NOT NULL UNIQUE,
 reference_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(game_slug) REFERENCES hosted_game_tpjp_pool_state(game_slug)
);

-- table: hosted_game_tpjp_pool_state
CREATE TABLE hosted_game_tpjp_pool_state (
 game_slug TEXT PRIMARY KEY CHECK(game_slug='star-tpjp'),
 pool_balance INTEGER NOT NULL DEFAULT 0 CHECK(pool_balance>=0),
 lifetime_contributions INTEGER NOT NULL DEFAULT 0 CHECK(lifetime_contributions>=0),
 lifetime_paid INTEGER NOT NULL DEFAULT 0 CHECK(lifetime_paid>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- table: hosted_game_tpjp_runs
CREATE TABLE hosted_game_tpjp_runs (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 result_hash TEXT NOT NULL CHECK(length(result_hash)=64),
 hand INTEGER NOT NULL CHECK(hand BETWEEN 0 AND 6),
 main_slot INTEGER NOT NULL CHECK(main_slot BETWEEN 0 AND 2),
 main_total INTEGER NOT NULL CHECK(main_total>=0),
 grade INTEGER NOT NULL CHECK(grade IN (0,10001,100000,1000000)),
 pct REAL NOT NULL CHECK(pct IN (0,0.1,0.3,0.5)),
 pool_before INTEGER NOT NULL CHECK(pool_before>=0),
 distributable INTEGER NOT NULL CHECK(distributable>=0 AND distributable<=pool_before),
 paid INTEGER NOT NULL CHECK(paid>=0 AND paid<=distributable),
 pool_after INTEGER NOT NULL CHECK(pool_after=pool_before-paid),
 winners INTEGER NOT NULL CHECK(winners>=0),
 shares_json TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('reserved','settled','manual_review')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,round_no)
);

-- table: hosted_game_wallet_intents
CREATE TABLE hosted_game_wallet_intents (
  id TEXT PRIMARY KEY CHECK (length(id)=64),
  game_slug TEXT NOT NULL CHECK (length(game_slug) BETWEEN 2 AND 64),
  auth_uid TEXT NOT NULL CHECK (length(auth_uid) BETWEEN 1 AND 128),
  room_id TEXT NOT NULL CHECK (length(room_id) BETWEEN 1 AND 128),
  table_id TEXT NOT NULL CHECK (length(table_id) BETWEEN 1 AND 128),
  action TEXT NOT NULL CHECK (action IN ('debit','credit')),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 250000000000000),
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 12 AND 80),
  round_id TEXT NOT NULL CHECK (length(round_id) BETWEEN 1 AND 100),
  payload_hash TEXT NOT NULL CHECK (length(payload_hash)=64),
  payload_json TEXT NOT NULL CHECK (length(payload_json)<=16000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','complete','manual_review')),
  receipt_coins INTEGER CHECK (receipt_coins IS NULL OR receipt_coins>=0),
  receipt_duplicate INTEGER CHECK (receipt_duplicate IS NULL OR receipt_duplicate IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  UNIQUE(game_slug,auth_uid,request_id),
  CHECK ((status='complete' AND receipt_coins IS NOT NULL AND completed_at IS NOT NULL)
      OR (status<>'complete' AND receipt_coins IS NULL AND completed_at IS NULL))
);

-- table: hosted_game_wallet_reviews
CREATE TABLE hosted_game_wallet_reviews (
  id TEXT PRIMARY KEY CHECK (length(id)=64),
  intent_id TEXT NOT NULL UNIQUE REFERENCES hosted_game_wallet_intents(id),
  game_slug TEXT NOT NULL CHECK (length(game_slug) BETWEEN 2 AND 64),
  reason TEXT NOT NULL CHECK (reason IN ('stale_pending')),
  first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observations INTEGER NOT NULL DEFAULT 1 CHECK (observations>=1),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','closed'))
);

-- table: players
CREATE TABLE players (id TEXT PRIMARY KEY, display_name TEXT NOT NULL, external_user_id TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: room_game_settings
CREATE TABLE room_game_settings (player_id TEXT NOT NULL REFERENCES players(id), game_id TEXT NOT NULL, settings_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(player_id,game_id));

-- table: room_game_stream_tickets
CREATE TABLE room_game_stream_tickets (ticket_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), game_id TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: sharika_app_game_sessions
CREATE TABLE sharika_app_game_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  game_slug TEXT NOT NULL,
  auth_uid TEXT NOT NULL,
  room_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  game_mode TEXT NOT NULL CHECK(game_mode IN ('room','center')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK((game_mode='center' AND room_id='center') OR (game_mode='room' AND length(room_id)>0))
);

-- table: sharika_board_match_commands
CREATE TABLE sharika_board_match_commands (
  match_id TEXT NOT NULL,
  auth_uid TEXT NOT NULL CHECK (length(auth_uid) BETWEEN 1 AND 128),
  command_id TEXT NOT NULL CHECK (length(command_id) BETWEEN 8 AND 100),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  response_json TEXT NOT NULL,
  resulting_version INTEGER NOT NULL CHECK (resulting_version >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (match_id, auth_uid, command_id),
  FOREIGN KEY (match_id, auth_uid)
    REFERENCES sharika_board_match_players(match_id, auth_uid) ON DELETE CASCADE
);

-- table: sharika_board_match_players
CREATE TABLE sharika_board_match_players (
  match_id TEXT NOT NULL,
  auth_uid TEXT NOT NULL CHECK (length(auth_uid) BETWEEN 1 AND 128),
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 3),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 64),
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (match_id, auth_uid),
  UNIQUE (match_id, seat),
  FOREIGN KEY (match_id) REFERENCES sharika_board_matches(id) ON DELETE CASCADE
);

-- table: sharika_board_matches
CREATE TABLE sharika_board_matches (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL CHECK (
    game_slug IN (
      'star-domino-1','star-domino-2','star-domino-3',
      'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3',
      'star-ludo-1','star-ludo-2','star-ludo-3'
    )
  ),
  room_id TEXT NOT NULL CHECK (length(room_id) BETWEEN 1 AND 128),
  table_id TEXT NOT NULL CHECK (length(table_id) BETWEEN 1 AND 128),
  phase TEXT NOT NULL CHECK (phase IN ('lobby','running','finished','cancelled')),
  mode TEXT NOT NULL CHECK (mode IN ('quick','classic','master','standard')),
  max_players INTEGER NOT NULL CHECK (max_players BETWEEN 2 AND 4),
  created_by_uid TEXT NOT NULL CHECK (length(created_by_uid) BETWEEN 1 AND 128),
  state_json TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- table: slot_spin_rounds
CREATE TABLE slot_spin_rounds (
  round_id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id),
  idempotency_key TEXT NOT NULL,
  bet INTEGER NOT NULL CHECK(bet > 0),
  win INTEGER NOT NULL DEFAULT 0 CHECK(win >= 0),
  odds REAL NOT NULL DEFAULT 0,
  detail_json TEXT NOT NULL,
  balance_after_bet INTEGER NOT NULL,
  settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
  balance_after INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(game_id,player_id,idempotency_key)
 );

-- table: star77_stream_tickets
CREATE TABLE star77_stream_tickets(ticket_hash TEXT PRIMARY KEY,player_id TEXT NOT NULL,expires_at TEXT NOT NULL,used INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: star_monkey_demo_commands
CREATE TABLE star_monkey_demo_commands (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), round_no INTEGER NOT NULL, command_id TEXT NOT NULL, stake INTEGER NOT NULL CHECK(stake>0), bets_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(player_id,command_id));

-- table: star_monkey_demo_global_rounds
CREATE TABLE star_monkey_demo_global_rounds (round_no INTEGER PRIMARY KEY, result_index INTEGER NOT NULL CHECK(result_index BETWEEN 0 AND 7), result_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: star_monkey_demo_rounds
CREATE TABLE star_monkey_demo_rounds (request_id TEXT PRIMARY KEY, round_id TEXT NOT NULL UNIQUE, result_index INTEGER NOT NULL CHECK(result_index BETWEEN 0 AND 7), result_name TEXT NOT NULL, result_hash TEXT NOT NULL, rng_version TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: star_monkey_demo_settlements
CREATE TABLE star_monkey_demo_settlements (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), round_no INTEGER NOT NULL, stake INTEGER NOT NULL, payout INTEGER NOT NULL, net INTEGER NOT NULL, balance_after INTEGER NOT NULL, settled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(player_id,round_no));

-- table: star_monkey_demo_wagers
CREATE TABLE star_monkey_demo_wagers (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), round_no INTEGER NOT NULL, command_id TEXT NOT NULL, slot_index INTEGER NOT NULL CHECK(slot_index BETWEEN 0 AND 9), amount INTEGER NOT NULL CHECK(amount>0), settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)), payout INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(player_id,command_id,slot_index));

-- table: star_room_demo_commands
CREATE TABLE star_room_demo_commands(player_id TEXT NOT NULL,game_id TEXT NOT NULL,command_id TEXT NOT NULL,round_no INTEGER NOT NULL,stake INTEGER NOT NULL,bets_json TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(player_id,game_id,command_id));

-- table: star_room_demo_rounds
CREATE TABLE star_room_demo_rounds(game_id TEXT NOT NULL,round_no INTEGER NOT NULL,result_index INTEGER NOT NULL,result_hash TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, result_extra TEXT,PRIMARY KEY(game_id,round_no));

-- table: star_room_demo_settlements
CREATE TABLE star_room_demo_settlements(id TEXT PRIMARY KEY,game_id TEXT NOT NULL,player_id TEXT NOT NULL,round_no INTEGER NOT NULL,stake INTEGER NOT NULL,payout INTEGER NOT NULL,net INTEGER NOT NULL,balance_after INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, jackpot INTEGER NOT NULL DEFAULT 0,UNIQUE(game_id,player_id,round_no));

-- table: star_room_demo_wagers
CREATE TABLE star_room_demo_wagers(id TEXT PRIMARY KEY,game_id TEXT NOT NULL,player_id TEXT NOT NULL,round_no INTEGER NOT NULL,command_id TEXT NOT NULL,slot_index INTEGER NOT NULL,amount INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: star_room_jackpot_runs
CREATE TABLE star_room_jackpot_runs (game_id TEXT NOT NULL, round_no INTEGER NOT NULL, event INTEGER NOT NULL, pool_before INTEGER NOT NULL, paid INTEGER NOT NULL, pool_after INTEGER NOT NULL, main_slot INTEGER NOT NULL, main_total INTEGER NOT NULL, grade INTEGER, pct REAL, winners INTEGER NOT NULL, shares_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(game_id,round_no));

-- table: star_room_jackpot_shares
CREATE TABLE star_room_jackpot_shares (game_id TEXT NOT NULL, round_no INTEGER NOT NULL, player_id TEXT NOT NULL, main_stake INTEGER NOT NULL, share INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(game_id,round_no,player_id));

-- table: star_room_jackpot_state
CREATE TABLE star_room_jackpot_state (game_id TEXT PRIMARY KEY, pool INTEGER NOT NULL, seed INTEGER NOT NULL, accrual_pct REAL NOT NULL, grade_json TEXT NOT NULL, pct_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- table: wallet_ledger
CREATE TABLE wallet_ledger (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), request_id TEXT NOT NULL, entry_type TEXT NOT NULL CHECK(entry_type IN ('credit','debit','refund','adjustment')), amount INTEGER NOT NULL CHECK(amount>0), balance_after INTEGER NOT NULL CHECK(balance_after>=0), reference_type TEXT, reference_id TEXT, note TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(player_id,request_id));

-- table: wallets
CREATE TABLE wallets (player_id TEXT PRIMARY KEY REFERENCES players(id), currency TEXT NOT NULL DEFAULT 'VCOIN' CHECK(currency='VCOIN'), balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

-- index: board_matches_lobby_idx
CREATE INDEX board_matches_lobby_idx ON board_matches(game_slug,phase,created_at);

-- index: crash_events_round
CREATE INDEX crash_events_round ON crash_events(round_id,event_id);

-- index: crash_positions_idem
CREATE UNIQUE INDEX crash_positions_idem ON crash_positions(player_id,idempotency_key);

-- index: crash_positions_player
CREATE INDEX crash_positions_player ON crash_positions(player_id,round_id);

-- index: crash_rounds_recent
CREATE INDEX crash_rounds_recent ON crash_rounds(game_id,created_at DESC);

-- index: crash_stream_expiry
CREATE INDEX crash_stream_expiry ON crash_stream_tickets(expires_at);

-- index: crash_visits_player
CREATE INDEX crash_visits_player ON crash_visits(player_id,status,expires_at);

-- index: idx_board_results_game_time
CREATE INDEX idx_board_results_game_time ON board_match_results(game_slug,finished_at);

-- index: idx_board_results_player_time
CREATE INDEX idx_board_results_player_time ON board_match_results(player_id,finished_at);

-- index: idx_hosted_game_wallet_intents_pending
CREATE INDEX idx_hosted_game_wallet_intents_pending
  ON hosted_game_wallet_intents(status,created_at);

-- index: idx_hosted_game_wallet_intents_round
CREATE INDEX idx_hosted_game_wallet_intents_round
  ON hosted_game_wallet_intents(game_slug,auth_uid,round_id,action);

-- index: idx_hosted_game_wallet_reviews_open
CREATE INDEX idx_hosted_game_wallet_reviews_open
  ON hosted_game_wallet_reviews(status,last_seen_at);

-- index: idx_hosted_rocket_positions_pending
CREATE INDEX idx_hosted_rocket_positions_pending
 ON hosted_game_rocket_positions(status,updated_at);

-- index: idx_hosted_rocket_positions_user
CREATE INDEX idx_hosted_rocket_positions_user
 ON hosted_game_rocket_positions(auth_uid,room_id,table_id,status,created_at);

-- index: idx_hosted_rocket_round_history
CREATE INDEX idx_hosted_rocket_round_history
 ON hosted_game_rocket_rounds(phase,created_at);

-- index: idx_hosted_rocket_stream_expiry
CREATE INDEX idx_hosted_rocket_stream_expiry
 ON hosted_game_rocket_stream_tickets(expires_at,used_at);

-- index: idx_hosted_rocket_visits_user
CREATE INDEX idx_hosted_rocket_visits_user
 ON hosted_game_rocket_visits(auth_uid,status,expires_at);

-- index: idx_hosted_round_commands_due
CREATE INDEX idx_hosted_round_commands_due ON hosted_game_round_commands(status,updated_at);

-- index: idx_hosted_round_settlements_due
CREATE INDEX idx_hosted_round_settlements_due ON hosted_game_round_settlements(status,updated_at);

-- index: idx_hosted_slot_spins_pending
CREATE INDEX idx_hosted_slot_spins_pending
 ON hosted_game_slot_spins(status,updated_at);

-- index: idx_hosted_slot_spins_user_recent
CREATE INDEX idx_hosted_slot_spins_user_recent
 ON hosted_game_slot_spins(game_slug,auth_uid,created_at);

-- index: idx_hosted_tpjp_claims_due
CREATE INDEX idx_hosted_tpjp_claims_due ON hosted_game_tpjp_claims(status,updated_at);

-- index: idx_hosted_tpjp_contribution_once
CREATE UNIQUE INDEX idx_hosted_tpjp_contribution_once
 ON hosted_game_tpjp_pool_ledger(reference_id) WHERE entry_type='contribution';

-- index: idx_hosted_tpjp_contributions_round
CREATE INDEX idx_hosted_tpjp_contributions_round ON hosted_game_tpjp_contributions(game_slug,round_no,status);

-- index: idx_hosted_tpjp_ledger_round
CREATE INDEX idx_hosted_tpjp_ledger_round ON hosted_game_tpjp_pool_ledger(game_slug,round_no,entry_type);

-- index: idx_hosted_tpjp_reserve_once
CREATE UNIQUE INDEX idx_hosted_tpjp_reserve_once
 ON hosted_game_tpjp_pool_ledger(reference_id) WHERE entry_type='jackpot_reserve';

-- index: idx_ledger_player_created
CREATE INDEX idx_ledger_player_created ON wallet_ledger(player_id,created_at DESC);

-- index: idx_rounds_game_created
CREATE INDEX idx_rounds_game_created ON game_rounds(game_slug,created_at DESC);

-- index: idx_rounds_player_created
CREATE INDEX idx_rounds_player_created ON game_rounds(player_id,created_at DESC);

-- index: idx_sessions_player_status
CREATE INDEX idx_sessions_player_status ON game_sessions(player_id,status);

-- index: idx_sharika_app_sessions_expiry
CREATE INDEX idx_sharika_app_sessions_expiry
  ON sharika_app_game_sessions(expires_at,revoked_at);

-- index: idx_sharika_app_sessions_user
CREATE INDEX idx_sharika_app_sessions_user
  ON sharika_app_game_sessions(auth_uid,expires_at);

-- index: idx_sharika_board_match_commands_created
CREATE INDEX idx_sharika_board_match_commands_created
  ON sharika_board_match_commands(match_id, created_at);

-- index: idx_sharika_board_match_players_uid
CREATE INDEX idx_sharika_board_match_players_uid
  ON sharika_board_match_players(auth_uid, match_id);

-- index: idx_sharika_board_matches_room
CREATE INDEX idx_sharika_board_matches_room
  ON sharika_board_matches(room_id, table_id, game_slug, phase, created_at);

-- index: idx_star_monkey_demo_wagers_round_player
CREATE INDEX idx_star_monkey_demo_wagers_round_player ON star_monkey_demo_wagers(round_no,player_id,settled);

-- index: slot_spin_player_recent
CREATE INDEX slot_spin_player_recent ON slot_spin_rounds(game_id,player_id,created_at DESC);

-- index: slot_spin_round_pending
CREATE INDEX slot_spin_round_pending ON slot_spin_rounds(game_id,settled,created_at);

-- index: star77_stream_tickets_expiry_idx
CREATE INDEX star77_stream_tickets_expiry_idx ON star77_stream_tickets(expires_at,used);

-- index: star_room_demo_wagers_player_idx
CREATE INDEX star_room_demo_wagers_player_idx ON star_room_demo_wagers(game_id,player_id,round_no);

-- index: star_room_demo_wagers_round_idx
CREATE INDEX star_room_demo_wagers_round_idx ON star_room_demo_wagers(game_id,round_no,slot_index);

-- trigger: hosted_rocket_cashout_intent_immutable
CREATE TRIGGER hosted_rocket_cashout_intent_immutable
BEFORE UPDATE OF cashout_request_hash,cashout_type,cashout_point,reward
ON hosted_game_rocket_positions
WHEN OLD.status<>'joined'
BEGIN
 SELECT RAISE(ABORT,'rocket_cashout_intent_immutable');
END;

-- trigger: hosted_rocket_credit_intent_immutable
CREATE TRIGGER hosted_rocket_credit_intent_immutable
BEFORE UPDATE OF credit_intent_id
ON hosted_game_rocket_positions
WHEN OLD.credit_intent_id IS NOT NULL AND NEW.credit_intent_id IS NOT OLD.credit_intent_id
BEGIN
 SELECT RAISE(ABORT,'rocket_credit_intent_immutable');
END;

-- trigger: hosted_rocket_immutable_bet_fields
CREATE TRIGGER hosted_rocket_immutable_bet_fields
BEFORE UPDATE OF round_id,game_slug,auth_uid,room_id,table_id,slot,amount,bet_request_hash,debit_intent_id
ON hosted_game_rocket_positions
BEGIN
 SELECT RAISE(ABORT,'rocket_bet_fields_immutable');
END;

-- trigger: hosted_rocket_validate_bet_insert
CREATE TRIGGER hosted_rocket_validate_bet_insert
BEFORE INSERT ON hosted_game_rocket_positions
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM hosted_game_rocket_rounds r
  JOIN hosted_game_rocket_control c ON c.game_slug=r.game_slug AND c.round_id=r.round_id
  WHERE r.round_id=NEW.round_id AND r.phase='bet'
    AND r.takeoff_at > CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 ) THEN RAISE(ABORT,'rocket_round_not_betting') END;
 SELECT CASE WHEN COALESCE((
  SELECT SUM(amount) FROM hosted_game_rocket_positions
  WHERE round_id=NEW.round_id AND auth_uid=NEW.auth_uid
 ),0)+NEW.amount>200000 THEN RAISE(ABORT,'rocket_round_stake_limit') END;
END;

-- trigger: hosted_rocket_wallet_receipts_immutable
CREATE TRIGGER hosted_rocket_wallet_receipts_immutable
BEFORE UPDATE OF debit_receipt_coins,credit_receipt_coins
ON hosted_game_rocket_positions
WHEN (OLD.debit_receipt_coins IS NOT NULL AND NEW.debit_receipt_coins IS NOT OLD.debit_receipt_coins)
  OR (OLD.credit_receipt_coins IS NOT NULL AND NEW.credit_receipt_coins IS NOT OLD.credit_receipt_coins)
BEGIN
 SELECT RAISE(ABORT,'rocket_wallet_receipt_immutable');
END;

-- trigger: hosted_tpjp_claim_financial_fields_immutable
CREATE TRIGGER hosted_tpjp_claim_financial_fields_immutable
BEFORE UPDATE OF run_id,auth_uid,main_stake,share ON hosted_game_tpjp_claims
BEGIN SELECT RAISE(ABORT,'tpjp_claim_immutable'); END;

-- trigger: hosted_tpjp_claim_intent_immutable
CREATE TRIGGER hosted_tpjp_claim_intent_immutable
BEFORE UPDATE OF credit_intent_id ON hosted_game_tpjp_claims
WHEN OLD.credit_intent_id IS NOT NULL AND NEW.credit_intent_id IS NOT OLD.credit_intent_id
BEGIN SELECT RAISE(ABORT,'tpjp_claim_intent_immutable'); END;

-- trigger: hosted_tpjp_claim_receipt_immutable
CREATE TRIGGER hosted_tpjp_claim_receipt_immutable
BEFORE UPDATE OF receipt_coins ON hosted_game_tpjp_claims
WHEN OLD.receipt_coins IS NOT NULL AND NEW.receipt_coins IS NOT OLD.receipt_coins
BEGIN SELECT RAISE(ABORT,'tpjp_claim_receipt_immutable'); END;

-- trigger: hosted_tpjp_contribution_financial_fields_immutable
CREATE TRIGGER hosted_tpjp_contribution_financial_fields_immutable
BEFORE UPDATE OF game_slug,auth_uid,room_id,table_id,round_no,command_id,stake,contribution,bets_json,payload_hash
ON hosted_game_tpjp_contributions
BEGIN SELECT RAISE(ABORT,'tpjp_contribution_immutable'); END;

-- trigger: hosted_tpjp_contribution_ledger_link_once
CREATE TRIGGER hosted_tpjp_contribution_ledger_link_once
BEFORE UPDATE OF ledger_id ON hosted_game_tpjp_contributions
WHEN OLD.ledger_id IS NOT NULL AND NEW.ledger_id IS NOT OLD.ledger_id
BEGIN SELECT RAISE(ABORT,'tpjp_contribution_ledger_link_immutable'); END;

-- trigger: hosted_tpjp_ledger_apply
CREATE TRIGGER hosted_tpjp_ledger_apply
AFTER INSERT ON hosted_game_tpjp_pool_ledger
BEGIN
 UPDATE hosted_game_tpjp_pool_state
 SET pool_balance=pool_balance+CASE WHEN NEW.entry_type='contribution' THEN NEW.amount ELSE -NEW.amount END,
     lifetime_contributions=lifetime_contributions+CASE WHEN NEW.entry_type='contribution' THEN NEW.amount ELSE 0 END,
     lifetime_paid=lifetime_paid+CASE WHEN NEW.entry_type='jackpot_reserve' THEN NEW.amount ELSE 0 END,
     updated_at=CURRENT_TIMESTAMP
 WHERE game_slug=NEW.game_slug;
END;

-- trigger: hosted_tpjp_pool_ledger_no_delete
CREATE TRIGGER hosted_tpjp_pool_ledger_no_delete
BEFORE DELETE ON hosted_game_tpjp_pool_ledger BEGIN SELECT RAISE(ABORT,'tpjp_pool_ledger_immutable'); END;

-- trigger: hosted_tpjp_pool_ledger_no_update
CREATE TRIGGER hosted_tpjp_pool_ledger_no_update
BEFORE UPDATE ON hosted_game_tpjp_pool_ledger BEGIN SELECT RAISE(ABORT,'tpjp_pool_ledger_immutable'); END;

-- trigger: hosted_tpjp_reserve_requires_funds
CREATE TRIGGER hosted_tpjp_reserve_requires_funds
BEFORE INSERT ON hosted_game_tpjp_pool_ledger
WHEN NEW.entry_type='jackpot_reserve'
 AND COALESCE((SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug=NEW.game_slug),0)<NEW.amount
BEGIN SELECT RAISE(ABORT,'tpjp_pool_insufficient'); END;

-- trigger: hosted_tpjp_run_financial_fields_immutable
CREATE TRIGGER hosted_tpjp_run_financial_fields_immutable
BEFORE UPDATE OF result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json
ON hosted_game_tpjp_runs BEGIN SELECT RAISE(ABORT,'tpjp_run_immutable'); END;

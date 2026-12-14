CREATE TABLE IF NOT EXISTS sharika_ranking_reward_policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('sending','recharge','game')),
  period TEXT NOT NULL CHECK(period IN ('daily','weekly','monthly')),
  metric TEXT NOT NULL CHECK(metric IN ('coins','wins','stake','payout')),
  game_code TEXT,
  targets_json TEXT NOT NULL CHECK(json_valid(targets_json)),
  prizes_json TEXT NOT NULL CHECK(json_valid(prizes_json)),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  auto_award INTEGER NOT NULL CHECK(auto_award IN (0,1)),
  effective_from TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((kind='game' AND metric IN ('wins','stake','payout')) OR
    (kind IN ('sending','recharge') AND metric='coins' AND game_code IS NULL))
);
CREATE TABLE IF NOT EXISTS sharika_ranking_reward_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_key TEXT NOT NULL,
  policy_id INTEGER NOT NULL REFERENCES sharika_ranking_reward_policies(id),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  winner_count INTEGER NOT NULL DEFAULT 0 CHECK(winner_count BETWEEN 0 AND 7),
  awarded_coins INTEGER NOT NULL DEFAULT 0 CHECK(awarded_coins>=0),
  issued_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(policy_key,period_start)
);
CREATE TABLE IF NOT EXISTS sharika_ranking_reward_awards (
  batch_id INTEGER NOT NULL REFERENCES sharika_ranking_reward_batches(id),
  rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 7),
  user_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  score TEXT NOT NULL,
  coins INTEGER NOT NULL CHECK(coins BETWEEN 1 AND 1000000),
  PRIMARY KEY(batch_id,rank),
  UNIQUE(batch_id,user_uid)
);
CREATE TABLE IF NOT EXISTS sharika_ranking_reward_control (
  id INTEGER PRIMARY KEY CHECK(id=1),
  paused INTEGER NOT NULL DEFAULT 1 CHECK(paused IN (0,1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sharika_center_publishing (
 id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 2 AND 80),
 kind TEXT NOT NULL CHECK(kind IN ('game','ranking','event','module')),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 2 AND 100),
 published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
 sort_order INTEGER NOT NULL DEFAULT 0,
 updated_by TEXT,
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sharika_star_event_rewards (
  event_id INTEGER NOT NULL REFERENCES sharika_events(id),
  rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 3),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  coins INTEGER NOT NULL CHECK(coins IN (500000,1000000,1500000)),
  frame_item_id TEXT NOT NULL REFERENCES sharika_cosmetics_catalog(id),
  awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(event_id, auth_uid)
);
CREATE INDEX IF NOT EXISTS sharika_ranking_reward_policy_lookup
  ON sharika_ranking_reward_policies(policy_key,effective_from DESC,id DESC);
CREATE INDEX IF NOT EXISTS ix_sharika_center_visible
 ON sharika_center_publishing(kind,published,sort_order);
CREATE TRIGGER IF NOT EXISTS sharika_star_event_lock_after_award
BEFORE UPDATE ON sharika_events
WHEN EXISTS(SELECT 1 FROM sharika_star_event_rewards r WHERE r.event_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'awarded_event_locked'); END;
INSERT OR IGNORE INTO sharika_ranking_reward_control(id,paused) VALUES(1,1);
UPDATE sharika_ranking_reward_control SET paused=1 WHERE id=1 AND paused<>1;
INSERT OR IGNORE INTO sharika_center_publishing(id,kind,title,published,sort_order) VALUES
('assets','module','Royal Assets',0,4),
('events','module','Event Center',1,1),
('wallet','module','Wallet Center',0,2),
('gifts','module','Gift Center',0,3),
('cp','ranking','CP Ranking',1,4),
('agency','ranking','Agency Ranking',0,5),
('gift','ranking','Gift Ranking',0,8),
('weekly','ranking','Weekly Champion',1,9),
('event','ranking','Event Ranking',1,10),
('rich','ranking','Rich Ranking',1,1),
('charm','ranking','Charm Ranking',1,2),
('room','ranking','Room Ranking',1,3),
('games','ranking','Verified Game Winners',1,4),
('bd','ranking','BD Ranking',1,6),
('host','ranking','Host Ranking',1,7),
('greedy-wheel','game','Greedy Wheel',1,4);
UPDATE sharika_center_publishing SET published=1,updated_at=datetime('now') WHERE id IN ('cp','weekly','event','events','games','greedy-wheel') AND published=0;


CREATE TABLE IF NOT EXISTS sharika_star_event_rewards (
  event_id INTEGER NOT NULL REFERENCES sharika_events(id),
  rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 3),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  coins INTEGER NOT NULL CHECK(coins IN (500000,1000000,1500000)),
  frame_item_id TEXT NOT NULL REFERENCES sharika_cosmetics_catalog(id),
  awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(event_id, auth_uid)
);
CREATE TRIGGER IF NOT EXISTS sharika_star_event_lock_after_award
BEFORE UPDATE ON sharika_events
WHEN EXISTS(SELECT 1 FROM sharika_star_event_rewards r WHERE r.event_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'awarded_event_locked'); END;

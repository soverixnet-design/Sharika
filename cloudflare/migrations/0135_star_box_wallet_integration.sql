-- Register Star Box as a Sharika Wallet game, but keep it unpublished and
-- disabled until the isolated Worker route and end-to-end staging QA pass.
-- This migration is staging-only through the dedicated staging migration workflow.
-- This registry predates the checked-in migration chain in some staging snapshots;
-- create the same additive schema only when a local migration test database lacks it.
CREATE TABLE IF NOT EXISTS sharika_game_integrations (
 game_slug TEXT PRIMARY KEY,
 game_name TEXT NOT NULL,
 launch_path TEXT NOT NULL,
 multiplayer INTEGER NOT NULL DEFAULT 0 CHECK(multiplayer IN (0,1)),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 wallet_mode TEXT NOT NULL DEFAULT 'sharika-coins' CHECK(wallet_mode IN ('sharika-coins','demo-only')),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
UPDATE sharika_game_integrations
 SET game_name='Star Box',
     launch_path='/games/star-box/index.html',
     multiplayer=0,
     enabled=0,
     wallet_mode='sharika-coins',
     updated_at=datetime('now')
 WHERE game_slug='star-box';

INSERT INTO sharika_game_catalog(id,enabled)
 VALUES('star-box',0)
 ON CONFLICT(id) DO UPDATE SET enabled=0,updated_at=datetime('now');

INSERT INTO sharika_center_publishing(id,kind,title,published,sort_order)
 VALUES('star-box','game','Star Box',0,90)
 ON CONFLICT(id) DO UPDATE SET
  kind='game',title='Star Box',published=0,sort_order=90,updated_at=datetime('now');

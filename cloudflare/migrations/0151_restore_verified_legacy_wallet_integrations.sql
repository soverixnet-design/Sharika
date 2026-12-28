-- Restore only legacy games that already have server-owned D1 wallet handlers
-- and authenticated parent-frame clients covered by tests.
-- Staging only: no wallet balances, ledgers, or settlement records are modified.
-- The live Sharika D1 already has this table. Keep the migration self-contained
-- for isolated SQLite regression fixtures that start from only tracked migrations.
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
INSERT OR IGNORE INTO sharika_game_integrations
 (game_slug,game_name,launch_path,multiplayer,enabled,wallet_mode)
VALUES
 ('royal-ace','SuperAce Deluxe','/games/original-games/royal-ace-deluxe.html',0,1,'sharika-coins'),
 ('cleopatra','Cleopatra Gold Deluxe','/games/original-games/cleopatra-slot.html',0,1,'sharika-coins'),
 ('food-deluxe','Food Wheel Deluxe','/games/original-games/food-wheel-deluxe.html',0,1,'sharika-coins'),
 ('fruit-royale','Fruit Royale','/games/fruit-royale/index.html',0,1,'sharika-coins'),
 ('greedy-classic','Greedy Classic','/games/original-games/greedy-classic.html',0,1,'sharika-coins'),
 ('greedy-wheel','Greedy Wheel','/games/greedy-wheel/index.html',0,1,'sharika-coins'),
 ('sovera-gaddy','Sovera Gaddy','/games/original-games/sovera-gaddy-game.html',0,1,'sharika-coins');

INSERT OR IGNORE INTO d1_migrations(name)
VALUES('0151_restore_verified_legacy_wallet_integrations.sql');

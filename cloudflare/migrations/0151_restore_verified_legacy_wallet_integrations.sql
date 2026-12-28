-- Restore only legacy games that already have server-owned D1 wallet handlers
-- and authenticated parent-frame clients covered by tests.
-- Staging only: no wallet balances, ledgers, or settlement records are modified.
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

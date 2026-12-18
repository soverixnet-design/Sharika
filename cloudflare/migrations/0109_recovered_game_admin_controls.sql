-- Add existing recovered games to the Super Admin game catalogue.
-- Existing users, balances, game history and wallet ledgers are untouched.
INSERT OR IGNORE INTO sharika_game_catalog(id,enabled) VALUES
 ('star-lion',1),
 ('star-tpjp',1),
 ('star-domino-3',1);

INSERT OR IGNORE INTO sharika_center_publishing(id,kind,title,published,sort_order) VALUES
 ('star-lion','game','Star Lion',1,13),
 ('star-tpjp','game','Star TPJP',1,14),
 ('star-domino-3','game','Star Domino 3',1,15);

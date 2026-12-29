-- Register every recovered Original game in the private Games Admin catalog.
-- Existing playable Greedy and the seven adapter-backed games retain their current state.
-- All newly registered games remain disabled and unpublished until their server adapters pass QA.
INSERT OR IGNORE INTO sharika_game_catalog(id,enabled) VALUES
 ('b45',0),
 ('blackbeard',0),
 ('crashrocket',0),
 ('egyptianqueen',0),
 ('gateszagros',0),
 ('kawayasngar',0),
 ('kurdistanbridge',0),
 ('mrmar',0),
 ('oceanhunter',0),
 ('zeustreasures',0);

INSERT OR IGNORE INTO sharika_center_publishing(id,kind,title,published,sort_order) VALUES
 ('b45','game','B45',0,108),
 ('blackbeard','game','Black Beard',0,109),
 ('crashrocket','game','Crash Rocket',0,110),
 ('egyptianqueen','game','Ancient Egyptian Queen',0,111),
 ('gateszagros','game','Gates of Zagros',0,112),
 ('kawayasngar','game','Kaway Asngar',0,113),
 ('kurdistanbridge','game','Kurdistan Bridge',0,114),
 ('mrmar','game','Mr. Mar',0,115),
 ('oceanhunter','game','Ocean Hunter',0,116),
 ('zeustreasures','game','Zeus Treasures',0,117);

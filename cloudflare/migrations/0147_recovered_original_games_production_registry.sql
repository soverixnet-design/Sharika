-- Register the 18 recovered original games in Production as distinct products.
-- All rows remain disabled and unpublished until runtime QA is completed.
-- First-party self-owned games do not require a third-party tenant license.
INSERT OR IGNORE INTO sharika_game_catalog(id,enabled) VALUES
 ('arabnations',0),('b45',0),('blackbeard',0),('crashrocket',0),
 ('egyptianqueen',0),('gateszagros',0),('geyzargreedy',0),('kawayasngar',0),
 ('kurdistanbridge',0),('kurdishwolf',0),('lucky77',0),('luckywheel',0),
 ('mrmar',0),('oceanhunter',0),('roulette',0),('teenpatti',0),
 ('zeustreasures',0),('greedy',0);

INSERT OR IGNORE INTO sharika_center_publishing(id,kind,title,published,sort_order) VALUES
 ('arabnations','game','Arab Nations',0,101),
 ('geyzargreedy','game','Geyzar Greedy',0,102),
 ('kurdishwolf','game','Kurdish Wolf',0,103),
 ('lucky77','game','Lucky 77 Pro',0,104),
 ('luckywheel','game','Lucky Wheel',0,105),
 ('roulette','game','Roulette',0,106),
 ('teenpatti','game','Teen Patti',0,107),
 ('b45','game','B45',0,108),
 ('blackbeard','game','Black Beard',0,109),
 ('crashrocket','game','Crash Rocket',0,110),
 ('egyptianqueen','game','Ancient Egyptian Queen',0,111),
 ('gateszagros','game','Gates of Zagros',0,112),
 ('kawayasngar','game','Kaway Asngar',0,113),
 ('kurdistanbridge','game','Kurdistan Bridge',0,114),
 ('mrmar','game','Mr Mar',0,115),
 ('oceanhunter','game','Ocean Hunter',0,116),
 ('zeustreasures','game','Zeus Treasures',0,117),
 ('greedy','game','Monkey Greedy',0,118);

INSERT OR IGNORE INTO sharika_game_integrations
 (game_slug,game_name,launch_path,multiplayer,enabled,wallet_mode) VALUES
 ('arabnations','Arab Nations','/games/arabnations/index.html',0,0,'sharika-coins'),
 ('b45','B45','/games/b45/index.html',0,0,'sharika-coins'),
 ('blackbeard','Black Beard','/games/blackbeard/index.html',0,0,'sharika-coins'),
 ('crashrocket','Crash Rocket','/games/crashrocket/index.html',0,0,'sharika-coins'),
 ('egyptianqueen','Ancient Egyptian Queen','/games/egyptianqueen/index.html',0,0,'sharika-coins'),
 ('gateszagros','Gates of Zagros','/games/gateszagros/index.html',0,0,'sharika-coins'),
 ('geyzargreedy','Geyzar Greedy','/games/geyzargreedy/index.html',0,0,'sharika-coins'),
 ('kawayasngar','Kaway Asngar','/games/kawayasngar/index.html',0,0,'sharika-coins'),
 ('kurdistanbridge','Kurdistan Bridge','/games/kurdistanbridge/index.html',0,0,'sharika-coins'),
 ('kurdishwolf','Kurdish Wolf','/games/kurdishwolf/index.html',0,0,'sharika-coins'),
 ('lucky77','Lucky 77 Pro','/games/lucky77/index.html',0,0,'sharika-coins'),
 ('luckywheel','Lucky Wheel','/games/luckywheel/index.html',0,0,'sharika-coins'),
 ('mrmar','Mr Mar','/games/mrmar/index.html',1,0,'sharika-coins'),
 ('oceanhunter','Ocean Hunter','/games/oceanhunter/index.html',0,0,'sharika-coins'),
 ('roulette','Roulette','/games/roulette/index.html',0,0,'sharika-coins'),
 ('teenpatti','Teen Patti','/games/teenpatti/index.html',0,0,'sharika-coins'),
 ('zeustreasures','Zeus Treasures','/games/zeustreasures/index.html',0,0,'sharika-coins'),
 ('greedy','Monkey Greedy','/games/greedy/index.html',0,0,'sharika-coins');

INSERT OR IGNORE INTO sharika_game_license_products
 (game_id,provider,version,launch_path,adapter_key,wallet_mode,license_enforced,adapter_state,readiness_note) VALUES
 ('arabnations','sharika','1.0.0','/games/arabnations/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('b45','sharika','1.0.0','/games/b45/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('blackbeard','sharika','1.0.0','/games/blackbeard/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('crashrocket','sharika','1.0.0','/games/crashrocket/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('egyptianqueen','sharika','1.0.0','/games/egyptianqueen/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('gateszagros','sharika','1.0.0','/games/gateszagros/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('geyzargreedy','sharika','1.0.0','/games/geyzargreedy/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('kawayasngar','sharika','1.0.0','/games/kawayasngar/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('kurdistanbridge','sharika','1.0.0','/games/kurdistanbridge/index.html','kurdistan-bridge-server-replay-v1','none',0,'ready_for_qa','Score-only runner. Server replay verifies run traces; entry fee and coin reward are zero.'),
 ('kurdishwolf','sharika','1.0.0','/games/kurdishwolf/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('lucky77','sharika','1.0.0','/games/lucky77/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('luckywheel','sharika','1.0.0','/games/luckywheel/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('mrmar','sharika','1.0.0','/games/mrmar/index.html','mrmar-room-do-v1','sharika-coins',0,'ready_for_qa','Production registered; Durable Object multiplayer and settlement QA pending.'),
 ('oceanhunter','sharika','1.0.0','/games/oceanhunter/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('roulette','sharika','1.0.0','/games/roulette/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('teenpatti','sharika','1.0.0','/games/teenpatti/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('zeustreasures','sharika','1.0.0','/games/zeustreasures/index.html','sharika-hosted-wallet-v1','sharika-coins',0,'ready_for_qa','Production registered; authenticated game-loop and wallet settlement QA pending.'),
 ('greedy','sharika','1.0.0','/games/greedy/index.html','monkey-greedy-adapter-v1','sharika-coins',0,'ready_for_qa','Production registered; hosted session and wallet settlement QA pending.');

-- Reconcile registry metadata from the authoritative integration catalogue.
-- This is staging-safe and additive: it does not activate adapters, licenses,
-- change wallet balances, enable games, or alter publication state.
UPDATE sharika_game_license_products
SET
 launch_path = (
   SELECT i.launch_path FROM sharika_game_integrations i
   WHERE i.game_slug = sharika_game_license_products.game_id
 ),
 wallet_mode = CASE
   WHEN game_id GLOB 'star-ludo-[1-3]'
     OR game_id GLOB 'star-domino-[1-3]'
     OR game_id GLOB 'star-jackaroo-[1-3]' THEN 'none'
   WHEN EXISTS (
     SELECT 1 FROM sharika_game_integrations i
     WHERE i.game_slug=sharika_game_license_products.game_id
       AND i.wallet_mode='sharika-coins'
   ) THEN 'sharika-coins'
   ELSE wallet_mode
 END,
 adapter_key = CASE
   WHEN game_id GLOB 'star-ludo-[1-3]'
     OR game_id GLOB 'star-domino-[1-3]'
     OR game_id GLOB 'star-jackaroo-[1-3]' THEN 'sharika-free-multiplayer-v1'
   WHEN game_id IN (
     'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
     'geyzargreedy','kawayasngar','kurdishwolf','lucky77','luckywheel','oceanhunter',
     'roulette','teenpatti','zeustreasures',
     'star-royal-1','star-royal-2','star-royal-3',
     'star-orbit-1','star-orbit-2','star-orbit-3',
     'star-football-1','star-football-2','star-football-3',
     'star-racing-1','star-racing-2','star-racing-3',
     'star-monkey-1','star-monkey-2','star-monkey-3',
     'star-forest-1','star-forest-2','star-forest-3',
     'star-77','star-777','star-777-pro','star-rocket',
     'star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion'
   ) THEN 'sharika-hosted-wallet-v1'
   ELSE adapter_key
 END,
 adapter_state = CASE
   WHEN (
     game_id GLOB 'star-ludo-[1-3]'
     OR game_id GLOB 'star-domino-[1-3]'
     OR game_id GLOB 'star-jackaroo-[1-3]'
     OR game_id IN (
       'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
       'geyzargreedy','kawayasngar','kurdishwolf','lucky77','luckywheel','oceanhunter',
       'roulette','teenpatti','zeustreasures',
       'star-royal-1','star-royal-2','star-royal-3',
       'star-orbit-1','star-orbit-2','star-orbit-3',
       'star-football-1','star-football-2','star-football-3',
       'star-racing-1','star-racing-2','star-racing-3',
       'star-monkey-1','star-monkey-2','star-monkey-3',
       'star-forest-1','star-forest-2','star-forest-3',
       'star-77','star-777','star-777-pro','star-rocket',
       'star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion'
     )
   )
   AND EXISTS (
     SELECT 1 FROM sharika_game_integrations i
     JOIN sharika_game_catalog c ON c.id=i.game_slug
     JOIN sharika_center_publishing p ON p.id=i.game_slug AND p.kind='game'
     WHERE i.game_slug=sharika_game_license_products.game_id
       AND i.enabled=1 AND c.enabled=1 AND p.published=1
       AND i.launch_path='/games/'||i.game_slug||'/index.html'
       AND (
         (i.multiplayer=1 AND (
           i.game_slug GLOB 'star-ludo-[1-3]'
           OR i.game_slug GLOB 'star-domino-[1-3]'
           OR i.game_slug GLOB 'star-jackaroo-[1-3]'
         ))
         OR (i.wallet_mode='sharika-coins' AND i.game_slug NOT IN ('mrmar'))
       )
   ) THEN 'ready_for_qa'
   ELSE adapter_state
 END,
 readiness_note = CASE
   WHEN (
     game_id GLOB 'star-ludo-[1-3]'
     OR game_id GLOB 'star-domino-[1-3]'
     OR game_id GLOB 'star-jackaroo-[1-3]'
     OR game_id IN (
       'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
       'geyzargreedy','kawayasngar','kurdishwolf','lucky77','luckywheel','oceanhunter',
       'roulette','teenpatti','zeustreasures',
       'star-royal-1','star-royal-2','star-royal-3',
       'star-orbit-1','star-orbit-2','star-orbit-3',
       'star-football-1','star-football-2','star-football-3',
       'star-racing-1','star-racing-2','star-racing-3',
       'star-monkey-1','star-monkey-2','star-monkey-3',
       'star-forest-1','star-forest-2','star-forest-3',
       'star-77','star-777','star-777-pro','star-rocket',
       'star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion'
     )
   )
   AND EXISTS (
     SELECT 1 FROM sharika_game_integrations i
     JOIN sharika_game_catalog c ON c.id=i.game_slug
     JOIN sharika_center_publishing p ON p.id=i.game_slug AND p.kind='game'
     WHERE i.game_slug=sharika_game_license_products.game_id
       AND i.enabled=1 AND c.enabled=1 AND p.published=1
       AND i.launch_path='/games/'||i.game_slug||'/index.html'
       AND (
         (i.multiplayer=1 AND (
           i.game_slug GLOB 'star-ludo-[1-3]'
           OR i.game_slug GLOB 'star-domino-[1-3]'
           OR i.game_slug GLOB 'star-jackaroo-[1-3]'
         ))
         OR (i.wallet_mode='sharika-coins' AND i.game_slug NOT IN ('mrmar'))
       )
   ) THEN 'Integration metadata reconciled; real device launch, identity, game loop and wallet settlement QA still required.'
   ELSE readiness_note
 END,
 updated_at=datetime('now')
WHERE EXISTS (
 SELECT 1 FROM sharika_game_integrations i
 WHERE i.game_slug=sharika_game_license_products.game_id
   AND i.launch_path='/games/'||i.game_slug||'/index.html'
);

-- Safety invariant: metadata reconciliation never activates a product or license.

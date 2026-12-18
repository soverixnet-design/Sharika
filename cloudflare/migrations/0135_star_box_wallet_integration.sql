-- Register Star Box as a Sharika Wallet game, but keep it unpublished and
-- disabled until the isolated Worker route and end-to-end staging QA pass.
-- This migration is staging-only through the dedicated staging migration workflow.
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

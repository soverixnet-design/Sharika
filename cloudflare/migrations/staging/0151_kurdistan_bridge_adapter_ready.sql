-- Kurdistan Bridge's recovered server-replay adapter is now complete.
-- This is a score-only game: no entry fee, no Sharika coin debit and no coin reward.
INSERT OR IGNORE INTO sharika_game_integrations
 (game_slug,game_name,launch_path,multiplayer,enabled,wallet_mode)
 VALUES('kurdistanbridge','Kurdistan Bridge','/games/kurdistanbridge/index.html',0,1,'sharika-coins');
UPDATE sharika_game_integrations SET
 game_name='Kurdistan Bridge',
 launch_path='/games/kurdistanbridge/index.html',
 multiplayer=0,enabled=1,wallet_mode='sharika-coins',updated_at=datetime('now')
 WHERE game_slug='kurdistanbridge';

INSERT OR IGNORE INTO sharika_game_license_products
 (game_id,provider,version,launch_path,adapter_key,wallet_mode,license_enforced,adapter_state,readiness_note)
 VALUES('kurdistanbridge','sharika','1.0.0','/games/kurdistanbridge/index.html',
 'kurdistan-bridge-server-replay-v1','none',0,'ready_for_qa',
 'Score-only runner; server replay validates input trace; entry fee and coin reward are zero.');
UPDATE sharika_game_license_products SET
 launch_path='/games/kurdistanbridge/index.html',
 adapter_key='kurdistan-bridge-server-replay-v1',
 wallet_mode='none',license_enforced=0,adapter_state='ready_for_qa',
 readiness_note='Score-only runner; server replay validates input trace; entry fee and coin reward are zero.',
 updated_at=datetime('now')
 WHERE game_id='kurdistanbridge';

UPDATE sharika_game_catalog SET enabled=1,updated_at=datetime('now')
 WHERE id='kurdistanbridge';
UPDATE sharika_center_publishing SET published=1,updated_at=datetime('now')
 WHERE id='kurdistanbridge' AND kind='game';

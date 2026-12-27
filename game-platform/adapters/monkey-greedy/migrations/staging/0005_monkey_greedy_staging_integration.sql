-- Registration only: remain disabled, unpublished and license-pending until
-- the real authenticated gateway and same-origin game assets are deployed.
INSERT INTO sharika_game_integrations
  (game_slug, game_name, launch_path, multiplayer, enabled, wallet_mode)
VALUES
  ('monkey-greedy', 'Monkey Greedy', '/games/monkey-greedy/index.html', 0, 0, 'sharika-coins')
ON CONFLICT(game_slug) DO NOTHING;

INSERT INTO sharika_game_catalog (id, enabled)
VALUES ('monkey-greedy', 0)
ON CONFLICT(id) DO NOTHING;

INSERT INTO sharika_center_publishing (id, kind, title, published)
VALUES ('monkey-greedy', 'game', 'Monkey Greedy', 0)
ON CONFLICT(id) DO NOTHING;

INSERT INTO sharika_game_license_products
  (game_id, provider, version, launch_path, adapter_key, wallet_mode,
   license_enforced, adapter_state, readiness_note)
VALUES
  ('monkey-greedy', 'Soverixnet', '1.0.0', '/games/monkey-greedy/index.html',
   NULL, 'pending', 1, 'pending_adapter',
   'Gateway dispatch and same-origin assets not yet deployed; license remains pending')
ON CONFLICT(game_id) DO NOTHING;

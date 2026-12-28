-- Register Monkey Greedy in Staging without making it launchable.
-- The gateway dispatch and private-center allowlists must be deployed first.
-- A later, separately reviewed enablement step may set enabled/published to 1.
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

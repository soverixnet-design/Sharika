-- Canonical Sharika product ID is "greedy". The recovered engine package is
-- named "monkey-greedy", but must not create a second catalogue, integration,
-- publication or license product. Existing records are retained unchanged.
-- This idempotent insert only ensures the canonical integration row exists;
-- it remains disabled if it did not already exist.
INSERT INTO sharika_game_integrations
  (game_slug, game_name, launch_path, multiplayer, enabled, wallet_mode)
VALUES
  ('greedy', 'Monkey Greedy', '/games/greedy/index.html', 0, 0, 'sharika-coins')
ON CONFLICT(game_slug) DO NOTHING;

INSERT INTO sharika_game_catalog (id, enabled)
VALUES ('greedy', 0)
ON CONFLICT(id) DO NOTHING;

INSERT INTO sharika_center_publishing (id, kind, title, published)
VALUES ('greedy', 'game', 'Monkey Greedy', 0)
ON CONFLICT(id) DO NOTHING;

-- The pre-existing imported "greedy" license product remains pending. The
-- super-admin may mark it ready_for_qa only after gateway/assets deployment.
INSERT INTO sharika_game_license_products
  (game_id, provider, version, launch_path, adapter_key, wallet_mode,
   license_enforced, adapter_state, readiness_note)
VALUES
  ('greedy', 'Soverixnet', '1.0.0', '/games/greedy/index.html',
   NULL, 'pending', 1, 'pending_adapter',
   'Canonical greedy session mapped to recovered Monkey Greedy engine; gateway and assets not yet verified')
ON CONFLICT(game_id) DO NOTHING;

-- Bind every hosted-game launch ticket to the exact table and mode.
-- Apply only after confirming the target D1 is the intended staging database.
ALTER TABLE sharika_game_launch_sessions
  ADD COLUMN table_id TEXT NOT NULL DEFAULT 'main'
  CHECK(length(table_id) BETWEEN 1 AND 40);

ALTER TABLE sharika_game_launch_sessions
  ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'room'
  CHECK(game_mode IN ('room'));

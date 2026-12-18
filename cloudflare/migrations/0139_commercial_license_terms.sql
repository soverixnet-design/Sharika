-- Commercial game licence terms.
-- Existing licences remain perpetual and limited to one app until app-binding
-- enforcement is introduced. This migration is schema-only; do not apply blindly.
ALTER TABLE sharika_commercial_game_licenses
  ADD COLUMN license_type TEXT NOT NULL DEFAULT 'perpetual'
  CHECK(license_type IN ('monthly','annual','fixed_term','perpetual'));

ALTER TABLE sharika_commercial_game_licenses
  ADD COLUMN starts_at_ms INTEGER;

ALTER TABLE sharika_commercial_game_licenses
  ADD COLUMN expires_at_ms INTEGER;

ALTER TABLE sharika_commercial_game_licenses
  ADD COLUMN app_limit INTEGER NOT NULL DEFAULT 1
  CHECK(app_limit BETWEEN 1 AND 100);

CREATE INDEX IF NOT EXISTS sharika_commercial_game_licenses_expiry
  ON sharika_commercial_game_licenses(status, expires_at_ms);

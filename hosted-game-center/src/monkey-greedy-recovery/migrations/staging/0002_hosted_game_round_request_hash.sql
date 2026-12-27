-- Add immutable request fingerprint to staged hosted rounds.
ALTER TABLE sharika_hosted_game_rounds ADD COLUMN request_hash TEXT;

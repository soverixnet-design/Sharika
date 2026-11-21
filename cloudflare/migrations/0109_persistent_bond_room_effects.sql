-- Non-expiring, consent-based relationship gifts and public room effects.
-- Additive only. Never reset account balances or replay held-coin transactions.
ALTER TABLE sharika_bond_policy ADD COLUMN persistent_invites INTEGER NOT NULL DEFAULT 1
  CHECK(persistent_invites IN (0,1));

-- Preserve existing pending proposals (and their held coin) regardless of age.
-- The far-future sentinel keeps existing CHECK/triggers and unique indexes valid.
UPDATE sharika_bond_invites SET expires_at_ms=253402300799000
  WHERE status='pending';

ALTER TABLE sharika_bond_gifts ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
ALTER TABLE sharika_bond_gifts ADD COLUMN animation_url TEXT NOT NULL DEFAULT '';
ALTER TABLE sharika_bond_gifts ADD COLUMN audio_url TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sharika_bond_room_effects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES sharika_rooms(id),
  sender_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  recipient_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  gift_id INTEGER NOT NULL REFERENCES sharika_bond_gifts(id),
  type TEXT NOT NULL CHECK(type IN ('cp','friendship')),
  invite_id INTEGER UNIQUE REFERENCES sharika_bond_invites(id),
  gift_event_id INTEGER UNIQUE REFERENCES sharika_bond_gift_events(id),
  created_at_ms INTEGER NOT NULL,
  CHECK ((invite_id IS NULL) != (gift_event_id IS NULL))
);
CREATE INDEX IF NOT EXISTS sharika_bond_room_effects_room_id
  ON sharika_bond_room_effects(room_id,id);

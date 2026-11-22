-- Soft-close Club without deleting gifts, wallet ledgers, awards or historical rankings.
-- Run this only after 0111_sharika_clubs.sql and only once per environment.
ALTER TABLE sharika_clubs ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
 CHECK(status IN ('active','dissolved'));
ALTER TABLE sharika_clubs ADD COLUMN dissolved_at TEXT;
CREATE INDEX IF NOT EXISTS idx_sharika_club_status_exp
 ON sharika_clubs(status,exp DESC,id);

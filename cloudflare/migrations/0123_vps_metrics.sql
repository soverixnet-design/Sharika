CREATE TABLE IF NOT EXISTS sharika_vps_metrics (
 id TEXT PRIMARY KEY REFERENCES sharika_admin_vps(id),
 sampled_at INTEGER NOT NULL,
 sample TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS sharika_vps_reset_metrics AFTER UPDATE OF heartbeat_hash ON sharika_admin_vps
WHEN OLD.heartbeat_hash IS NOT NEW.heartbeat_hash
BEGIN
 DELETE FROM sharika_vps_metrics WHERE id=NEW.id;
END;

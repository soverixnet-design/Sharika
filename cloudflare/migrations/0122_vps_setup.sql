CREATE TABLE IF NOT EXISTS sharika_vps_setup (
 id TEXT PRIMARY KEY REFERENCES sharika_admin_vps(id),
 stage TEXT NOT NULL CHECK(stage IN ('preparing','tested','failed'))
);
CREATE TRIGGER IF NOT EXISTS sharika_vps_reset_setup AFTER UPDATE OF heartbeat_hash ON sharika_admin_vps
WHEN OLD.heartbeat_hash IS NOT NEW.heartbeat_hash
BEGIN
 DELETE FROM sharika_vps_setup WHERE id=NEW.id;
END;

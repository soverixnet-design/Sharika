CREATE TABLE IF NOT EXISTS sharika_admin_vps (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 address TEXT NOT NULL UNIQUE COLLATE NOCASE,
 service TEXT NOT NULL,
 registered_by TEXT NOT NULL,
 registered_at INTEGER NOT NULL,
 heartbeat_hash TEXT UNIQUE,
 last_seen INTEGER
);

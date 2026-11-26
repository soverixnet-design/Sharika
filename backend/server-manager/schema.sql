CREATE TABLE IF NOT EXISTS managed_servers (
 id TEXT PRIMARY KEY,
 host TEXT NOT NULL,
 services_json TEXT NOT NULL CHECK(json_valid(services_json)),
 state TEXT NOT NULL DEFAULT 'REGISTERED' CHECK(state IN ('REGISTERED','PROVISIONING','VERIFYING','READY','ACTIVE','DRAINING','DISABLED','QUARANTINED')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
 host_key_fingerprint TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS server_manager_audit (
 id INTEGER PRIMARY KEY,
 server_id TEXT NOT NULL REFERENCES managed_servers(id),
 actor_id TEXT NOT NULL,
 action TEXT NOT NULL,
 from_state TEXT,
 to_state TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS server_manager_audit_server ON server_manager_audit(server_id,created_at);

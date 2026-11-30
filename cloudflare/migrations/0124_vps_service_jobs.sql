CREATE TABLE IF NOT EXISTS sharika_vps_jobs (
  id TEXT PRIMARY KEY, node_id TEXT NOT NULL, action TEXT NOT NULL,
  actor TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('queued','running','succeeded','failed','expired','unknown'))
);
CREATE UNIQUE INDEX IF NOT EXISTS sharika_vps_one_open_job ON sharika_vps_jobs(node_id)
WHERE state IN ('queued','running');
CREATE INDEX IF NOT EXISTS sharika_vps_job_history ON sharika_vps_jobs(node_id,created DESC);
CREATE TABLE IF NOT EXISTS sharika_vps_pending_keys (
  node_id TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL
);

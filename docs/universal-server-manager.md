# Universal Server Manager — implementation requirements

Status: specification only; not enabled. Preserve existing staging and production services and data. Verify actual Cloudflare, Supabase, Firebase and LiveKit dependencies before implementation.

## Super Admin
Require privileged MFA and audit logs. Add server by provider, IP, verified SSH host key and scoped bootstrap credential. Use an independent management runner; never store credentials in Android or logs. Support Ubuntu/Docker provisioning with signed pinned images, idempotent jobs, progress and rollback. Roles: API, voice, games, media, backup, all supported services. Show actual CPU/RAM/disk/network, health, room counts and version. No destructive provider deletion by default.

## Portability
Keep current Cloudflare active. Abstract database, object storage, authentication and API routing. Maintain encrypted off-provider backups and test restores. Implement portable API runtime and independent fallback endpoints and control plane. Maintain a single authoritative wallet writer with fencing and idempotency; never promote stale replicas automatically. Use consistent media manifests and verify checksums. No production cutover without verified data parity.

## Server lifecycle
REGISTERED -> PROVISIONING -> VERIFYING -> READY -> ACTIVE -> DRAINING -> DISABLED. Failures quarantine the node. Use authenticated health checks, capacity checks, traffic weights and rollback. Prevent removal of last healthy node for any required service. Planned switch drains existing sessions. Unexpected failures reconnect with bounded backoff. LiveKit needs valid TLS, UDP/TCP connectivity, token issuance and supported room placement; clustered nodes require appropriate shared coordination. Existing media sessions may interrupt on abrupt failure.

## Acceptance gates
Provision a fresh VPS from mobile admin; validate API/auth, voice in both directions, gifts, games and wallet transactions; add a second node; drain and remove first; simulate origin and Cloudflare outage; restore external backup; verify no duplicate ledger transactions or lost acknowledged writes; test admin access during outage. Keep feature disabled until staging gates pass. No claim of zero downtime before measured tests.

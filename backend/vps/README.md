# Independent staging recovery runtime

Node 24 runs the existing Sharika API handlers on a loopback HTTP listener using an existing SQLite database and a filesystem media directory. The VPS uses the same SQLite triggers and wallet rules as staging. The default process opens the database read-only. Some GET operations settle prior rounds or record presence and require a writer. Health checks only indicate that the database can be queried.

Prepare off-provider copies of the D1 SQL export and matching R2 studio objects while Cloudflare is reachable. Store them in an encrypted private backup destination under your control. For an isolated restore use Python 3.11+:

    python3 backend/vps/restore.py /backup/staging.sql /backup/studio /private/rehearsal

Start the read-only instance behind an independent TLS reverse proxy:

    VPS_DATABASE=/private/rehearsal/data/staging.sqlite VPS_MEDIA_DIR=/private/rehearsal/data/media PUBLIC_ORIGIN=https://api.example.org FIREBASE_PROJECT_ID=sharika-voice-chat-app node backend/vps/server.mjs

For a writable rehearsal, use a separate copy and set VPS_WRITER=enabled. Enable this on a real recovery host only after fencing all other wallet writers, verifying the backup watermark and reconciling subsequent acknowledged transactions. A snapshot has a recovery point; it cannot guarantee an up-to-date balance. This runtime does not replicate the database or elect a writer. Use one Node process per writable database. Provide this host's own Firebase/LiveKit service configuration via its secret store. The voice config selects LiveKit when the configured independent LiveKit endpoint and keys are present.

The current Android app, admin UI and private game web host have pinned Cloudflare URLs. Move them to independently resolvable hostnames, align origin allowlists, replicate the admin/game builds and replace absolute media URLs before an outage cutover. Validate two-client audio, login, gift playback and a settled authenticated game in the actual app. The basic runtime rehearsal can be repeated with `node --test backend/vps/recovery.test.mjs`.

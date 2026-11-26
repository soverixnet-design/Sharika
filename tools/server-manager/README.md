# Sharika Server Manager staging setup

Run Python 3.11+ and OpenSSH as a dedicated unprivileged service account on a management host outside Cloudflare. Put an HTTPS reverse proxy with authentication rate limits in front of loopback port 8793. Use a DNS-only hostname with independent DNS if it must resolve during a Cloudflare outage. Generate a dedicated Ed25519 SSH key pair under the service account, keep its private key mode 0600, and add its public key to the intended VPS account. The public key displayed in the dashboard is that dedicated key.

Configure the service process through a protected environment file:

| Variable | Value |
| --- | --- |
| `SHARIKA_MANAGER_ORIGIN` | The exact external HTTPS origin |
| `SHARIKA_MANAGER_PASSWORD` | A dedicated random password of at least 32 characters |
| `SHARIKA_MANAGER_IDENTITY` | Absolute path to the manager's private SSH key |
| `SHARIKA_MANAGER_DB` | Absolute path to a durable, service-owned inventory database |

Start the service with `python3 tools/server-manager/manager.py`. Sign in as `superadmin` using the dedicated password. Bookmark the independent address. To expose the shortcut in the Sharika Super Admin Operations Center, add `<meta name="sharika-server-manager" content="https://your-management-host.example">` in the deployed admin HTML head. Authentication on the independent host uses its own credential.

Obtain the VPS Ed25519 host public key through its authenticated provider console. Paste its key type and base64 value without the trailing comment. Registration pins that key and runs a read-only SSH preflight before writing the inventory. The recorded timestamp is the time of verification. The standalone SQLite database contains server inventory and does not connect to Sharika customer data.

A staging VPS, target service deployment definitions, database replication topology, backup destination, and independent traffic entrypoint are needed for installation and failover work. This revision covers the standalone dashboard, SSH registration, and on-demand Linux CPU and RAM readings.

Each registered VPS has a live check button. It samples Linux CPU and memory via the saved SSH host key and labels SSH reachability separately from service health. Re-verify entries created before host-key storage to enable monitoring.

### Prepare an Ubuntu staging VPS

Set `SHARIKA_MANAGER_ENABLE_DOCKER=1` on the staging manager to expose **Prepare Ubuntu VPS with Docker**. Register a fresh Ubuntu host using the manager key and the verified host key. Use a staging provisioning account with non-interactive authorization for the Docker package installation and daemon check. The manager runs the repository's fixed bootstrap script over SSH and reports the result in the panel. Existing Docker installations are checked in place. The job runs in the background, and a manager restart marks an incomplete job for inspection and retry.

Docker preparation is the first installation step. Deployments of Sharika workloads, shared data services, and traffic routing require their own service definitions and staging settings.

### Install the independent manager on Ubuntu

Point a public hostname at the staging VPS using DNS that remains available independently of Cloudflare. With Python 3.11+, OpenSSH, OpenSSL and systemd available, run `sudo sh tools/server-manager/deploy/install.sh manager.example.com` on the VPS. Re-running the script for the same hostname preserves the manager credential, SSH key and inventory. The service listens on port 8793 on loopback.

Set `SHARIKA_MANAGER_HOST` in the Caddy service environment and include the `deploy/Caddyfile` site block in the host's Caddy configuration. Validate that configuration before reloading Caddy. Expose HTTP and HTTPS for certificate issuance and configure authentication rate limits at the reverse proxy or network edge. The dedicated login password is in the root-owned environment file. Once the HTTPS page responds, configure the Sharika staging admin shortcut with the same origin. These files deploy the manager itself.

### Prepare a local Sharika data schema

From a checkout of Sharika, run `python3 tools/server-manager/deploy/initialize-staging-db.py ./sharika-staging.sqlite` to create a new SQLite database from the staging D1 migrations. The command validates integrity and foreign keys before publishing the file and refuses to overwrite an existing database. Use the result to exercise the schema offline.

This database starts with the data included in migrations. Synchronizing production or staging user data, adapting the Worker to a portable database binding, and validating writes during failover are separate prerequisites for running the full Sharika API on a VPS.

### Register managed hosting endpoints

Set `SHARIKA_MANAGER_MANAGED_ORIGINS` to a comma-separated list of your public HTTPS origins, such as a Cloudflare Worker and a managed API from another provider. Restart Manager after an operator updates the list. Trust only origins you control and use a public `GET /health` endpoint. The Manager connects to that path with TLS validation and rejects redirects. An approved endpoint can then be registered and checked from the mobile web form. This checks HTTPS reachability and does not create cloud resources, change routing, or deploy application code to managed hosting.

### Back up or restore a local staging database

Run `python3 tools/server-manager/deploy/backup-staging-db.py /path/to/staging.sqlite /backup-mount/sharika-2026-11-25.sqlite`. Choose a backup filesystem outside the VPS and Cloudflare that supports hard links. The command creates a consistent SQLite snapshot, including committed WAL data, checks SQLite integrity and foreign keys, and publishes a permission-0600 file without replacing an existing snapshot.

To rehearse recovery, pass the snapshot as the source and a fresh path as the destination, then use the restored file in an isolated staging environment. These are point-in-time copies of a local SQLite database. Importing managed D1 data, copying object storage, and ongoing cross-provider synchronization are separate operations.

### Single-node staging voice service

The `deploy/livekit` directory provides a Docker Compose service, a private configuration generator, and a Caddy site block for an independent voice hostname. Generate the config on the staging VPS, keep it outside Git, and set `SHARIKA_LIVEKIT_CONFIG_PATH` and `SHARIKA_LIVEKIT_IMAGE` to the absolute path and a pinned LiveKit image. Use the Caddy block with an independent DNS hostname and expose RTC TCP 7881 and UDP 7882 alongside HTTPS. Keep signaling port 7880 behind Caddy.

The API's LiveKit token issuer must use the generated key and secret through its existing `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` bindings and the new `wss://` hostname through `LIVEKIT_URL`. Verify two-client publish and subscribe on isolated staging before changing voice routing. This package installs the voice service on a single staging node. It does not move the rest of the API, replace the existing room coordinator, or configure multi-node voice.

### Stable staging API hostname

The `deploy/api-gateway/Caddyfile` site block provides a single HTTPS entrypoint. Run it on an independent staging host and set `SHARIKA_API_HOST` to the stable public hostname. For the first deployment, set `SHARIKA_API_UPSTREAM_HOST=sharika-api-staging.soverixnet.workers.dev`. Use independent DNS for the gateway hostname. Caddy forwards the original path, method, authorization and request body to the selected hostname over verified TLS. This configuration has one upstream and disables proxy retries.

Before changing the Android staging origin, verify the gateway with curl and jq using `sh tools/server-manager/deploy/api-gateway/check-staging.sh https://api-staging.example.com`, then test signed-in profile, media, invites, voice, and games with a staging app build. Some responses can contain absolute upstream asset URLs. The gateway does not rewrite them. Keep the existing origin active while testing the new hostname.

A later cutover requires a compatible, data-synchronized staging backend. Retarget the upstream only after checking that the replacement is ready and coordinating which backend can accept writes. This configuration does not enable automatic failover.

### Shared staging pool

The dedicated pool gateway reads assigned roles from Super Admin’s VPS inventory via GET /api/v1/vps/pool. Configure the same random read-only SHARIKA_POOL_READ_TOKEN (32–128 URL-safe characters) as a secret on the staging admin Worker and in the gateway service environment. Member authentication and heartbeat keys are independent. Keep existing app origins active during setup.

On the dedicated gateway create a private SHARIKA_POOL_DIR with a settings.json such as:

```json
{"listeners":{"api":"api.example.org","games":"games.example.org","voice":"voice.example.org"},
 "existing_voice_host":"rtc-primary.example.org","node_zone":"nodes.example.org","trusted_nodes":{}}
```

Point the three listener names to the gateway. For an operator-controlled node enrolled as a.nodes.example.org, provision distinct TLS service names api-a.nodes.example.org, games-a.nodes.example.org and voice-a.nodes.example.org for its assigned roles. Control DNS and TLS across the entire node zone. To enroll an IP, set trusted_nodes to a mapping from that registered IP to its operator-verified per-service TLS names. The gateway uses those names to verify upstream certificates. On a dedicated Caddy 2.11 gateway, run the absolute path to deploy/pool/reconcile.sh every minute under the gateway service account. Use the generated Caddyfile as the startup configuration. This workflow replaces the dedicated gateway's running configuration.

Serve API traffic through the current authoritative API, including all game wagers and wallet writes. Use deploy/api-gateway/Caddyfile at each API node with the existing staging Worker as its upstream. For the public game web node use the same reverse-proxy template with the public staging games Worker as its upstream. Keep the authenticated private center on its existing origin. These proxies distribute ingress; game settlement and balances still live in Cloudflare. Each node must pass its service health check. The gateway does not replay failed wallet requests.

For distributed voice, provide every LiveKit node with the same private cluster JSON containing keys and redis configuration, including the authenticated private Redis address. Use generate-config.py OUTPUT --cluster PRIVATE_CLUSTER_JSON. Use these same keys for the Sharika token issuer. Serve each node with its own voice TLS name and directly reachable RTC ports. Only include an existing voice host if it belongs to that cluster. Before switching the app endpoints, verify an authenticated game flow, one wallet debit across nodes, two-way voice for users in the same room, and removal of an unhealthy node. Verify app origin allowlists and asset headers with the specific domains.

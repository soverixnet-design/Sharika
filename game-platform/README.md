# Soverix Game Platform — Foundation

## Objective
Create one canonical, versioned game library used by Sharika and external company apps. This branch is the foundation only; it does not publish games, enable production games, move assets, or alter user balances.

## Non-negotiable model
- A game has one immutable canonical `game_id` (slug) and independently versioned releases.
- Game source/assets are stored once in the central library; deployable builds are immutable and content-hashed.
- Every company is a tenant. Sharika is tenant `sharika`, not a special code path.
- Tenant-to-game assignments, enablement, license, launch origin, and wallet adapter are separate records.
- A tenant can use only explicitly assigned, licensed, published game versions.
- Wallet requests carry a server-verified tenant + user + session + idempotency key. Never trust client coin balances or client-reported wins.
- Free games use no coin ledger. Paid games require a tenant wallet adapter and server-authoritative round settlement.
- Per-tenant data isolation is mandatory. One tenant's outage/configuration must not disable another tenant.

## Platform modules
1. **Game Registry** — canonical IDs, metadata, source repository, asset package, version, capabilities, QA state, rights/redistribution status.
2. **Game Library** — source archive and immutable build artifacts in R2; manifest and search metadata in D1.
3. **Launch Gateway** — validates tenant, license, game assignment, app/domain allowlist, version and signed short-lived launch ticket; streams the correct game build.
4. **Wallet Adapter Contract** — standard debit/reserve/settle/refund/history interface. Each tenant maps to its own wallet implementation and ledger; no cross-tenant wallet sharing.
5. **Licensing** — plans, entitlements, limits, expiry, allowed domains/app IDs, activation and revocation audit.
6. **Company Console** — add company → select games → choose license → configure app/domain → connect wallet → test → activate.
7. **Sharika Client SDK** — same public integration contract used by all tenants; game list and launch are server-driven.
8. **Operations** — health checks, per-game QA, logs, rollback, backups and version pinning.

## Standard integration flow
1. Create tenant and issue a tenant identifier.
2. Assign game IDs and a license plan.
3. Register Android package IDs / web domains.
4. Configure a wallet adapter (or mark a game free).
5. Run connection and settlement sandbox tests.
6. Activate a pinned game version. The client requests the catalog and launch ticket from the platform; it never receives private wallet credentials.

## Required records (logical model)
- games(game_id, title, category, status, rights_status, created_at)
- game_versions(game_id, version, artifact_digest, entry_path, release_state, created_at)
- game_assets(game_id, version, object_prefix, manifest_digest)
- tenants(tenant_id, name, status)
- tenant_apps(tenant_id, app_id, platform, allowed_origin, status)
- tenant_game_entitlements(tenant_id, game_id, version_policy, enabled, license_id)
- licenses(license_id, tenant_id, plan_id, starts_at, expires_at, status, limits_json)
- wallet_adapters(tenant_id, adapter_type, config_secret_ref, status)
- launch_sessions(session_id, tenant_id, game_id, game_version, user_ref, expires_at, status)
- game_transactions(tenant_id, game_id, session_id, idempotency_key, transaction_type, amount, status)
- game_qa_runs(game_id, version, test_suite, result, evidence_ref, tested_at)

## Release gates
- No game is marked ready until source/assets are inventoried and rights are checked.
- No paid game is enabled until launch, debit, settlement, refund, replay protection and history pass automated tests against a tenant sandbox wallet.
- No production migration or deployment from this foundation branch without a reviewed migration plan and backup verification.
- Never overwrite or delete legacy game assets during inventory. Import by copy, hash, and verify first.

## Current inventory status
See `catalog/game-registry.json`. The entries are stable inventory IDs, not a claim that the corresponding source packages have already been copied or are playable. Asset import and per-game verification are the next implementation stage.

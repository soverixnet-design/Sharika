# Sharika Game License Registry v1 (Staging design)

## Purpose
Provide one central registry for the existing Sharika game catalogue and future third-party tenants. A Game ID identifies a title; a License ID grants a tenant permission to use that title. These are deliberately separate concepts.

## Required invariants
- Never treat a catalogue row, published flag, asset bundle, or Game ID as a license.
- Never mark a license active merely because a game has an HTML entry point or R2 assets.
- A license is launchable only when the tenant grant is active, the game is enabled and published, the server adapter is registered and healthy, and the selected wallet mode is supported.
- Wallet settlement is server-owned. The client never supplies an authoritative balance, stake result, or payout.
- Classic Ludo, Domino, and Jackaroo remain free multiplayer games; they must not be assigned a Sharika-coin settlement adapter.
- Star Box, Mr Mar, and Kurdistan Bridge remain blocked until their missing adapters/handshakes pass their own integration tests.
- Do not expose raw license secrets to Android, web clients, logs, or analytics. Store only a one-way hash of a high-entropy secret; issue/rotate/revoke only through authenticated super-admin operations.
- All changes in this rollout are staging-only. Do not apply a migration to production, publish to Play, or modify user balances.

## Data model
The implementation should use three additive D1 entities:
1. `sharika_game_license_products`: one immutable product record per Game ID, including provider, version, launch path, adapter key, wallet mode, and readiness state.
2. `sharika_game_licenses`: one license per tenant and product, with License ID, secret hash, status (pending/active/suspended/revoked/expired), issue/expiry timestamps, and audit metadata.
3. `sharika_game_license_audit`: append-only issue, activate, rotate, suspend, revoke, and validation events. Never store the raw secret in this table.

Use unique constraints on Game ID, License ID, and (tenant_id, game_id). Use foreign keys where supported by the existing D1 migration conventions. Add indexes for tenant/status and game/status lookups. Migrations must be additive and idempotent.

## Launch authorization
Before creating a hosted launch session, the server must:
1. Resolve the authenticated tenant from server-side identity (not a client-supplied tenant ID).
2. Resolve the exact Game ID from the trusted catalogue.
3. Verify an active, unexpired tenant license using the presented license secret or a server-side grant reference.
4. Verify the game is published and enabled.
5. Verify adapter readiness and an allowlisted wallet mode.
6. Issue a short-lived, one-time launch ticket bound to user, tenant, Game ID, room/match, wallet mode, and license ID.
7. Redeem the ticket once; reject replay, cross-game, cross-tenant, expired, or mismatched tickets.

The mobile client must never receive a reusable provider license secret. The backend should resolve the tenant grant and create a scoped one-time session.

## Admin operations
Super Admin endpoints should support:
- list products and readiness evidence;
- issue a pending license for a tenant + Game ID;
- activate only after adapter, launch, identity, and wallet-mode checks pass;
- rotate a secret (invalidate the old hash immediately);
- suspend, revoke, and expire licenses;
- inspect an append-only audit history.

Each mutation requires authenticated super-admin authorization, rate limiting, strict input validation, and an audit record. Never return the raw secret except once at issuance/rotation.

## Rollout and acceptance
- Import the current catalogue as products with status `pending_adapter` or `ready_for_qa`; do not infer readiness from existing enabled/published flags.
- Preserve existing game IDs and launch paths; no duplicate game cards.
- Run schema tests, license lifecycle tests, tenant isolation tests, replay tests, and launch-gate tests.
- Run real device launch tests for every game before setting its product/license to active.
- Keep production and Play untouched until the staging matrix passes and the owner explicitly approves promotion.

## Current known readiness blockers
- Kurdistan Bridge: private assets exist, but the client bridge handshake is not integrated; keep locked.
- Mr Mar: server wallet adapter and D1 integration are incomplete; keep locked.
- Star Box: hosted wallet adapter is absent; keep locked.
- Existing Star session failures must be diagnosed independently; a license grant does not repair cookie, CORS, session redemption, or provider API failures.

This document is a design/implementation contract, not evidence that licenses have already been issued or that gameplay has passed runtime QA.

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
The implementation uses four additive D1 entities:
1. `sharika_game_license_products`: one immutable product record per Game ID, including provider, version, launch path, adapter key, wallet mode, and readiness state.
2. `sharika_game_licenses`: one license per tenant and product, with License ID, secret hash, status (pending/active/suspended/revoked/expired), issue/expiry timestamps, and audit metadata.
3. `sharika_game_license_audit`: append-only issue, activate, rotate, suspend, revoke, adapter-update, and validation events. Never store the raw secret in this table.
4. `license_enforced` is a per-product rollout switch. Existing catalogue imports start at `0` to preserve current game launches; new products default to `1`. Activating an individually QA-approved license turns enforcement on for that game. Suspend, revoke, or rotate then blocks new launches until a valid license is reactivated.

Use unique constraints on Game ID, License ID, and (tenant_id, game_id). Use foreign keys where supported by the existing D1 migration conventions. Add indexes for tenant/status and game/status lookups. Migrations must be additive and idempotent.

## Launch authorization
For a product with `license_enforced=1`, the server must:
1. Resolve the tenant from trusted server-side identity. The current Sharika app route is explicitly scoped to `sharika-primary`; partner tenant runtime identity is a separate integration gate.
2. Resolve the exact Game ID from the trusted catalogue.
3. Verify an active, unexpired license and active tenant grant.
4. Verify the game is published and enabled.
5. Verify adapter readiness and an allowlisted wallet mode.
6. Create a short-lived, one-time game launch ticket only after the license check.
7. Recheck the license at hosted ticket redemption before consuming the ticket; reject inactive, expired, revoked, or suspended grants.

Legacy imported products with `license_enforced=0` remain on their existing launch path during rollout. They are not represented as licensed/active until individually activated. New product rows default to enforcement. This is a gradual migration safety measure, not a bypass for newly registered products.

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

## Current implementation boundary

- Super-admin APIs now list grants, create tenants, issue/rotate one-time secrets, update adapter readiness, and activate/suspend/revoke licenses.
- License checks run at both hosted launch-session creation and one-time browser ticket redemption.
- The current app launch context uses `sharika-primary`; partner tenant provisioning/issuance exists, but resolving partner identity and binding partner-specific launch tickets is not yet implemented.
- Existing imported games retain their legacy behavior until each product has an approved adapter, issued secret, and active license. No game was bulk-activated by this change.

## Current known readiness blockers
- Kurdistan Bridge: private assets exist, but the client bridge handshake is not integrated; keep locked.
- Mr Mar: server wallet adapter and D1 integration are incomplete; keep locked.
- Star Box: hosted wallet adapter is absent; keep locked.
- Existing Star session failures must be diagnosed independently; a license grant does not repair cookie, CORS, session redemption, or provider API failures.

This document records the staging implementation contract. No production migration/deployment or bulk license activation has occurred; passing CI is not evidence that every game has passed real-device gameplay QA.

## Partner wallet connector registry (0152)

Migration `0152_partner_wallet_integrations.sql` adds a tenant-scoped wallet connector registry. Each partner tenant has its own adapter key, Cloudflare Worker secret-binding name, currency code, debit/credit capability flags, verification timestamp, readiness state, and append-only connector audit. The database stores only the secret binding name; the actual credential must remain in a Cloudflare Worker secret and must never be copied into D1, client code, logs, or the license record.

A partner wallet connector cannot become active until both debit and credit are enabled and a verification timestamp has been recorded. Idempotency is mandatory at the schema level. Connector state is separate per tenant; one company's wallet configuration cannot be reused as another company's configuration.

This migration is schema groundwork only. It does not create partner launch sessions, call partner wallet endpoints, or activate any partner license. The partner runtime still needs authenticated tenant/license resolution, signed debit and credit requests, stable idempotency keys, timeout/retry handling, reconciliation, and end-to-end sandbox QA before an external-wallet game can launch. The existing Sharika wallet path is unchanged.

# Tenant Game API Contract (v1)

Base URL: `https://games-api.sharika.app/v1` for the first Sharika rollout; production hostname must be provisioned only after staging validation. The hostname is configurable per environment.

## Authentication
- Android/web clients authenticate as the signed-in end user with the app's existing auth token.
- The platform resolves tenant identity from a server-side app registration (Android package + signing certificate or approved web origin). Do not trust a tenant_id supplied by the client alone.
- Company server-to-server calls use a separate scoped API credential stored as a Worker secret. Never embed this credential in an APK or browser bundle.

## Endpoints
- `GET /catalog` — return only games entitled and enabled for the resolved tenant, with stable game_id, display metadata, current pinned version, capabilities and status.
- `POST /games/{game_id}/launch` — validate entitlement, license, app identity, user session and game health; return a short-lived, one-use signed launch ticket and launch URL.
- `POST /sessions/{session_id}/wallet/debit` — reserve/debit stake with idempotency key; paid games only.
- `POST /sessions/{session_id}/wallet/settle` — server-authoritative result settlement; idempotent.
- `POST /sessions/{session_id}/wallet/refund` — compensate an eligible failed/void round; idempotent and audited.
- `GET /wallet/transactions?session_id=...` — tenant-scoped transaction history.
- `GET /health/games/{game_id}` — operational health only; no secrets or wallet data.

## Wallet adapter interface
Each tenant implements or configures the following server-side operations:
- `getBalance(userRef)`
- `reserveStake(userRef, amount, idempotencyKey, gameId, sessionId)`
- `settleRound(userRef, stakeRef, payout, idempotencyKey, resultRef)`
- `refundStake(userRef, stakeRef, idempotencyKey, reason)`
- `getTransactionHistory(userRef, cursor)`

All money-like values use integer minor units (or integer game coins), validated against a tenant-specific currency/coin policy. The platform records immutable transaction references and never stores one tenant's balance as another tenant's balance.

## Client behavior
- The Sharika Game Center requests the catalog; it does not hardcode individual game URLs or game cards.
- Selecting a game requests a launch ticket, then opens the returned version-pinned launch URL inside the app's WebView.
- The launch screen has explicit loading, ready, waiting-for-players, recoverable-error and retry states.
- A free game declares `walletMode: none`; it must not call wallet endpoints.
- A paid game cannot start a round until the server confirms the stake reservation.
- Client UI may display a balance but cannot decide debit, payout, winner or transaction status.

## Compatibility and rollout
- API responses include `apiVersion`, `gameVersion` and capability flags.
- New fields are additive; breaking changes require a new API version.
- Tenant assignments pin versions by default. Roll forward/rollback is controlled per tenant.
- Each tenant gets a sandbox wallet adapter and test user before activation.

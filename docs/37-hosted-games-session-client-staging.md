# Hosted-game Sharika session client — staging implementation

Date: 2026-12-17

## Added

- `cloudflare/hosted-games-recovered/sharika-session-client.mjs`
- `cloudflare/hosted-games-recovered/sharika-session-client.test.mjs`

The module is a server-only client for the existing Sharika private endpoints:

- `POST /internal/v1/hosted-games/redeem`
- `POST /internal/v1/hosted-games/session/validate`

It requires an HTTPS `SHARIKA_API_ORIGIN` and a 32–256 character printable `HOSTED_GAME_REDEEM_SECRET`. It uses server-to-server Authorization, short request timeouts, strict request/response validation, and rejects mismatched game slugs, malformed ticket/session tokens, invalid game mode, missing room/table binding, and invalid TTLs. It does not put credentials in URLs or return any wallet balance.

## Security boundary

This module is deliberately not wired into the deployed Worker router or any game engine yet. Its returned opaque session token must remain server-side. The current recovered Worker still uses local demo player/session/wallet assumptions in its game API handlers. Passing a Sharika session into those handlers without replacing the identity and settlement layer would be unsafe.

The next implementation must add a separate app-session store and adapt every engine family to resolve Sharika identity through this module, then route debit/payout through Sharika's authoritative wallet ledger with idempotency. App sessions must never fall back to local demo player bootstrap, VCOIN balances, or demo settlement.

## Tests authored

The accompanying Node test file covers successful slug-bound redemption, malformed ticket rejection before network access, HTTPS origin enforcement, mismatched redemption response rejection, server-side session validation, and mismatched validation slug rejection.

These tests are authored but have not been executed in this environment. No CI pass is claimed.

## Deployment state

No Worker binding, secret, D1, R2, live route, Android app, wallet, or game-enable flag was changed. The 37 game integrations remain disabled. This source is a staging-only building block, not a completed playable integration.

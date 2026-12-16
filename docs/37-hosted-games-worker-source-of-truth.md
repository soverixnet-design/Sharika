# Hosted games: Worker source-of-truth and routing decision

Status: implementation decision; staging-only. No Worker deployment or game enablement is authorized by this document.

## Verified current topology

- `sharika-api-staging` authenticates Firebase requests and routes `/api/v1/center/*` into `handlePrivateCenter` in `cloudflare/src/private-center.mjs`.
- `sharika-private-center-staging` is a separate deployed Worker with its own copy of the private-center implementation. It binds the same Sharika staging D1, but the deployed version is not guaranteed to match the API Worker source.
- `star-games-recovered-site` serves `games.sharika.app` and binds a different D1 (`sentosa-games-core-staging`) plus the recovered-assets R2 bucket.
- The API source has server-only `/internal/v1/hosted-games/redeem` and `/session/validate` handlers. These are source-only until deployed with a dedicated secret.
- The hosted-game registry currently remains disabled (37 registered, 0 enabled).

## Decision: one authority for identity, launch sessions, and coins

1. The authenticated Android app must call the canonical Sharika API Worker for game launch-session issuance. The Firebase ID token is accepted only by that Worker and must never be forwarded to the hosted-game iframe.
2. `sharika-api-staging` is the sole authority for user identity, room membership, launch tickets, session validation, and the `sharika_users.coins` / `sharika_wallet_ledger` economy.
3. `sharika-private-center-staging` must not maintain a second independent launch-ticket issuer. During migration it may serve read-only Center content, but game launch issuance must be routed to the canonical API handler. Remove or retire the duplicate issuer only after the Android client has been switched and verified.
4. `star-games-recovered-site` must not authenticate users against its local player/wallet tables for app-originated sessions. It must redeem a one-time ticket with the Sharika API using a server-only credential, then validate opaque sessions server-to-server. Its local Web Demo bootstrap and VCOIN wallet must remain inaccessible to app sessions.
5. The hosted Worker must not write Sharika coins directly. All wager reservations, debits, refunds, and payouts must be idempotent ledger operations owned by the Sharika API. The game-specific adapter must send a signed, replay-protected settlement request containing a unique round id and immutable result evidence. The API must independently validate limits, round state, and available balance before applying a ledger transaction.
6. A separate service binding or authenticated HTTPS service call must be configured from the hosted Worker to the Sharika API. The binding/credential is not considered present until verified in the deployed Worker architecture and a negative-auth test passes.

## Required migration sequence

- Confirm the Android client API base URL and update it to request launch sessions from the canonical API Worker. Preserve the existing Firebase token handling on the native side only.
- Deploy the canonical API launch/redeem/validate handlers to staging, with the new D1 migration already applied and a dedicated random service secret stored as a Worker secret (never in source, logs, URL, or client code).
- Add a narrowly scoped hosted-Worker-to-API service binding or authenticated HTTPS client. Verify deployed binding topology; do not rely on shared D1 as an authentication boundary.
- Change hosted-game bootstrap to require a redeemed Sharika session for app mode. Explicitly separate Web Demo mode; never silently fall back from invalid app sessions to Web Demo or local VCOIN.
- Implement per-engine adapters. Current source inspection identifies distinct protocol families: 18 hosted bootstrap/session games, 9 board-match games, 2 slot games, 1 crash game, and specialized Star 77 routes. They cannot be assumed to share one wager/settlement API.
- Implement idempotent debit, settlement, cancellation/refund and round reconciliation in the Sharika API ledger. A successful launch is not permission to wager.
- Add strict Android child-frame messaging for exactly `https://games.sharika.app`; expose only the minimum game-session capability, never Firebase credentials or a generic authenticated fetch bridge.
- Run device QA for login, launch, gameplay, duplicate taps, reconnect, background/foreground, weak network, room audio continuity, and all engine-specific settlement paths.

## Release gates

- Keep all 37 integrations disabled until their own engine adapter and runtime QA pass.
- Keep Star Box excluded (source unavailable).
- Do not merge/deploy to production or enable any game based only on HTTP 200, static build, or CI success.
- Any mismatch in session identity, room/table binding, round idempotency, wallet ledger balance, or payout reconciliation is a hard stop.

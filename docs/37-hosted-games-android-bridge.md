# Hosted games Android bridge implementation plan

Status: design gate only. This document does not enable games, add a native bridge, or authorize wallet mutations.

## Verified current boundary

- `SharikaGameCenterActivity` and `SharikaRoomGameDialog` expose `SharikaGameBridge` only to the private-center origin.
- Their WebMessageListener callbacks reject every non-main-frame message.
- The hosted game iframe is loaded from a different static asset origin.
- Therefore the hosted game iframe cannot currently call the authenticated Android API bridge. Do not weaken the existing main-frame listener to make it work.
- The existing `allowedGameRoute` is a legacy Sharika game API allowlist. It is not an acceptable allowlist for the recovered hosted-game engines.

## Required design

### A. Separate child-frame bridge

Add a second, separately named AndroidX WebMessageListener for the exact hosted-game origin. It must:
- Accept only `sourceOrigin == https://games.sharika.app`.
- Require `isMainFrame == false`.
- Reject every message from the private-center main frame, other origins, nested/untrusted frames, and unexpected WebView instances.
- Be installed only in the non-Play staging build while the integration is under test.
- Never expose Firebase ID tokens, service credentials, arbitrary URLs, arbitrary HTTP methods, or a generic authenticated fetch primitive to JavaScript.
- Use a new hosted-game message schema and route dispatcher; do not reuse the legacy `allowedGameRoute` function.

### B. Message schema and limits

The only permitted request envelope is:
- `id`: 1–9 decimal digits.
- `type`: one of a fixed enum such as `session.bootstrap`, `round.wager`, `round.settle`, or `round.status`.
- `payload`: bounded JSON object, maximum 4 KiB.
- Reject unknown keys, unknown message types, malformed JSON, duplicate in-flight IDs, oversized payloads, and excessive request rates.
- Responses contain only `id`, `ok`, and a minimal typed `data` or stable `error` code.
- Never accept a UID, wallet balance, room membership, game slug, stake authorization, payout, or result as trusted merely because it appears in iframe JSON.

### C. Server-owned session binding

1. The trusted Sharika page obtains a game-specific launch ticket from the authenticated Sharika API using the server-resolved game slug, room, table, and mode.
2. Android must not invent or accept those bindings from the iframe. The trusted page may request a launch, but the API validates the member, room, enabled integration, and canonical game path.
3. The hosted Worker redeems the one-use ticket server-to-server using a server-only credential. The credential is never delivered to Android or page JavaScript.
4. The hosted Worker receives an opaque, short-lived game session bound to UID, slug, room, table, and engine family.
5. The Android child-frame bridge can relay only typed game commands associated with that session. It cannot choose another user's session or change the binding.
6. Any failure in ticket redemption, service authentication, or session validation fails closed. No Web Demo identity or virtual demo wallet may be created for an app launch.

### D. Wallet boundary

- Sharika API is the only authority for `sharika_users.coins` and `sharika_wallet_ledger`.
- The iframe never calls wallet mutation routes directly.
- The native bridge is not a wallet authority; it relays typed requests to authenticated server endpoints.
- Wagers are debited only after the server validates the stored game session, round phase, stake limits, account state, and sufficient balance.
- Debit plus ledger insert must be atomic and idempotent.
- Settlement must be based on an authoritative finalized engine record, not a browser-provided winner, payout, multiplier, or cashout amount.
- Retries return the original transaction. They must not debit or credit twice.
- Interrupted rounds require an explicit server-side reconciliation/refund state machine. A timeout alone is not proof that a wager should be refunded.

## Engine adapter boundary

Do not use one generic endpoint for all 37 games. The recovered code has distinct protocols:
- H5 room-round families.
- Board-match (Domino, Jackaroo, Ludo).
- Slot 777 / Slot 777 Pro.
- Star 77.
- Star Rocket crash.

Each adapter needs its own server-side request validator, authoritative round lookup, idempotency scope, and settlement-proof test before it can be enabled.

## Required tests before implementation approval

### Android bridge tests
- Main-frame message from hosted origin is rejected.
- Child-frame message from private-center origin is rejected.
- Child-frame message from any non-exact origin is rejected.
- Correct-origin child message is accepted only for the new typed schema.
- Unknown message type, extra keys, malformed JSON, oversized body, duplicate ID, request flood, and stale session are rejected.
- No Firebase token, service secret, or arbitrary URL appears in the iframe-visible API.
- Dialog close/dismiss and Activity destruction cancel pending work and suppress late replies.

### Backend/session tests
- Expired, replayed, wrong-slug, wrong-room, wrong-table, disabled-game, inactive-user, and wrong-engine tickets are rejected.
- App-mode ticket redemption never invokes Web Demo bootstrap.
- Session credentials are hashed or otherwise stored safely, short-lived, revocable, and bound to one engine/game/room/table.
- Room membership is revalidated at the point required by the game lifecycle.

### Wallet tests
- Insufficient funds, concurrent wagers, duplicate command, duplicate settlement, wrong session, wrong round, altered payout, non-final result, suspended account, and maximum balance boundary.
- Every successful balance change has exactly one ledger row in the same atomic commit.
- Every failed request leaves balance and ledger unchanged.
- A lost response followed by retry returns the original result without a second mutation.

## Release gates

1. Reconcile source Worker and deployed Worker provenance.
2. Implement and test the server-to-server ticket redemption endpoint.
3. Implement one engine adapter at a time, starting with a low-risk staging game that has a complete authoritative round record.
4. Implement the child-frame bridge without changing the existing private-center main-frame bridge.
5. Complete wallet idempotency, settlement, and interrupted-round tests.
6. Run real Android device tests: login, launch, room audio continuity, gameplay, reconnect, weak network, app background/foreground, dialog dismissal, and duplicate taps.
7. Only then consider enabling a single staging game. Production enablement requires a separate review.

Current state remains: all 37 integrations disabled; no game wallet settlement enabled; no production deployment.

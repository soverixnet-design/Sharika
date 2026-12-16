# Hosted game ↔ Sharika wallet API contract (proposal)

This contract is for implementation and review. It is not deployed and must not be treated as a live endpoint.

## Trust boundaries

- Android authenticates the member with Firebase and calls the Sharika API.
- Sharika API validates Firebase identity and active account status.
- Android receives a short-lived launch ticket, not a Firebase token for the game page.
- Hosted game Worker redeems the ticket server-to-server using a server-only credential.
- The hosted Worker remains responsible for authoritative round state and game outcome.
- Sharika API remains the only authority for coin balance and wallet ledger.
- Browser JavaScript is untrusted. It may request an action but cannot authorize a user, choose a balance, or assert a payout.

## Proposed endpoints

All paths below are proposed names; they do not exist until implemented and tested.

### 1. POST /api/v1/center/game-launch-session

Caller: Android native bridge, authenticated with Firebase bearer token.

Request:
```json
{
  "game_slug": "star-monkey-3",
  "room_id": "server-resolved-room-id",
  "table_id": "main",
  "game_mode": "room"
}
```

Rules:
- Resolve UID only from verified Firebase token.
- Validate active account and enabled integration row.
- Validate room membership and game/table availability server-side.
- Bind ticket to UID, slug, room, table, mode, issue time, expiry and nonce.
- Store only SHA-256(ticket); single use; target lifetime <= 90 seconds.
- Return ticket and canonical game launch path.
- Never accept UID, balance or wallet mode from the request.

### 2. POST /internal/v1/game-sessions/redeem

Caller: hosted game Worker only; authenticate with a server-only secret or signed service assertion. This credential must never reach Android or page JavaScript.

Request:
```json
{
  "launch_ticket": "one-time-random-ticket",
  "game_slug": "star-monkey-3"
}
```

Rules:
- Hash and atomically consume ticket once.
- Reject expiry, replay, slug mismatch, disabled game, inactive account and invalid room/table binding.
- Create an app-mode game session bound to UID + slug + room + table.
- Return a short-lived opaque game session credential and minimal player display data.
- Never create a Sharika account from a game request.
- Never fall back to Web Demo when app-mode redemption fails.

### 3. POST /internal/v1/game-rounds/{round_id}/wagers

Caller: hosted game Worker only.

Request:
```json
{
  "game_session": "opaque-server-session",
  "command_id": "globally-unique-idempotency-key",
  "currency": "coins",
  "stake": 25,
  "game_payload": {}
}
```

Rules:
- Verify game session, game/room/table, round phase, server-side game limits and membership.
- Derive UID from the stored session, never request JSON.
- Validate integer positive stake, per-round cap and safe integer range.
- Enforce unique (game_session_id, command_id); same command returns the original outcome.
- Atomically debit `sharika_users.coins` only when sufficient and account active.
- Insert one `sharika_wallet_ledger` debit with negative delta, resulting balance, reason and stable request_id.
- If any validation or ledger insert fails, the debit must not persist.
- Return the committed balance and wager reference to the game Worker.

### 4. POST /internal/v1/game-rounds/{round_id}/settlements

Caller: hosted game Worker only, after the authoritative round result is finalized.

Request:
```json
{
  "game_session": "opaque-server-session",
  "settlement_id": "stable-game-round-settlement-id",
  "result_proof": "server-verifiable-result-reference",
  "payout": 40,
  "wager_reference": "server-issued-wager-reference"
}
```

Rules:
- Do not accept client-computed payout as authoritative.
- Verify result and payout by querying the hosted game's trusted round record or a signed, verifiable result assertion.
- Verify settlement belongs to the same UID/game/room/table and wager.
- Enforce unique settlement_id and one settlement per wager/round.
- Atomically credit `sharika_users.coins` and insert one positive `sharika_wallet_ledger` entry with reason `hosted_game_win`, stable request_id and reference.
- Losses must be recorded as a completed zero-payout settlement without credit.
- A retry returns the original settlement; it never credits twice.
- Reject a result whose round is still open, already reversed, or otherwise inconsistent.

## Required wallet invariants

1. Balance changes and ledger rows commit in the same D1 atomic batch/transaction.
2. Every debit and credit has a unique, deterministic request_id.
3. No endpoint accepts balance_after from a caller; calculate it from the database update.
4. Conditional updates enforce active account, sufficient funds and configured maximum balance.
5. The API returns the committed balance only after successful batch completion.
6. Replays return the original transaction and do not mutate the wallet.
7. App-mode game sessions never read or write the hosted Worker's demo `wallets` or `wallet_ledger` tables.
8. No wallet mutation is allowed from a browser-originated request directly to the hosted Worker.

## Failure behavior

- Invalid/expired/replayed ticket: 401 or 409; no session and no wallet mutation.
- Disabled game or inactive account: 403/404; no wallet mutation.
- Insufficient balance: 409; no ledger debit.
- Closed round or invalid wager: 409/422; no wallet debit.
- Duplicate command/settlement: return original committed response.
- Hosted game Worker unavailable: wager/settlement remains pending or fails closed; never infer a win or refund without a verified server-side state.
- Sharika API unavailable: game must not accept a wager or locally debit a demo wallet in app mode.

## Before implementation can be approved

- Inspect the full game engine settlement code for every engine family and document a trusted result-proof method.
- Confirm D1 transaction/batch semantics and schema constraints for the actual deployed database.
- Define refund/reversal handling for interrupted rounds and server failures.
- Add integration tests for race conditions, duplicate requests, simultaneous wagers and account suspension.
- Obtain security review before enabling any game.


## Repository implementation audit (2026-12-17)

The current repository source was inspected before attempting wallet code changes:

- `cloudflare/src/index.mjs` contains Firebase-authenticated API routing, `assertActive(db, uid)`, the `sharika_users.coins` balance and `sharika_wallet_ledger` journal. Existing wallet writes use D1 batches and calculate `balance_after` from the updated row.
- The current source does **not** contain `/api/v1/center/game-launch-session`, `/internal/v1/game-sessions/redeem`, or hosted-game wager/settlement routes. Those remain proposals, not callable APIs.
- `cloudflare/src/private-center.mjs` in this branch does not contain the deployed launch-session route found in the deployed Worker bundle. Repository/deployment provenance must be reconciled before a Worker deploy.
- `SharikaGameCenterActivity.java` still limits the native bridge to its explicit `allowedGameRoute(method,path)` allowlist. It does not expose a hosted-game bridge to `games.sharika.app`; no Firebase token should be passed into that page.
- Existing wallet code provides a useful local pattern, but it does not by itself prove correct hosted-game round settlement, refund, or replay handling.

## Implementation boundary and staged adapter plan

Do not implement the wallet endpoints as generic client-callable routes. The safe implementation sequence is:

1. **Ticket issuer (Sharika API):** Firebase-authenticated only; derive UID from verified token; check active user, room membership and the 37-row integration registry; create one-use hashed ticket with slug/room/table/mode and <=90-second expiry. Ticket is not a wallet credential.
2. **Ticket redemption (service-to-service):** hosted Worker authenticates with a server-only credential; redeem once; bind opaque session to UID and exact engine/slug/room/table. App-mode requests must fail closed if service auth or redemption fails.
3. **Engine adapters:** separate adapters for H5 bootstrap, board-match, slot, Star 77 and Crash. Adapter input is a normalized server-side command; engine-specific browser payloads are validated and mapped server-side. No adapter may call the hosted Worker's demo launch-code route.
4. **Wallet command processor:** derive UID from stored game session; validate active account and configured limits; apply conditional balance update and ledger insert in one D1 batch; use a unique idempotency key scoped to session + engine command; return the persisted transaction on retry.
5. **Settlement verifier:** accept only an authoritative hosted round record or a signed assertion from a trusted engine service. Verify final phase, immutable result, stake, payout, session, and wager reference. Never trust payout/result values supplied by the browser or a client-facing game page.
6. **Recovery/reversal:** add an explicit round reconciliation state machine (pending, settled, void/refunded, disputed). Refund only after authoritative proof that a wager was accepted but the round cannot settle; make reversals separately idempotent and ledgered. Never refund merely because a timeout occurred.
7. **Staging tests:** test duplicate/replayed commands, concurrent wagers against one balance, insufficient funds, disabled game, suspended user, wrong slug/room/table, expired/replayed tickets, lost response/retry, interrupted round, zero payout, partial settlement, and max-balance boundary.

## Per-engine settlement proof still required

The source audit identifies where hosted virtual-wallet mutations occur, but a production adapter must not infer the result from a browser event:
- H5 room-round games: use the persisted finalized round result plus the server-side settlement/wager rows; inspect each family's settlement transaction and jackpot behavior before adapting.
- Board-match: use the persisted match completion/result and its authoritative move/turn state; reject client-reported winner or score.
- Slot 777 / 777 Pro: use the persisted spin-round row, generated server-side result/detail and one-time stop/settled marker; map spin debit and stop credit to Sharika ledger.
- Star 77: use the persisted round result and command/wager rows, including batch-bet idempotency.
- Star Rocket: use the persisted crash round, server-controlled multiplier/phase and accepted bet/cashout rows; never accept a browser-supplied multiplier or cashout amount.

**Status:** design and source audit only. No production or staging wallet endpoint, native bridge allowlist, catalog publication, game enablement, or balance was changed by this documentation update.


## Launch-ticket issuer implementation added to PR (2026-12-17)

A first, deliberately limited implementation is now present in `cloudflare/src/private-center.mjs` on this PR branch:

- Adds Firebase-authenticated `POST /api/v1/center/game-launch-session` under the existing private-center auth boundary.
- Requires a valid slug, exact 8-character Sharika room ID, table ID, and `game_mode='room'`.
- Checks a per-user launch rate limit, requires an enabled `sharika_game_integrations` row with `wallet_mode='sharika-coins'`, verifies room membership, and validates a canonical `/games/<slug>/index.html` path.
- Generates a 256-bit random ticket, stores only its SHA-256 hash, binds it to user/game/room/table/mode, and expires it after 90 seconds.
- Returns `settlement_enabled:false`. This is intentional: it must not be interpreted as permission to wager or mutate the Sharika wallet.

The staging-only SQL is kept at `cloudflare/manual-staging-migrations/20261217_add_game_launch_binding.sql` rather than the global migrations folder. It was applied directly to the confirmed `sharika-staging` D1 database and verified with `PRAGMA table_info`; this manual-only location prevents unrelated isolated SQLite tests from trying to apply `ALTER TABLE` against fixtures that do not contain the pre-existing launch-session table.

The unit tests now cover malformed launch binding and refusal of a disabled game. The staging registry currently has 37 rows and all 37 remain disabled, so valid launch attempts are expected to fail closed until an individual game is approved.

**Not implemented:** server-to-server ticket redemption, service credentials, native Android bridge injection, authoritative round wager/settlement, refund/reconciliation, and runtime game QA. The source/deployed Worker mismatch also remains unresolved. Do not deploy this branch or enable games until those items and the migration are reviewed and tested.


## Staging schema migration status (2026-12-17)

The two launch-binding columns from `cloudflare/manual-staging-migrations/20261217_add_game_launch_binding.sql` have been applied directly to the confirmed `sharika-staging` D1 database (`sharika_game_launch_sessions`):

- `table_id TEXT NOT NULL DEFAULT 'main'`
- `game_mode TEXT NOT NULL DEFAULT 'room'`

A post-migration `PRAGMA table_info` verified both columns. This is a staging-only schema change; no launch rows, user balances, ledger rows, or game enablement flags were modified. The manual staging migration remains in the PR as the reproducible schema change; it is intentionally excluded from the automatic global migration sequence.

The CI run for the room-ID validation commit passed. A subsequent test-fixture refinement now makes the disabled-game test return an explicit `enabled=0` registry row instead of a missing integration row; its latest commit has not yet produced a workflow run, so that specific fixture refinement is not yet CI-verified.


## Server-side redemption endpoint implementation added to PR (2026-12-17)

A server-only redemption handler has now been added to the Sharika API source:

- Route: `POST /internal/v1/hosted-games/redeem`.
- It is dispatched before browser CORS and Firebase-user authentication. It does not grant CORS access.
- It requires `Authorization: Bearer <HOSTED_GAME_REDEEM_SECRET>`; the secret must be at least 32 characters and is read only from the Worker environment. No secret value is committed.
- Request keys are limited to `launch_ticket` and `game_slug`. Caller-supplied UID, room, table, balance, stake, and payout fields are rejected.
- The handler hashes the launch ticket and inserts a session only when the launch ticket is unexpired, the slug matches, the integration remains enabled with `wallet_mode='sharika-coins'`, the account remains active, and room membership still exists.
- The new `sharika_hosted_game_sessions` table stores only a hash of the opaque game-session credential. A UNIQUE constraint on `launch_session_id` makes the insert the atomic one-use/replay gate.
- The returned credential is valid for at most 30 minutes and is intended only for server-to-server use. It must never be exposed to browser JavaScript or the Android WebView.
- Invalid, expired, replayed, wrong-game, disabled-game, inactive-user, and non-member tickets all fail closed without a wallet mutation.

### Deployment prerequisites and remaining work

1. The new `sharika_hosted_game_sessions` table, its two indexes, and the consume-ticket trigger have been applied to the confirmed shared Sharika staging D1 (`b2c62252-12a5-4740-90c7-01a536d9a39a`) and verified with `PRAGMA table_info` plus `sqlite_master`. No session rows were created.
2. Configure `HOSTED_GAME_REDEEM_SECRET` as a Cloudflare Worker secret on the Sharika API Worker, and the matching secret as a protected Worker secret on the hosted-game Worker. No secret has been created or transmitted.
3. Update the hosted-game Worker to call this endpoint server-to-server and hold the returned opaque session only in server-side state. Its current Web Demo bootstrap must remain disabled for app-mode sessions.
4. Confirm both Workers reference the same intended Sharika staging D1 for launch-ticket rows, or move ticket issuance and redemption behind one authoritative API. A D1 binding mismatch must fail closed.
5. Add session-authenticated game command APIs and engine-specific wager/settlement adapters. The current redemption endpoint does not permit wagers or wallet writes.
6. Add an expiry/revocation cleanup job and real integration tests against the deployed staging Worker before enabling one game.

**Status:** source implementation and unit tests added to the PR branch; CI is pending. Not deployed. No Worker secrets were configured, no ticket was redeemed, no wallet balance or ledger was changed, and all 37 integrations remain disabled.


## Staging redemption schema applied (2026-12-17)

The new manual staging migration `cloudflare/manual-staging-migrations/20261217_create_hosted_game_sessions.sql` was applied statement-by-statement to D1 `b2c62252-12a5-4740-90c7-01a536d9a39a`, which is bound to both `sharika-api-staging` and `sharika-private-center-staging`.

Verified:
- `sharika_hosted_game_sessions` exists with all 11 expected columns.
- Both expiry indexes exist.
- `trg_hosted_game_session_consume_ticket` exists.
- Session row count is 0.
- The integration registry remains 37 rows, with 0 enabled.

This was a schema-only staging mutation. No Worker script or secret was changed, no launch ticket was redeemed, and no wallet balance or ledger row was changed.


### 3. POST /internal/v1/hosted-games/session/validate

Caller: hosted-game Worker only, using the same dedicated server-only bearer secret.

Request:
```json
{
  "game_session": "opaque-server-session"
}
```

The endpoint hashes the supplied session token and checks expiry, revocation, active account, current room membership, enabled integration and Sharika wallet mode. It returns the server-bound UID/game/room/table/mode only to the authenticated Worker. It does not return balances and does not authorize wagers or settlements. Browser CORS is not enabled.


## Session validation endpoint added to PR (2026-12-17)

The source branch now also contains `POST /internal/v1/hosted-games/session/validate`. It requires the same server-only secret and verifies the hashed opaque session on each server-side game action. It rejects expired/revoked sessions, inactive users, lost room membership, disabled integrations and non-Sharika wallet modes. It returns only the server-bound session identity/context and never returns a wallet balance.

Unit tests cover valid session context, wrong service credentials, invalid caller fields, and fail-closed session states. This endpoint is not deployed; no secret has been configured.

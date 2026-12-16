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

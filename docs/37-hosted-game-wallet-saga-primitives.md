# Hosted-game wallet saga primitives

Status: foundational code and isolated tests only. This is not a complete room-round adapter and is not connected to live game routes.

## Added

- `sharika-wallet-saga.mjs` creates a unique immutable intent before any Sharika Coins transaction.
- Intent identity is bound to game slug, Sharika UID, room, table, request ID, action, amount, round ID and canonical payload hash.
- Reusing a request ID with a changed amount, round, payload or scope is rejected.
- The executor calls the existing Sharika wallet transaction API with the exact stored request ID. A successful receipt is persisted with its exact balance-after value.
- A retry of a completed intent returns the stored receipt. A network error leaves the intent pending so a retry can recover the same Sharika idempotency receipt.
- The draft D1 schema stores no shadow coin balance and enforces unique logical requests and receipt-required completion.
- A bounded pending-intent listing is provided as a building block for a future reconciler.

## Tests added

- Intent creation and pending listing.
- Changed-payload and changed-amount request-ID collision rejection.
- Game/user/room/table scope enforcement.
- Exact wallet receipt persistence and replay.
- Network failure leaves the original intent pending.

## Important limitations

- The draft schema is not applied to any D1 database.
- No room-round, slot, Star 77, Star Rocket or jackpot endpoint calls these primitives yet.
- The pending listing is not a reconciler. There is no scheduled retry worker, dead-letter handling, or manual reconciliation UI.
- The primitive does not yet atomically bind a debit receipt to a persisted game wager or a credit receipt to a stored game result. That must be implemented by each engine adapter before enabling it.
- No worker deployment, secret configuration, migration, coin movement, or game enablement occurred.

The 37 games must remain disabled and unpublished. The next implementation step is a single non-jackpot room-round adapter using this intent layer, with persisted round result, wager rows, and retry/reconciliation tests. Star TPJP remains excluded until its shared jackpot ledger is implemented separately.

# Hosted-game refund API contract (staging-first)

Status: implementation specification; **not deployed and not proof of a working refund**.

## Scope

Hosted games must continue to use the canonical Sharika Coins wallet (`sharika_users.coins`) and append every balance movement to `sharika_wallet_ledger`. A refund is a compensating credit for a specific original hosted-game debit. It is not a generic credit endpoint and must never be accepted from browser code.

## API contract

Extend the authenticated private endpoint `/internal/v1/hosted-games/wallet/transaction` with `action: "refund"` and a mandatory `original_request_id`. Preserve the existing `game_session`, `amount`, `request_id`, and `round_id` fields. The service must derive the authenticated user, game, room, table, and session from the validated opaque game session; it must not trust caller-supplied identity fields.

Before applying the refund, in one atomic D1 transaction/batch:

1. Verify the referenced original transaction exists and is a `debit` for the same authenticated user, game, round, and valid session context.
2. Verify the refund amount is positive and does not exceed the original debit less all already committed refunds for that debit.
3. Enforce uniqueness on the refund request ID and on the original-debit/refund relationship so concurrent duplicate requests cannot over-refund.
4. Add the refund amount to `sharika_users.coins` and append one immutable `sharika_wallet_ledger` row with currency `coins`, positive delta, resulting balance, reason `game_refund`, and a stable unique request ID.
5. Persist the refund receipt and original-debit reference atomically with the balance and ledger update.

A duplicate request with the same idempotency key and identical payload must return its original receipt without another credit. Reuse of a key with a different payload must fail closed. A new key for an already fully refunded debit must fail. Partial refunds may be supported only with a database-enforced cumulative cap.

## Game-worker saga changes

Extend the server-only wallet saga/client to accept `refund` and carry `original_request_id`. Persist the intent before calling the Sharika API. Replays must use the exact same request ID, amount, original debit reference, game slug, round ID, and session context. Never manufacture a refund because a network timeout occurred: query/replay the same intent and reconcile the canonical API receipt first.

Each game must transition its own bet/spin record into a refund-pending state before execution and mark it refunded only after the canonical API receipt is confirmed. Settlement and refund must be mutually exclusive with compare-and-set state transitions; a settled winning bet cannot also be refunded. Stale ambiguous cases go to manual review, not automatic speculative credit.

## Required staging tests

- debit then full refund: balance restored and exactly one `game_refund` ledger row;
- duplicate same-key refund: same receipt, no second balance movement;
- same key with changed amount/original debit: rejected;
- partial refunds: cumulative amount cannot exceed original debit;
- unrelated user's/game's/round's debit reference: rejected;
- concurrent refund requests: no over-refund;
- timeout after canonical commit, then retry: original receipt recovered;
- settlement-vs-refund race: exactly one terminal outcome;
- insufficient funds debit and expired/revoked session: no refund path bypass;
- seven-game regression: Food, Light, Fruit, TP, TPJP, Lion, 777 Pro.

## Release gates

Keep all seven production integrations disabled. Do not apply production migrations, enable game flags, deploy production Workers, or change `games.sharika.app` routing until the private Sharika API implementation, D1 constraints/triggers, provider saga, and all staging tests pass and release approval is explicitly given.
## Repository source finding (2026-12-18)

The repository also contains `backend/sharika-api/index.ts`, a legacy Supabase Edge Function. It exposes `/games/wallet` with `debit`, `refund`, and `payout`, and delegates to `rpc/sharika_game_wallet_delta`. This is a separate Supabase-backed contract (`SUPABASE_URL`, service-role key, `sharika_users` accessed through PostgREST), not the canonical Cloudflare D1 production wallet selected for this rollout. Do not route the new hosted games to it or treat its presence as proof that the D1 refund path exists. The corresponding SQL function definition is not present in the inspected `backend/sql/migrations` directory (only the guarded/superseded migration is listed).

The D1 hosted-game wallet adapter remains the target. Its authoritative API implementation and database-side refund operation must be located in the Cloudflare API Worker source/deployment repository before implementation. Do not transplant the legacy Supabase RPC call into the D1 Worker.
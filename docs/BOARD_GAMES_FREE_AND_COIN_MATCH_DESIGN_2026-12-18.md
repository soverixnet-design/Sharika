# Coin-enabled Star Games: Sharika Wallet Integration Scope

Status: implementation scope corrected per user clarification on 2026-12-18.
Environment: staging only. No Worker deployment, D1 migration, production access, or wallet mutation is authorized by this scope update.

## Explicitly excluded — remain Free
- Star Ludo 1–3
- Star Domino 1–3
- Star Jackaroo 1–3

These games remain free-only. Do not add wallet debit, entry fees, coin prizes, platform commission, or refunds to these game flows. Their existing free-play behavior must remain unchanged.

## In-scope — coin-enabled games only
All other enabled game integrations marked `wallet_mode='sharika-coins'` in the Sharika staging registry are the wallet-integration scope. This currently includes Star Light/Lantern, Star 77, Star 777, Star 777 Pro, Star Food, Star Football 1–3, Star Forest 1–3, Star Fruit, Star Lion, Star Monkey 1–3, Star Orbit 1–3, Star Racing 1–3, Star Rocket, Star Royal 1–3, Star TP and Star TPJP.

Star Box is disabled and marked `demo-only`; it remains out of scope unless separately enabled and approved.

## Required wallet behavior
- In Sharika App Mode, every coin-enabled game must use the authenticated Sharika user and central Sharika Wallet. The client must never mutate balances.
- Debit, credit and eligible refunds must be server-side, durable, idempotent and linked to the game/round/transaction reference.
- Retries must reuse the same request identity and must not double-charge or double-credit.
- Insufficient balance must reject the wager before the game round starts.
- Win/loss and payout calculations must be enforced server-side from validated game outcomes.
- Preserve Partner/External Mode as a separate authenticated wallet adapter. Never route a partner balance through Sharika's wallet.
- Games that are already wallet-enabled must keep their current wallet behavior; this work is to complete missing game coverage, fix integration gaps, and verify settlement—not to turn Free games into coin games.

## Staging findings (read-only)
- The live `star-games-wallet-staging` Worker uses the isolated game D1 database `efab521f-9e92-457f-8e16-a51804fc63b7` and private `SHARIKA_API` binding to the Sharika staging API.
- The Sharika staging database `b2c62252-12a5-4740-90c7-01a536d9a39a` is the authoritative staging wallet ledger. The separate game DB's `wallets` and `wallet_ledger` are not the Sharika App Mode coin authority.
- The existing wallet saga persists pending intents, payload hashes, request identities and receipts. Room-round, Star 777 Pro and other specialized routes use wallet intent flows.
- Read-only intent records show completed debit/credit activity for a subset of coin games. Several in-scope coin games still need end-to-end debit, payout, retry and insufficient-balance verification.
- One Star Food debit intent for 100 coins remains `pending`; its associated round is `debit_pending`, and the reconciliation review marked it `stale_pending`. Read-only lookup found no matching entry in the Sharika staging wallet ledger or hosted-game transaction table. Do not retry, refund, clear, or settle this intent until reconciled against authoritative upstream evidence.
- The current board-match wallet work is not required: Ludo, Domino and Jackaroo are explicitly free-only and must not be modified to add wallet transactions.

## Execution sequence
1. Keep Ludo/Domino/Jackaroo paths untouched and add regression tests proving they make no wallet API calls.
2. Inventory every in-scope coin game's actual launch route, wallet handler, wager/debit request, outcome validation and payout route.
3. Reconcile the existing pending Star Food intent before any retry or state change.
4. Complete missing wallet handlers using the existing Sharika wallet saga and private API contract; do not introduce a second Sharika balance store.
5. Add tests for debit success/failure, insufficient balance, retry/idempotency, win/loss, payout exactly once, refund rules, worker restart and partner-wallet isolation.
6. Verify all in-scope games on staging using designated QA accounts and virtual coins only.
7. Review schema diffs and rollback plan before any staging migration. Do not deploy until the user separately approves deployment.

## Safety gates
- Never access or modify `sharika-production`, production wallets or real user balances.
- Do not mutate the unresolved Star Food pending intent automatically.
- Do not deploy Workers or run D1 migrations as part of this scope correction.

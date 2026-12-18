# Ludo, Domino and Jackaroo: Free + Coin Match Integration

Status: implementation preparation on `fix/sharika-all-games-wallet-integration-20261218`.
Environment: staging only. No Worker deployment, D1 migration, production access, or wallet mutation is authorized by this work item.

## Confirmed product behavior
- All three game families (Star Ludo 1–3, Star Domino 1–3, Star Jackaroo 1–3) expose two match types: Free Match and Coin Match.
- Free Match never creates a wallet debit, fee, prize, or refund.
- Coin Match must use the authenticated Sharika wallet in Sharika App Mode. No browser/client balance mutation is allowed.
- Coin Match entry fee is admin-configurable. The prize rule is fixed by the user: retain 10% of the total collected entry coins as the platform share; award the remaining 90% to the winner. Missing entry-fee configuration must fail closed; never silently fall back to a demo balance or free mode.
- Reopening a match or retrying a request must not duplicate a debit or payout.
- Match records and wallet ledger references must preserve an auditable relationship between match, entry debit, settlement, and any refund.
- The games must retain an independently usable Partner/External Mode backed by the partner's own authenticated wallet adapter; partner balances must never be routed into Sharika's wallet.

## Verified live staging architecture (read-only, 2026-12-18)
- The active `star-games-wallet-staging` Worker routes authenticated `/api/matches` requests through the dedicated lobby and gameplay handlers after validating the Sharika app-session cookie. The live route wiring dispatches `/api/matches/{id}/start` and `/commands` to the gameplay handler; the lobby adapter is responsible for create/join/list.
- The live Worker binds `DB` to the separate game database `sentosa-games-core-staging` (`efab521f-9e92-457f-8e16-a51804fc63b7`). The board tables are `sharika_board_matches`, `sharika_board_match_players`, and `sharika_board_match_commands`. They currently have no `match_type`, entry-fee, debit receipt, prize-pool, settlement, or refund fields.
- The central Sharika staging database is separate (`b2c62252-12a5-4740-90c7-01a536d9a39a`). It contains `sharika_wallet_ledger`, `sharika_hosted_game_sessions`, and `sharika_hosted_game_transactions`; this is the Sharika wallet authority. The game database's `wallets` and `wallet_ledger` tables belong to its own game/player model and must not be used as Sharika App Mode's coin balance.
- The private Sharika API already exposes server-to-server launch redemption, session validation, idempotent wallet transaction, and original-debit-linked refund endpoints. The game Worker calls these through the private `SHARIKA_API` service binding and the existing opaque game-session token. These operations are suitable building blocks, but the board-match gameplay currently does not invoke them.
- The existing game Worker wallet saga persists pending intents, payload hashes, request identities and receipts in `hosted_game_wallet_intents`; it can safely retry the same wallet request ID after a timeout. It also has a stale-pending review queue. This is not yet a complete board-match entry/settlement state machine.
- The deployed board-match gameplay handler currently implements game state, turn validation, optimistic version updates and idempotent command responses only. It does not debit entry fees or settle a prize pool.
- No board-match-specific admin entry-fee setting or verified admin control was found in the inspected board-match tables/routes. Coin Match must remain disabled until an authorized Admin Panel setting exists and is read/validated server-side.
- The current schema inspection was read-only. No table, row, wallet balance, Worker or deployment was changed.

## Required implementation design
1. Add explicit immutable `match_type` (`free` or `coin`) to match creation; do not overload Ludo difficulty `mode`.
2. Add an Admin Panel fee setting per game/match configuration, with permission checks, audit log, validation and a server-side enabled flag. Do not allow the client to supply or override the fee.
3. Snapshot the configured entry fee, currency, 10% platform share, 90% winner share, and rules version onto a Coin Match before any player joins. Admin changes must affect new matches only.
4. Require an authenticated Sharika launch session and validate the user's Sharika identity server-side.
5. Reserve/debit the entry fee exactly once per player using a stable idempotency key scoped to match and user. A failed or uncertain debit must block match start until reconciled; do not retry an ambiguous debit blindly.
6. Start only when all required seats are paid and the match passes validation. A Free Match must never call wallet APIs.
7. On completion, settle the prize pool exactly once with an atomic/ledger-backed server operation. Compute platform share as an integer 10% of the total collected entry coins and winner prize as the remaining 90%; define rounding explicitly for any fee/pool that is not divisible by ten before enabling Coin Match.
8. On cancellation or eligible failure, refund only confirmed debits, exactly once. Never refund a debit whose outcome is ambiguous until the upstream ledger is reconciled.
9. Use durable match settlement states (for example: awaiting_entries, ready, running, settling, settled, refund_pending, refunded) and recoverable reconciliation for interrupted requests.
10. Enforce unique constraints for match/user entry and match settlement idempotency. Validate payload hashes on retries.
11. Keep partner mode isolated behind a separate adapter and partner account/session scope. Do not use the Sharika app cookie or Sharika coin ledger for Partner Mode.
12. Add tests for insufficient balance, concurrent joins, duplicate retries, partial debit failure, match cancellation, win/loss/tie, worker restart during settlement, and partner-wallet isolation.

## Release gates
- Do not enable Coin Match until the Admin Panel entry fee is set, permission-protected, audit-logged, and verified by the game Worker. Missing or invalid configuration must fail closed.
- Do not deploy or run D1 migrations until the exact schema diff, rollback plan, and staging test matrix are reviewed.
- Never access or modify `sharika-production`, production wallets, or real user balances as part of this staging task.

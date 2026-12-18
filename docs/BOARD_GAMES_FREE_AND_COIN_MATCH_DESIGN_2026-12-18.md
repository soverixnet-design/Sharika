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

## Current staging findings
- The recovered `sharika-board-match.mjs` adapter creates and joins lobby records in the separate board-match D1 schema.
- The recovered `sharika-board-match-gameplay.mjs` contains Ludo, Domino, and Jackaroo game logic and uses optimistic match-version checks plus command idempotency.
- Current board-match start and command paths do not debit or settle coins. Existing match/player tables do not contain a wager or settlement reference.
- The lobby adapter currently rejects gameplay start/commands with `board_match_gameplay_adapter_not_ready`; gameplay is routed through the separate gameplay handler. Route wiring must be verified before changing either path.
- No D1 schema has been changed in this preparation step.

## Required implementation design
1. Add explicit immutable `match_type` (`free` or `coin`) to match creation; do not overload Ludo difficulty `mode`.
2. Snapshot the configured entry fee, currency, 10% platform share, 90% winner share, and rules version onto a Coin Match before any player joins. Admin changes must affect new matches only.
3. Require an authenticated Sharika launch session and validate the user's Sharika identity server-side.
4. Reserve/debit the entry fee exactly once per player using a stable idempotency key scoped to match and user. A failed or uncertain debit must block match start until reconciled; do not retry an ambiguous debit blindly.
5. Start only when all required seats are paid and the match passes validation. A Free Match must never call wallet APIs.
6. On completion, settle the prize pool exactly once with an atomic/ledger-backed server operation. On cancellation or eligible failure, refund only confirmed debits, exactly once.
7. Use durable match settlement states (for example: awaiting_entries, ready, running, settling, settled, refund_pending, refunded) and recoverable reconciliation for interrupted requests.
8. Enforce unique constraints for match/user entry and match settlement idempotency. Validate payload hashes on retries.
9. Keep partner mode isolated behind a separate adapter and partner account/session scope.
10. Add tests for insufficient balance, concurrent joins, duplicate retries, partial debit failure, match cancellation, win/loss/tie, worker restart during settlement, and partner-wallet isolation.

## Release gates
- Do not enable Coin Match until the admin-configured entry fee is set and verified. The user has confirmed the settlement split: 10% platform share, 90% winner prize.
- Do not deploy or run D1 migrations until the exact schema diff, rollback plan, and staging test matrix are reviewed.
- Never access or modify `sharika-production`, production wallets, or real user balances as part of this staging task.

# Sharika Coin Games Wallet Integration Audit
Date: 2026-12-18
Branch: `fix/sharika-all-games-wallet-integration-20261218`
Base: `build/sharika-1045-from-8779254-dec15` (commit `4d7e775d186cfb51961988d5dcb7da108a6c7f94`)

## Correct product scope

The owner clarified that Ludo, Domino and Jackaroo are Free-only. Do not add Coin Match, entry fees, wallet debit/credit/refund, prize settlement, or platform commission to these games. The earlier Coin Match proposal is superseded.

The active 37 integrations divide into:
- **28 coin-enabled games** that must use Sharika Wallet in Sharika App Mode.
- **9 Free-only board games**: Star Ludo 1–3, Star Domino 1–3, Star Jackaroo 1–3.
- Star Box is disabled and `demo-only`; it is outside the active 37.

## Verified engine families

- **25 room-round games:** Star Light (`lantern`), Star 77, Star TP, Star TPJP, Star Food, Star Fruit, Star Lion, Star Monkey 1–3, Star Football 1–3, Star Racing 1–3, Star Forest 1–3, Star Royal 1–3, Star Orbit 1–3. The deployed staging adapter validates bets, debits through the durable wallet saga, and credits persisted server-calculated payouts.
- **2 slot games:** Star 777 and Star 777 Pro. Their adapter persists spin results, debits the stake, and credits the saved win on stop; the result is not recalculated during settlement.
- **1 crash game:** Star Rocket. Its adapter persists bet positions, debits stakes, and credits cashouts through the wallet saga.
- **9 Free board games:** Ludo, Domino and Jackaroo use separate authenticated board-match lobby/gameplay handlers. Those handlers do not import or call the wallet saga.

## Wallet and ledger audit (read-only)

- The active staging registry contains 37 enabled integrations (plus the separate disabled Star Box row). Registry metadata alone is not proof of actual wallet usage.
- The deployed Worker source map confirms the three coin engine families above and the separate Free board-match path.
- Staging `sharika_hosted_game_transactions` contains completed debit/credit activity for **26 of 28** coin-enabled game slugs.
- Those recorded transactions reconcile against `sharika_wallet_ledger` using the ledger's namespaced request ID `hosted-game:{action}:{game_slug}:{request_id}`: **zero missing ledger rows and zero amount/balance mismatches** were found for the recorded transactions.
- Star 777 and Star Rocket have wallet adapter code, but no completed Sharika wallet transaction evidence yet. They still need dedicated end-to-end staging QA.
- One Star Food QA debit intent for 100 coins remains `pending`; the matching request ID has no row in Sharika's hosted-game transaction table or wallet ledger. Do not retry, refund, clear or settle it until authoritative upstream evidence is reconciled.
- The wallet saga persists pending intents, payload hashes, stable request IDs and receipts. Network retries must reuse the same request ID; no client-side balance mutation is allowed.

## Registry metadata caveat

The current `sharika_game_integrations.wallet_mode` CHECK constraint allows only `sharika-coins` and `demo-only`. The nine Free board-game rows are still labelled `sharika-coins` in metadata even though their actual board-match runtime is free-only and never calls wallet APIs. Do not write a new `free-only` value until the schema and Sharika launch-ticket issuer are updated together; otherwise board-game launch may be rejected.

## Required completion gates

1. Preserve the Free-only Ludo/Domino/Jackaroo route and prove it makes no wallet calls.
2. Run isolated staging end-to-end QA for Star 777 and Star Rocket with designated QA accounts and virtual coins only.
3. Reconcile the pending Star Food debit using authoritative transaction evidence and the original request ID; never generate a replacement request ID for the same action.
4. For all 28 coin games, verify debit, insufficient-balance rejection, win/loss, exactly-once payout, duplicate retry, network timeout/reconnect, exit/reopen balance refresh, and ledger reconciliation.
5. Keep Partner/External Mode isolated behind its own authenticated wallet adapter and partner ledger namespace. Never route partner balances through Sharika Wallet.
6. Do not enable/publish games until per-game QA evidence is complete.

## Repository work completed in this branch

- Captured the active staging Worker modules under `cloudflare/star-games-wallet/runtime-snapshot/` for review and regression testing. This is a source snapshot, not a deployment package.
- Added regression tests covering the engine family map and proving that Ludo/Domino/Jackaroo stay outside the wallet saga.
- Added `.github/workflows/sharika-coin-games-wallet-tests.yml` to run JavaScript syntax checks and the adapter regression suite. No successful workflow run is recorded yet.
- Updated the integration design document to the Free-only board-game scope and documented the 28-game coin scope.

## Safety boundary

- No production Worker, production D1, production wallet or real user balance was changed.
- No staging Worker deployment or D1 write/migration was performed during this audit.
- All Cloudflare D1 inspection described here was read-only.
- Do not use the game database's local `wallets` or `wallet_ledger` as Sharika App Mode's balance authority; the central Sharika staging wallet ledger remains authoritative.

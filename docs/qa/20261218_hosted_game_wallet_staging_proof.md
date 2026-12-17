# Hosted Game Center — Staging Wallet Transaction Proof

Date: 2026-12-18  
Environment: Cloudflare D1 `sharika-staging`  
Database ID: `b2c62252-12a5-4740-90c7-01a536d9a39a`  
Test account: synthetic only — `qa_hosted_wallet_20261218_01` / public test number `88990001`  
Initial test balance: 10,000 Coins

## Purpose

Verify that the seven hosted-game slugs use the canonical Sharika Coins balance and immutable ledger path already used by the original games: `sharika_users.coins` plus `sharika_wallet_ledger`.

The original games' source-of-truth pattern was inspected in:
- `cloudflare/migrations/0007_original_games.sql`
- Existing D1 triggers `sharika_food_deluxe_debit/pay`, `sharika_fruit_bet_debit/credit`, and `sharika_gaddy_debit/payout`.

Those legacy game-specific triggers debit or credit `sharika_users.coins` and append ledger rows in `sharika_wallet_ledger`. The hosted-game adapter keeps the same canonical wallet and ledger, using `sharika_hosted_game_transactions` plus `hosted_game_tx_validate` and `hosted_game_tx_apply_wallet` triggers. It does not create another coin balance.

## Test method and limitation

This was a synthetic, staging-only D1 transaction-trigger test. A synthetic eligible user and seven center-mode hosted sessions were inserted directly into `sharika-staging`; then the same canonical hosted transaction table used by the internal wallet API was populated with one debit and one win credit per game. D1 triggers performed the balance changes and wrote the ledger rows.

This proves the staging D1 validation, atomic wallet trigger and ledger record path for all seven slugs. It is **not** a live HTTP call through the Worker, Firebase-authenticated launch-ticket redemption, a real game UI wager, or full Android E2E. Those require a valid staging app session and the deployed Worker route. Do not describe this report as a complete client-to-Worker E2E test.

## Results

Each game was tested with:
- Bet debit: 100 Coins (`action='debit'`, ledger reason `game_bet`)
- Win credit: 175 Coins (`action='credit'`, ledger reason `game_win`)
- Expected net change per game: +75 Coins

| Game slug | Debit transaction | Credit transaction | Debit ledger ID | Credit ledger ID |
|---|---|---|---:|---:|
| `star-food` | `qa-tx-star-food-debit` | `qa-tx-star-food-credit` | 152735 | 152736 |
| `lantern` | `qa-tx-lantern-debit` | `qa-tx-lantern-credit` | 152737 | 152738 |
| `star-fruit` | `qa-tx-star-fruit-debit` | `qa-tx-star-fruit-credit` | 152739 | 152740 |
| `star-tp` | `qa-tx-star-tp-debit` | `qa-tx-star-tp-credit` | 152741 | 152742 |
| `star-tpjp` | `qa-tx-star-tpjp-debit` | `qa-tx-star-tpjp-credit` | 152743 | 152744 |
| `star-lion` | `qa-tx-star-lion-debit` | `qa-tx-star-lion-credit` | 152745 | 152746 |
| `star-777-pro` | `qa-tx-star-777-pro-debit` | `qa-tx-star-777-pro-credit` | 152747 | 152748 |

Aggregate database evidence:
- Hosted transaction rows: 14 (7 debit + 7 credit).
- Canonical wallet ledger rows: 14 (7 `game_bet` + 7 `game_win`).
- Total debit: 700 Coins.
- Total win credit: 1,225 Coins.
- Net movement: +525 Coins.
- Before balance: 10,000 Coins.
- After balance: 10,525 Coins.
- Ledger delta sum: `-700 + 1,225 = +525`, exactly matching the balance change.

## Duplicate-request check

Replayed all 14 transaction request IDs using `INSERT OR IGNORE` with new transaction IDs and deliberately different amounts. All 14 attempts reported `changes=0` and `rows_written=0`. The unique key `(auth_uid, game_slug, request_id)` prevented duplicate transaction records and therefore no additional wallet trigger or ledger movement occurred.

This verifies the D1 uniqueness/idempotency barrier. It does not by itself verify the Worker HTTP handler's replay response or conflicting-payload response.

## Canonical wallet evidence

Test user row:
- `auth_uid`: `qa_hosted_wallet_20261218_01`
- `public_no`: `88990001`
- `name`: `QA Wallet Integration Test`
- `coins`: `10525`
- `status`: `active`
- `minor`: `0`

Ledger IDs 152735–152748 are staging-only synthetic records. Their `reason`, `delta`, `balance_after`, and `request_id` values were read back from `sharika_wallet_ledger` after the test. The complete request IDs and transaction IDs are in the table above and the corresponding D1 rows.

## Source path mapping

- Original wallet behavior: `cloudflare/migrations/0007_original_games.sql` and the existing per-game debit/payout triggers.
- Hosted room-round games: `cloudflare/hosted-games-recovered/sharika-room-round.mjs` and `sharika-room-round-api.mjs`, which use the durable intent saga and Sharika session client.
- 777 Pro: `cloudflare/hosted-games-recovered/sharika-slot-api.mjs`, which uses the same durable intent saga for debit and payout.
- Shared intent executor: `cloudflare/hosted-games-recovered/sharika-wallet-saga.mjs`.
- Canonical wallet client: `cloudflare/hosted-games-recovered/sharika-session-client.mjs`.
- Canonical D1 application triggers: `hosted_game_tx_validate` and `hosted_game_tx_apply_wallet`.

The six room-round slugs are defined in `ROOM_ROUND_GAME_SLUGS`; `star-777-pro` is handled by the slot adapter. All seven use `sharika_users.coins` and `sharika_wallet_ledger` as the sole Coins authority.

## Source and unit-test result

- Canonical QA workflow run: https://github.com/soverixnet-design/Sharika/actions/runs/50175239977
- Result: success.
- JavaScript syntax checks: passed.
- Hosted-game unit tests: 65 passed, 0 failed.
- Added source tests assert the six room-round slugs are registered and Star 777 Pro is served by its authenticated slot route.
- This unit-test result is separate from the direct D1 transaction proof above; it does not turn the D1 fixture into a live Worker/client E2E test.

## Not yet proven / remaining release gates

- HTTP launch-ticket redemption through deployed staging Workers with Firebase-authenticated user.
- Actual bet request through `/api/room-round/bets` for the six room-round games and a real spin request for 777 Pro.
- Worker-to-Worker service authentication and provider intent completion using live staging secrets.
- Real result settlement/payout driven by the game engine, rather than a synthetic test credit.
- Worker replay/conflict HTTP behavior and interrupted-request recovery.
- Refund flow: distinct original-debit-linked `game_refund` operation remains unimplemented/unverified.
- Android displayed balance and online presence E2E.
- No production Worker, D1, routing, or wallet was modified.

## Release decision

**Staging D1 wallet trigger proof: PASS.**  
**Full deployed Worker/client E2E: NOT RUN.**  
**Production release: NOT APPROVED.**

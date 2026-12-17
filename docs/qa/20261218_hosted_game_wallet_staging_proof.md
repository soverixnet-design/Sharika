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


## Deployed Worker-to-wallet end-to-end proof — Star Food

Date: 2026-12-17 UTC  
Workflow: https://github.com/soverixnet-design/Sharika/actions/runs/50179624827  
Worker: `star-games-wallet-staging`  
Deployed version ID: `ddee6b7b-4fb1-48cf-b31d-799a650cd256`  
Result: **PASS** — the staging hosted-game Worker completed one full bet/debit, duplicate replay, game settlement and win-credit through the private Sharika API service binding.

This test used a newly generated synthetic QA user and a one-time synthetic launch-ticket fixture inserted in `sharika-staging`. It exercised the deployed launch-ticket redemption endpoint, HttpOnly session issuance, provider-session persistence, authenticated room-round state/bet routes, private Worker-to-Worker wallet transaction, D1 wallet triggers and game settlement. It did **not** test Firebase ID-token issuance or Android sign-in; the fixture intentionally starts after Firebase ticket issuance.

### Exact database evidence

- Synthetic QA user: `qa-hosted-e2e-20261218-ff298da88268`
- Public test number: `90242576`
- Game: `star-food`
- Round: `54471176`
- Initial balance: 10,000 Coins
- Launch redemption: HTTP 201
- Bet request: HTTP 200; debit 100 Coins; balance 9,900
- Same bet request replay: HTTP 200; `replayed=true`; no second debit
- Game result slot: 7
- Settlement: stake 100, payout 500, net +400
- Final balance: 10,400 Coins

Canonical `sharika_hosted_game_transactions` rows:
- Debit transaction `7NvNoWYOr0hxY1Y9E2-OcDpB`: 100 Coins, balance after 9,900.
- Win transaction `cRoLOqgKTknWkQFyTdGzUzKL`: 500 Coins, balance after 10,400.

Canonical `sharika_wallet_ledger` rows:
- Ledger `152749`: `game_bet`, delta -100, balance after 9,900.
- Ledger `152750`: `game_win`, delta +500, balance after 10,400.

Provider-side durable wallet intents:
- Debit intent `314d99e20ac676982b9b79440720855975005d1109942cd7ceb50f8c02b20556`: `complete`, receipt 9,900.
- Credit intent `c5db3f88371e5d7c77217e2a7d05ac8423f1e0dd8a09076111cf234f801df696`: `complete`, receipt 10,400.

The settlement row was read back from `hosted_game_round_settlements` and matched the two canonical wallet movements exactly. A second read-back directly from both D1 databases confirmed the user balance, two transaction rows, two ledger rows and two completed provider intents. The test session was revoked after verification; the synthetic user and financial records remain as staging audit evidence.

### Additional source fixes required by the live test

- Added the private `SHARIKA_API` service binding to `star-games-wallet-staging` and changed both session and wallet clients to use it instead of public workers.dev fetch.
- Fixed a lexical-shadowing bug where the bet handler's local wallet request ID named `request` shadowed the incoming HTTP Request, causing bet JSON parsing to fail.
- Fixed duplicate room-round bet replay to return the original completed debit receipt.
- Synchronized the private redeem secret between the two staging Workers.

### Updated release gates

- Deployed Worker-to-wallet E2E: **PASS for Star Food** with a synthetic launch-ticket fixture.
- Firebase ID-token issuance and real app login: **not tested**.
- Other room-round game slugs and Star 777 Pro: D1 trigger and unit/source coverage exist; per-game deployed Worker E2E still required.
- Android balance/presence E2E: not tested.
- Distinct original-debit-linked `game_refund` operation: still not implemented/verified.
- Production Worker, production D1, DNS and real user balances: untouched.


## Expanded deployed Worker-to-wallet E2E — all seven hosted games

Date: 2026-12-17 UTC  
Workflow: https://github.com/soverixnet-design/Sharika/actions/runs/50183131349  
Result: **PASS** — deploy, secret-readiness check, six room-round game transactions and Star 777 Pro slot spin/payout all passed.  
Branch commit: `386ea1b886298209dfd39595b2ce0e4e3962a112`  
Deployed Worker: `star-games-wallet-staging`  
Deployed version ID: `55cc1df9-0acb-4cbb-ba1e-ec9e2519df0c`  
Hosted-game source/session/adapter tests in the workflow: **51 passed, 0 failed**.

### Six room-round games — direct database reconciliation

Each test used a new synthetic QA user with 10,000 starting Coins, a synthetic one-time launch-ticket fixture, a 100-Coin bet placed on the server-selected winning result, and a duplicate replay of the exact bet command after the betting window closed. Each row below was read back from Sharika staging D1 and provider staging D1. For every game, the provider debit and credit intents were `complete`, canonical ledger reasons were `game_bet` and `game_win`, and the provider settlement status was `settled`.

| Game | Round | Bet | Win credit | Final Coins | Ledger rows |
|---|---:|---:|---:|---:|---|
| `star-food` | 54471214 | 100 | 1,000 | 10,900 | 152779, 152780 |
| `lantern` | 59918337 | 100 | 500 | 10,400 | 152781, 152782 |
| `star-fruit` | 40853412 | 100 | 1,000 | 10,900 | 152783, 152784 |
| `star-tp` | 59918339 | 100 | 300 | 10,200 | 152785, 152786 |
| `star-tpjp` | 59918340 | 100 | 300 | 10,200 | 152787, 152788 |
| `star-lion` | 46091032 | 100 | 500 | 10,400 | 152789, 152790 |

For each row, the debit receipt balance was 9,900. The credit receipt balance equals the final balance shown. All six game settlement rows, two canonical transaction rows, two canonical wallet ledger rows and two completed provider wallet intents per game were directly read back.

### Star 777 Pro — deployed slot spin and payout

Synthetic account: `qa-hosted-slot-e2e-52a1c21a5b3d`  
Round: `e7475cdb-ab63-4be8-9fbe-27efb14a2c14`  
Spin: 100-Coin debit; 60-Coin win credit; odds 0.6; spin status `settled`.  
Exact replay of the same Idempotency-Key returned `replayed=true` and did not debit again.

Canonical Sharika D1:
- Transaction `e20MpgBFbBQWdcITsBkPRgbw`: debit 100; balance after 9,900.
- Transaction `VM8tngaeSjhJhhsfpyi4of7J`: credit 60; balance after 9,960.
- Ledger `152791`: `game_bet`, delta -100, balance after 9,900.
- Ledger `152792`: `game_win`, delta +60, balance after 9,960.

Provider D1 contains one settled slot-spin row, one completed debit intent and one completed credit intent. Reconciliation: `10,000 - 100 + 60 = 9,960`.

### Additional fixes and verification

- Room-round command idempotency lookup now precedes the live betting-phase check, so a retry after the bet window closes returns the original debit receipt instead of `round_closed`.
- Historical room-round history rows are filled with one D1 batch rather than up to 40 sequential D1 round trips per state poll. The deployed state route showed lower latency in staging telemetry.
- The staging workflow now waits for the API Worker to accept the shared redeem secret before starting E2E. This avoids intermittent false launch-ticket failures during secret propagation.
- Slot QA read-back now orders `hosted_game_slot_spins` by `created_at,round_id`; that table has no `id` column.

### Remaining release gates

- All seven deployed Worker-to-wallet game paths: **PASS** with synthetic launch-ticket fixtures.
- Firebase ID-token issuance and real Android app sign-in: **not tested**.
- Android displayed balance and online presence E2E: **not tested**.
- Distinct original-debit-linked `game_refund` operation: still not implemented/verified.
- No production Worker, production D1, DNS/public route, or real user balance was changed by these staging tests.

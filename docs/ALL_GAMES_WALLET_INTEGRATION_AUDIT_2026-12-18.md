# Sharika All-Games Wallet Integration Audit
Date: 2026-12-18
Branch: fix/sharika-all-games-wallet-integration-20261218
Base: build/sharika-1045-from-8779254-dec15 (commit 4d7e775d186cfb51961988d5dcb7da108a6c7f94)

## Scope
Integrate every existing Sharika game and all Star game catalog entries with one secure wallet contract while retaining a separate partner-wallet mode for external companies. Staging only. No production deployment, production D1 writes, production balance changes, or user coin adjustments are authorized.

## Verified repository and staging facts
- The Android staging baseline is the Dec 15 build branch above. It is a fast-forward descendant of feature/sharika-profile-current-staging-20261122 by 82 commits.
- Staging D1 has 38 integration rows: 37 Star-prefixed entries (including disabled Star Box) plus Lantern / Star Light. Star Box is disabled and set to demo-only. Other Star entries are marked sharika-coins. These flags alone do not prove every client actually uses the wallet.
- The deployed staging Worker `star-games-wallet-staging` is active. Its read-only `/health` endpoint reports `wallet=sharika-coins`, `public_game_access=false`, `backendGameIds=38`, and `recoveredGamePages=42`. It also reports a short `supportedWalletGames` array of seven entries; that list does not match the broader source route/config coverage and should be reconciled.
- The separate staging game D1 database is `sentosa-games-core-staging` (not the main Sharika staging D1). Its `games` table contains 38 virtual-only game rows and every row currently has `status='preview'`; the admin API explicitly says publication is disabled pending engine and wallet-settlement testing.
- The Worker source has a secure Sharika launch-ticket redemption flow. It redeems through the private Sharika API, stores only a hash of the game-session token, sets an HttpOnly Secure SameSite=None cookie, and validates that session against the private Sharika API on game requests. The raw game session is not returned to browser JavaScript.
- The Worker has a server-side wallet saga: pending wallet intents are stored with a payload hash and unique request identity; debit/credit/refund operations call the private Sharika hosted-game wallet API; receipts are persisted and retried through the intent state machine. Room-round bet commands and settlements use this saga with idempotent request IDs.
- The Worker contains 25 room-round game configurations (Star 77, TP, TPJP, Lantern, Food, Fruit, Lion, Monkey 1–3, Football 1–3, Racing 1–3, Forest 1–3, Royal 1–3, Orbit 1–3). These route through the Sharika room-round handler, whose bet and payout flows create and execute wallet intents.
- Star 777 and Star 777 Pro have a separate authenticated slot handler with debit/credit wallet-intent calls.
- Star Rocket has a separate authenticated rocket handler with debit/credit wallet-intent calls. An older non-authenticated crash-engine route still contains a 501 operator-unavailable response; the authenticated app route is dispatched separately and must be tested end-to-end before being called ready.
- Star Ludo 1–3, Star Domino 1–3, and Star Jackaroo 1–3 use authenticated board-match sessions and dedicated match tables. The current implementation is a free-play match model; there is no entry stake or wager debit in the board-match gameplay path. The current UI/API uses match ID and versioned commands, not a wallet stake.
- Star Box is disabled and demo-only in staging.
- Public `games.sharika.app` currently presents the catalogue as “Demo available”. The Worker deliberately blocks unauthenticated public game access.
- Game asset recovery is split across Cloudflare R2. The `sharika-ludo-staging-assets` bucket contains the three Ludo HTML clients. The `star-monkey-2-recovery` bucket contains shared Star client modules and recovered Monkey 2 assets. This confirms some game source is in R2 rather than the Android Git tree.
- The separate GitHub repository `soverixnet-design/Game-center-soverixnet` is not the authoritative source for the Star catalogue; it is a small standalone design/demo repository.

## Remaining integration gaps / risks
1. The backend has broader route coverage than the health endpoint's seven-item `supportedWalletGames` declaration. The health metadata should be reconciled against the actual game route registry so admins and QA do not see a misleading partial list.
2. The nine board games are currently free-play. They can show authenticated Sharika account context, but no stake is charged because the current rules and API do not define a wager/entry-fee mechanic. Do not invent a stake amount or silently debit a player's wallet.
3. Star Rocket's authenticated handler must be verified independently from the legacy crash route, which still has an operator-unavailable response.
4. The current Worker is Sharika-specific: it calls private Sharika API endpoints and has no separate partner-wallet connector. External-company integration needs a separate server-side adapter contract and partner-specific credentials/ledger namespace; it must not reuse Sharika session cookies or Sharika coin balances.
5. The seven-item health list, the 25 room-round configs, slot routes, rocket route, and nine board-game routes need a single authoritative capability manifest and automated coverage matrix.

## Required target architecture
1. Sharika App Mode: Android authenticated launch ticket/session; server resolves auth_uid; game UI receives wallet state only from the server; bet debit and win credit happen server-side with atomic ledger operations and idempotency keys.
2. Partner Mode: separate partner identity/session and server-to-server signed wallet callbacks; partner secrets never reach the browser or Android client; partner balance and transaction namespace stay separate from Sharika.
3. No client-side balance mutation. Bet requests must be idempotent across retries; payout settlement must be exactly once; insufficient funds and revoked/expired sessions must fail closed.
4. Reopen/resume must re-fetch server balance and transaction history; browser/local demo balance must never be treated as Sharika coins.
5. Board games remain free-play unless the owner explicitly defines a stake/entry-fee rule. External/demo access remains isolated from Sharika App Mode.

## Staging validation matrix
For every wager game: authenticated launch, server wallet balance, accepted bet debit, insufficient funds, loss, win credit, duplicate bet retry, duplicate settlement retry, network timeout/reconnect, exit/reopen balance reconciliation, transaction history, expired/replayed launch ticket rejection.
For every board game: authenticated launch, match create/join/start, turn commands, reconnect/version conflict, match completion, exit/reopen session, no unintended wallet debit.
For all games: disabled game rejection, no public demo session accepted as Sharika App Mode, and partner-mode isolation.

## Current status
- Working branch created and advanced to the Dec 15 staging build baseline.
- Read-only staging D1 catalog inspection completed.
- The active staging wallet Worker, R2 asset locations, authenticated session bridge, 25 room-round configs, slot/rocket handlers, and board-match paths inspected.
- The audit document is committed to the feature branch. A staging game Worker health check and read-only D1 catalog/schema/intent/reconciliation checks were completed.
- No game code, D1, Worker, APK, or user wallet changes have been made. All D1 queries were read-only.
- Next implementation work: reconcile the seven-item health manifest, run isolated QA against the actual authenticated staging routes, confirm the board-game wallet display/stake policy, and implement a separate partner wallet adapter without touching Sharika production.

## Follow-up verification: board-game wallet boundary (2026-12-18)
- Read-only inspection of the deployed Worker source map confirmed that the active `/api/matches` route validates the authenticated Sharika app-session cookie, then dispatches match creation/list/join to the lobby handler and start/commands to the gameplay handler.
- The board-match D1 binding is `sentosa-games-core-staging` (`efab521f-9e92-457f-8e16-a51804fc63b7`). Its `sharika_board_matches`, `sharika_board_match_players`, and `sharika_board_match_commands` schemas have no Coin Match stake or settlement columns.
- The separate central Sharika staging D1 is `b2c62252-12a5-4740-90c7-01a536d9a39a`. Its `sharika_wallet_ledger` is the authoritative Sharika coin ledger. The game DB's `wallets` / `wallet_ledger` tables are a separate game/player wallet and must not be treated as Sharika App Mode's balance.
- The private Sharika API already provides authenticated hosted-game session validation, idempotent wallet transaction, and refund endpoints. The game Worker uses its private service binding; the board-match handler does not yet call the wallet saga.
- The existing wallet saga persists pending intents and receipts with stable request IDs and payload hashes. A separate stale-pending review queue exists. The previously observed pending Star Food debit remains a manual-reconciliation case and was not changed.
- No board-match entry-fee setting was found in the inspected board-match schema or route. Coin Match remains fail-closed until an Admin Panel setting and server-side enforcement are implemented and tested.
- This follow-up was read-only: no D1 writes, migrations, Worker changes, deployments, wallet transactions, or user-balance changes were made.

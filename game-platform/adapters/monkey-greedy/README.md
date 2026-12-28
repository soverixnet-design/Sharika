# Monkey Greedy hosted adapter package

This package imports the recovered Monkey Greedy server engine, D1 round store, session-scoped round-window logic, wallet adapter, settlement controller, route dispatcher, tests and staging-only registration migrations from `yfastvpn/Game-sharika1`.

## Security model

- The game slug and player identity come only from the already-validated hosted-game session.
- Browser clients submit bet selections and a server-issued round ID; they never submit an outcome or payout.
- Bet windows are scoped to the authenticated user and hashed game-session token.
- Wallet debit and credit use the existing internal Sharika hosted-wallet transaction API with idempotent request IDs.
- A round is durable and outcome persistence precedes payout credit, allowing retry without a second debit or duplicate credit.
- Catalogue, integration, publication and license product remain disabled/pending in the registration migration.

## Canonical product/session mapping

Sharika's existing catalogue, launch ticket and signed wallet session use the product slug `greedy`. The recovered package uses the internal engine slug `monkey-greedy`. The dispatcher maps the validated `greedy` session to the internal engine slug while keeping wallet verification bound to the original `greedy` session. The staging migration reuses the existing `greedy` product and does not create a duplicate catalogue/license ID.

## Live Staging wiring inspection (2026-12-28)

The deployed Cloudflare architecture and deployed `star-games-wallet-staging` Worker source were inspected read-only on 2026-12-28. The gateway already has the `MONKEY_GREEDY_ADAPTER` service binding, the `greedy` managed-game entry, catalogue enabled/published checks, and an authenticated dispatch for the three recovered API actions (`/api/new-games/monkey-greedy/open`, `/api/new-games/monkey-greedy/bets`, and `/api/new-games/round`). The deployed `monkey-greedy-adapter-staging` Worker is connected back to the gateway through its `STAR_WALLET` service binding and uses the Sharika staging D1 database.

The staging D1 database reports migrations `0003_0004_monkey_greedy_round_windows_and_bets` and `0005_monkey_greedy_canonical_product_registration` as applied, and the `greedy` catalogue row is enabled and published. This verifies gateway wiring and migration state; it does not prove an authenticated player round or wallet settlement works end-to-end.

The adapter Worker was successfully deployed to the isolated staging target `monkey-greedy-adapter-staging` by workflow run `52296113953`. Its dry-run and deployment both confirmed the expected bindings to `sharika-staging` D1 and `star-games-wallet-staging`; adapter unit tests passed. This is a staging adapter deployment, not proof of a player session or wallet settlement.

## Recovered client inspection

The private QA artifact `monkey-greedy-recovered-source` was successfully created by workflow run `52296745673` and downloaded for source inspection. It is retained only as a short-lived private GitHub Actions artifact; it is not a public game asset and was not uploaded to R2.

Inspection of the recovered `game.js` found a second blocker beyond the demo balance. In `newRound()`, the demo betting phase returns before the subsequent authenticated `/api/new-games/monkey-greedy/open` request. Therefore the server-session code is unreachable in the recovered client even though the adapter and gateway routes exist. The client also contains local demo debit/payout settlement and a preview fallback when the hosted session request fails. A safe conversion must remove all of those paths, make session-open failure a hard lock, and recover outstanding rounds from the authenticated server rather than trusting browser-local settlement state.

The recovered HTML still exposes the demo balance and demo-mode copy. The no-demo publication gate correctly fails, and the R2 upload step is skipped. The `games/greedy/` prefix remains unpublished. Source pin verification compares the ZIP Git blob ID (`f0b1e8ac4feae5d21906190eaa5827183c82c43a`) while retaining the immutable source commit URL (`7b426438a7aa43970042fe2e681ab7aec984a445`).

Keep the product blocked until the recovered UI is converted to the authenticated Sharika wallet/profile contract with no local demo fallback, then publish assets to the same-origin staging path and pass authenticated debit, result, payout, duplicate-request and retry tests. Do not enable or release the game on the strength of adapter deployment or static QA alone.

## Authenticated client conversion (2026-12-28)

A canonical browser client now lives in `client/game.js` and `client/index.html`. The staging asset workflow overlays these files on top of the pinned recovered artwork/audio before running publication checks. The converted client removes the demo balance, localStorage pending-round state, local random outcome, local debit/credit settlement and preview fallback. It opens an authenticated server round, persists every bet through the D1-backed bet endpoint, and submits only the server-issued round ID to settlement. If session open fails, the game remains locked; a previously locked server round is recovered through the open endpoint and retried by its server round ID.

The client uses the canonical `/games/greedy/` asset paths. The staging workflow now runs `node --check` and explicit API-path/server-only checks before the no-demo gate. These source changes are not evidence of a successful staging asset deployment or a real player wallet transaction. The workflow run, served asset path, authenticated open/bet/settlement, wallet debit/credit, duplicate retry, and Android-hosted UI still require verification. Keep the game unavailable until those checks pass. The client currently displays a Sharika session indicator; a live player profile and wallet balance are not yet wired because the adapter contract inspected here exposes round/bet/settlement endpoints, not a profile/balance read.

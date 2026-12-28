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

The recovered browser client is still not release-ready: its HTML and JavaScript contain the local demo balance and a demo-only early return. The staging R2 prefix `games/greedy/` is currently empty. The asset workflow was also using a 40-character Git blob ID as if it were a SHA-256 digest; that verification has now been corrected in the workflow. Keep release blocked until the client is converted to the real session/wallet UI, assets are published to the same-origin staging path, and authenticated debit, result, payout, duplicate-request and retry tests pass.

## Staging migrations

Apply `migrations/staging/0003_monkey_greedy_round_windows.sql`, then `0004_monkey_greedy_round_bets.sql`, then `0005_monkey_greedy_staging_integration.sql` only after reviewing the deployed gateway build plan. These are not applied by this package and must never be applied to production implicitly.

## Verification

The Node test workflow validates local engine, API and dispatch contracts. Passing unit tests do not establish that the deployed gateway is wired or that Android gameplay works. Release gates remain: authenticated launch, 20-second bet window, stake debit, payout credit, duplicate request, credit retry/recovery, profile overlay, asset/CSP loading, and Android WebView gameplay.

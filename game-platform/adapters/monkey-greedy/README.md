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

## Required live wiring (not yet done)

The deployed `star-games-wallet-staging` Worker must mount `worker/monkey-greedy-gateway-dispatch.mjs` after same-origin validation, session resolution and catalogue enabled/published checks, and before the legacy demo-ticket fallback. Its managed-game allowlist and authenticated POST action allowlist must admit the existing `greedy` product. Private Center must classify `greedy` as a hosted wallet game, and the same-origin static game asset/CSP path must serve the recovered UI at `/games/greedy/index.html`. Do not enable the catalogue or mark the license product ready until those changes and end-to-end wallet tests are complete.

## Staging migrations

Apply `migrations/staging/0003_monkey_greedy_round_windows.sql`, then `0004_monkey_greedy_round_bets.sql`, then `0005_monkey_greedy_staging_integration.sql` only after reviewing the deployed gateway build plan. These are not applied by this package and must never be applied to production implicitly.

## Verification

The Node test workflow validates local engine, API and dispatch contracts. Passing unit tests do not establish that the deployed gateway is wired or that Android gameplay works. Release gates remain: authenticated launch, 20-second bet window, stake debit, payout credit, duplicate request, credit retry/recovery, profile overlay, asset/CSP loading, and Android WebView gameplay.

# Monkey Greedy hosted adapter package

This package imports the recovered Monkey Greedy server engine, D1 round store, session-scoped round-window logic, wallet adapter, settlement controller, route dispatcher, tests and staging-only registration migrations from `yfastvpn/Game-sharika1`.

## Security model

- The game slug and player identity come only from the already-validated hosted-game session.
- Browser clients submit bet selections and a server-issued round ID; they never submit an outcome or payout.
- Bet windows are scoped to the authenticated user and hashed game-session token.
- Wallet debit and credit use the existing internal Sharika hosted-wallet transaction API with idempotent request IDs.
- A round is durable and outcome persistence precedes payout credit, allowing retry without a second debit or duplicate credit.
- Catalogue, integration, publication and license product remain disabled/pending in the registration migration.

## Required live wiring (not yet done)

The deployed `star-games-wallet-staging` Worker source is not present in this repository. Its authenticated gateway must mount `worker/monkey-greedy-gateway-dispatch.mjs` after same-origin validation, session resolution and catalogue enabled/published checks, and before the legacy demo-ticket fallback. It must add `monkey-greedy` to its managed-game allowlist and authenticated POST action allowlist. The deployed Private Center and static game Worker also require coordinated allowlist/CSP and asset-path updates. Do not enable the catalogue or license product before those changes and end-to-end wallet tests are complete.

## Staging migrations

Apply `migrations/staging/0003_monkey_greedy_round_windows.sql`, then `0004_monkey_greedy_round_bets.sql`, then `0005_monkey_greedy_staging_integration.sql` only after reviewing the deployed gateway build plan. These are not applied by this package and must never be applied to production implicitly.

## Verification

The Node test workflow validates local engine, API and dispatch contracts. Passing unit tests do not establish that the deployed gateway is wired or that Android gameplay works. Release gates remain: authenticated launch, 20-second bet window, stake debit, payout credit, duplicate request, credit retry/recovery, profile overlay, asset/CSP loading, and Android WebView gameplay.

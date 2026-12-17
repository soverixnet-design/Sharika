# Staging rollout checklist — 37 recovered games

This checklist is intentionally preparation-only. Do not execute it until the owner explicitly approves staging writes and deployment.

## Preview build configuration

- Cloudflare's PR build trigger for this branch runs from repository root directory `/cloudflare`, where `wrangler.jsonc` is located.
- `cloudflare/wrangler.jsonc` includes an empty `previews` block for the configured `npx wrangler preview` command.
- Preview builds are validation only; they do not authorize production deployment, D1 migrations, secret changes or game publication.

## Current staging resources

- Sharika API Worker: `sharika-api-staging`
- Sharika D1: `sharika-staging` (`b2c62252-12a5-4740-90c7-01a536d9a39a`)
- Recovered games Worker: `star-games-recovered-site`
- Recovered games D1: `sentosa-games-core-staging`
- Recovered games R2: `star-monkey-2-recovery`
- Game host expected by the Android bridge: `https://games.sharika.app`
- Private Center staging origin: `https://sharika-private-center-staging.soverixnet.workers.dev`

## Required secrets and bindings

Configure only after approval:

- On both Sharika API and recovered games Worker, set the same independently generated `HOSTED_GAME_REDEEM_SECRET` (32–256 printable characters).
- On recovered games Worker, set `SHARIKA_API_ORIGIN=https://sharika-api-staging.soverixnet.workers.dev`.
- Bind recovered games D1 as `DB` and the existing recovery R2 as `ASSETS`.
- Keep the raw secret out of repository files, build artifacts, browser code, URL parameters and logs.

## Migration order

1. Confirm the target is the staging Sharika D1, then apply `cloudflare/manual-staging-migrations/20261217_create_hosted_game_wallet_transactions.sql`.
2. Apply `cloudflare/manual-staging-migrations/20261217_register_37_recovered_games.sql`. This creates catalog and publication rows with `enabled=0` and `published=0`; it does not enable any game.
3. Confirm the recovered games D1 target is `sentosa-games-core-staging`, then apply `cloudflare/hosted-games-recovered/migrations/20261217_create_sharika_app_game_sessions.sql`.
4. Verify the session, transaction, catalog and publication tables and confirm zero live sessions/transactions and all 37 integrations disabled.

The earlier launch-session table and its room/table binding are already present in the inspected Sharika staging D1. Do not recreate or reset them.

## Deployment and device verification order

1. Deploy the Sharika API staging Worker source with the game-specific launch issuer, private session validation and wallet transaction endpoint.
2. Deploy the recovered games Worker source to the existing `games.sharika.app` route, retaining the original R2 asset keys and static game files.
3. Verify native ticket issue → server redemption → HttpOnly cookie storage → session validation from the Android WebView.
4. Confirm cross-site requests fail, missing sessions return 401, and the legacy VCOIN wallet cannot be reached from a Sharika game session.
5. Complete the engine-family Sharika Coins adapters and test one game at a time, including debit, payout, duplicate retry, room membership changes, expiry and revocation.
6. Only after a family's gameplay and wallet tests pass, enable and publish that family in staging with explicit approval.

## Current blockers

- The Android native handoff and game catalog are source changes only; the latest Android APK build and private-center QA are being validated.
- The wallet transaction and 37-game catalog migrations are not applied.
- The recovered Worker app-session migration is not applied.
- The two Worker secrets are not configured.
- No new Worker deployment has occurred.
- All 37 game integrations remain disabled and unpublished.
- No game-family Sharika Coins settlement adapter is complete yet; recovered game engine APIs intentionally return 503 after validating a Sharika session until the correct adapter is ready.

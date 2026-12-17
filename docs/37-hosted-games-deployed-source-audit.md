# Deployed hosted-game Worker source audit

Date: 2026-12-17

## Correction: the deployed source is recoverable

The original source repository URL is not required to continue the audit. The deployed Cloudflare Worker source for `star-games-recovered-site` was retrieved read-only from the Cloudflare Workers script-content API. The Worker is the live origin for `games.sharika.app`.

The Worker source is approximately 135 KB and includes the deployed request router, game API handlers, demo-session logic, and R2 asset-serving logic. This is the actual deployed Worker source, not the unrelated `Game-center-soverixnet` repository.

## Live configuration observed

- Worker: `star-games-recovered-site`
- Custom domain: `games.sharika.app`
- R2 binding: `ASSETS` -> `star-monkey-2-recovery`
- D1 binding: `DB` -> `sentosa-games-core-staging`
- The Worker source uses R2 keys including `recovered/site/catalog.json`, `recovered/source/demo.sentosatower.com`, and `recovered/source/www.sentosatower.com`.

## Preserved recovery snapshot

A read-only snapshot of the deployed Worker source and its catalog has now been committed to this PR branch for reproducible review:
- `cloudflare/hosted-games-recovered/worker.snapshot.js` (135,682 bytes; deployed Worker source)
- `cloudflare/hosted-games-recovered/catalog.snapshot.json` (38 catalog titles; 37 local game-page URLs, Star Box excluded)

These are audit snapshots only. They are not deployed code and do not change the live Worker.

## Catalog reconciliation

The deployed R2 catalog at `recovered/site/catalog.json` reports 38 titles. It includes Star Box, whose `demo_url` is null and whose status says the demo page was not recovered. Excluding Star Box leaves 37 recovered local demo-page entries, matching the requested 37-game scope.

The catalog also identifies the current collection as “SOVERIXNET GAME CENTER”. The Worker-generated landing page hardcodes SOVERIXNET branding in its HTML title, header, and footer. This is the branding that must be replaced with SHARIKA branding; do not replace the individual game art, game layouts, or gameplay presentation.

## Important integration boundary

The deployed Worker is not yet a Sharika-wallet integration. Its current demo/session handlers create local player sessions and use its own `players`, `wallets`, `wallet_ledger`, and VCOIN/demo settlement tables in the `sentosa-games-core-staging` D1 database. The source includes demo launch-code issuance (including a demo player/wallet bootstrap) and engine-specific API routers.

Therefore:
- Do not pass Sharika launch tickets into the existing demo launch-code/bootstrap routes.
- Do not treat the Worker’s local VCOIN wallet as a Sharika coin balance.
- Do not enable real wagers or payouts until a server-side Sharika session redemption and settlement adapter has been implemented and tested for every engine family.
- Invalid Sharika sessions must fail closed; they must never fall back to demo identity or demo VCOIN.
- Keep the live Worker and all 37 game integrations unchanged/disabled while building and testing a separate staging integration.

## Engine routing discovered in the deployed Worker

The main router dispatches:
- `/v1/*` to room-game, crash/rocket, slot, and Star 77 handlers.
- `/api/matches*` to board-game match APIs.
- Other `/api/*` paths to the common game API.
- Game page/static assets to the R2 recovery object-key candidates.

This establishes that the recovered Worker source contains several distinct backend engine families. A single generic API adapter is not sufficient; each family needs explicit session and wallet integration tests.

## Next engineering sequence

1. Preserve a read-only snapshot of the deployed Worker source and current R2 catalog for review.
2. Create a separate staging Worker with the same recovered asset layout; do not edit the live Worker.
3. Add a server-only Sharika launch-ticket redemption path that validates game slug, UID, room, table, and mode, and creates an opaque app session.
4. Adapt each backend engine family to use that app session and Sharika coin settlement; prohibit all demo wallet fallback for app sessions.
5. Replace only the collection-level SOVERIXNET branding with SHARIKA branding; preserve each game's original design and assets.
6. Test all 37 game pages, engine APIs, Android room context, weak-network reconnect, and wallet idempotency before enabling any game.

No live Worker code, D1 data, R2 assets, secrets, or game enablement were changed during this audit.

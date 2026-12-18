# Star Games Wallet Worker — staging inspection

The active Cloudflare Worker `star-games-wallet-staging` was inspected read-only on 2026-12-18. Its health endpoint, deployed source map, engine routes, wallet intents and Sharika staging ledger were examined.

A review snapshot of the active game modules is now stored under `runtime-snapshot/`. It includes the source modules and regression tests needed to inspect the coin-game adapters and preserve the Free-only Ludo/Domino/Jackaroo boundary. The snapshot is for review and testing only; it is **not** a Wrangler deployment package and is not the top-level Worker dispatcher.

## Observed staging bindings
- `DB`: D1 database `efab521f-9e92-457f-8e16-a51804fc63b7`
- `ASSETS`: R2 bucket `star-monkey-2-recovery`
- `LUDO_ASSETS`: R2 bucket `sharika-ludo-staging-assets`
- `SHARIKA_API`: service binding to `sharika-api-staging`
- `SHARIKA_API_ORIGIN`: `https://sharika-api-staging.soverixnet.workers.dev`
- `HOSTED_GAME_REDEEM_SECRET`: secret binding; value intentionally not stored
- `GAME_ORIGIN`: `https://games-private-staging.sharika.app` (dedicated authenticated app origin; it must NOT be added to the recovered engine's public-demo host list)
- `SHARIKA_ENV`: `staging`

## Game scope
- 28 active coin-enabled games use room-round, slot, or rocket wallet adapters.
- 9 board games (Ludo 1–3, Domino 1–3, Jackaroo 1–3) remain Free-only and must not call wallet APIs.
- Star Box is disabled and `demo-only`.

## Safety
Do not deploy this folder. Do not copy live secrets into Git. Keep the existing staging Worker separate from the main Sharika API Worker. Never point it at `sharika-production`, and do not test bets against real user balances.

## Authenticated app launch mode

The recovered room engine selects direct/demo mode when the current hostname is in `PUBLIC_DEMO_HOSTS`. The Sharika staging Worker must keep that list limited to the original public demo host (`demo.sentosatower.com`). Do not append `GAME_ORIGIN`: doing so makes the private app host look like a public demo and bypasses `HostRoomAccess`, leaving games on a connection/retry screen.

The live staging Worker was patched on 2026-12-18 (version 98, `898201be-dd6b-4b9a-817b-789564204cb0`) so its shared-engine response no longer injects `GAME_ORIGIN` into `PUBLIC_DEMO_HOSTS`. It now returns `X-Recovered-Host-Patch: authenticated-host-only`. The Worker keeps the staging D1, R2, service and secret bindings.

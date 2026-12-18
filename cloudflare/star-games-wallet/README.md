# Star Games Wallet Worker — staging inspection

The active Cloudflare Worker `star-games-wallet-staging` was inspected read-only on 2026-12-18. Its health endpoint and deployed source map were examined to map game routes, wallet operations, and runtime bindings.

The deployed source has **not** been copied into this repository. An initial attempt to copy source-map contents through the available tool response truncated long files, so those incomplete snapshots were removed. This folder intentionally contains only this inspection note; it is not a deployable Worker package.

## Observed staging bindings
- `DB`: D1 database `efab521f-9e92-457f-8e16-a51804fc63b7`
- `ASSETS`: R2 bucket `star-monkey-2-recovery`
- `LUDO_ASSETS`: R2 bucket `sharika-ludo-staging-assets`
- `SHARIKA_API`: service binding to `sharika-api-staging`
- `SHARIKA_API_ORIGIN`: `https://sharika-api-staging.soverixnet.workers.dev`
- `HOSTED_GAME_REDEEM_SECRET`: secret binding; value intentionally not stored
- `GAME_ORIGIN`: `https://star-games-wallet-staging.soverixnet.workers.dev`
- `SHARIKA_ENV`: `staging`

## Safety
Do not deploy this folder. Do not copy live secrets into Git. Keep the existing staging Worker separate from the main Sharika API Worker. Never point it at `sharika-production`, and do not test bets against real user balances.

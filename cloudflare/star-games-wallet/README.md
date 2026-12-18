# Star Games Wallet Worker (staging source recovery)

This folder is the source-controlled recovery of the active Cloudflare Worker `star-games-wallet-staging`, extracted from its published source map on 2026-12-18.

It is not a new implementation and has not been redeployed by this commit. The live staging Worker was inspected read-only. Secrets are not included.

## Required bindings observed on the staging Worker
- `DB`: D1 database (the Star Games staging/game-engine database)
- `ASSETS`: R2 bucket `star-monkey-2-recovery`
- `LUDO_ASSETS`: R2 bucket `sharika-ludo-staging-assets`
- `SHARIKA_API`: service binding to `sharika-api-staging`
- `SHARIKA_API_ORIGIN`: `https://sharika-api-staging.soverixnet.workers.dev`
- `HOSTED_GAME_REDEEM_SECRET`: secret binding; value intentionally not stored
- `GAME_ORIGIN`: `https://star-games-wallet-staging.soverixnet.workers.dev`
- `SHARIKA_ENV`: `staging`

## Files
The modules preserve the source map's source file names and relative imports. `worker.sharika-staging.js` is the entry point.

## Safety
Do not deploy this Worker from the Sharika app Worker configuration. Keep it as a separate staging service. Never point it at `sharika-production`, never copy live secrets into Git, and do not test bets against real user balances.

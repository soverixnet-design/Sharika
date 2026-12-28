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
- `GAME_ORIGIN`: `https://star-games-wallet-staging.soverixnet.workers.dev`
- `SHARIKA_ENV`: `staging`

## Game scope
- 28 active coin-enabled games use room-round, slot, or rocket wallet adapters.
- 9 board games (Ludo 1–3, Domino 1–3, Jackaroo 1–3) remain Free-only and must not call wallet APIs.
- Star Box is disabled and `demo-only`.

## Safety
Do not deploy this folder. Do not copy live secrets into Git. Keep the existing staging Worker separate from the main Sharika API Worker. Never point it at `sharika-production`, and do not test bets against real user balances.

## Monkey Greedy profile route — isolated staging patch (2026-12-28)

The deployed star-games-wallet-staging gateway was missing the recovered game's read-only profile endpoint from two route gates. Version 133 adds POST /api/new-games/monkey-greedy/profile to both the authenticated new-game action allowlist and the greedy dispatch list, forwarding it through the existing MONKEY_GREEDY_ADAPTER service binding.

Verified deployment:
- Worker version: 133 (adf9ee6a-c594-4ae8-b457-677c0537a53b)
- Deployment: 12902e16-e91a-4e40-b159-ca75b0655aca, 100% staging traffic
- Preserved HOSTED_GAME_REDEEM_SECRET, MONKEY_GREEDY_ADAPTER, and SHARIKA_ID_DB bindings.
- The adapter profile handler reads the authenticated Sharika user row and returns only display name, public number, and coin balance.

This is a narrow staging-only patch to the deployed gateway bundle. The complete top-level gateway source is still not tracked in this repository; the runtime snapshot remains review-only and must not be deployed as a replacement. Production was not changed. Real debit/payout QA is still required before the license product can leave pending_adapter.

# Active staging game runtime source snapshot

Captured read-only from the deployed Cloudflare Worker `star-games-wallet-staging` on 2026-12-18.

This directory is a source snapshot for review and regression testing. It is **not** a Wrangler deployment package and must not be deployed directly. The live Worker remains the runtime source of truth until an explicit, reviewed deployment replaces it.

## Product scope

The active Sharika staging registry currently has 38 enabled integrations:
- 29 coin-enabled games use the Sharika Wallet integration.
- 9 board games remain Free-only: Star Ludo 1–3, Star Domino 1–3 and Star Jackaroo 1–3.
- Star Box is enabled as a Sharika Wallet slot game; it is not a demo-only game.

## Coin-enabled engine families

- Room-round betting: 25 slugs in `sharika-room-round.mjs`, including Star Light (`lantern`), Star 77, Star TP/TPJP, Star Food/Fruit/Lion, and the Monkey, Football, Racing, Forest, Royal and Orbit variants.
- Slot spins: Star 777, Star 777 Pro and Star Box.
- Crash betting/cashout: Star Rocket.

These adapters use the server-side wallet saga and the private Sharika API. The central Sharika staging wallet/ledger remains the balance authority. Game-local D1 records are game state and durable intent/receipt records, not a second balance authority. Read-only staging evidence currently confirms matching wallet transaction + ledger records for 26 coin-game slugs. Star 777, Star 777 Pro, Star Box and Star Rocket have dedicated adapters; they still require authenticated Android end-to-end QA for launch, gameplay and wallet receipts.

## Free-only board games

The board-match lobby/gameplay modules are included only to preserve their current free-play behavior and run regression tests. They must not call wallet debit, credit, refund, or settlement APIs. No Coin Match, entry fee, winner payout, or platform commission is in scope for Ludo, Domino or Jackaroo.

## Files and validation

The `*.mjs` modules are copied from the active staging Worker source map. The `*.test.mjs` tests are the adapter regression suite and include explicit scope tests to prevent future wallet wiring into the free board games.

Run locally from the repository root:

```sh
node --test cloudflare/star-games-wallet/runtime-snapshot/*.test.mjs
for f in cloudflare/star-games-wallet/runtime-snapshot/*.mjs; do node --check "$f"; done
```

## Safety and known reconciliation item

- No production Worker, production D1, production wallet, or real user balance was changed.
- No Worker deployment or D1 migration was performed by this snapshot.
- One Star Food QA debit intent (100 coins) remains `pending`. The matching request ID has no corresponding row in the Sharika staging `sharika_hosted_game_transactions` or `sharika_wallet_ledger` tables. Do not retry, refund, clear, or settle it automatically. Reconcile only with authoritative upstream evidence and the same request ID.
- The full top-level Worker dispatcher is not included in this snapshot; route wiring was separately inspected read-only. Do not infer deployment parity from this directory alone.


The repository workflow `.github/workflows/sharika-coin-games-wallet-tests.yml` runs syntax checks and the regression suite on pushes to the integration branch and on pull requests.


## Legacy Star Lion / Star TPJP client bridge

`sharika-room-round-legacy-api.mjs` translates the recovered `/v1/games/superlion/*` and `/v1/games/teenpattijp/*` client contract into the authenticated `/api/new-games/bootstrap` and `/api/room-round/*` wallet API. The deployed `star-games-wallet-staging` dispatcher must route those two authenticated slugs through this adapter; its SSE endpoint polls room-round state and emits legacy `tick`, `phase`, `result`, `settle`, and `jackpot` events. The bridge trusts only the HttpOnly Sharika app-session and ignores client-supplied identity/launch-code data.

The board-match lobby accepts the recovered client's optional `name` field for request compatibility but continues to use `session.displayName` as the authoritative player name.

## Super Admin availability switches

The main Sharika staging D1 catalogue is authoritative for every recovered game integration. The deployed staging Worker must bind that D1 as `SHARIKA_ID_DB` (database ID `b2c62252-12a5-4740-90c7-01a536d9a39a`) and check `sharika_game_catalog.enabled` after resolving the HttpOnly app session, before dispatching any `/v1/`, `/api/room-round`, `/api/new-games`, or `/api/matches` request. A disabled game must reject new launches, reads and writes with `game_disabled`; accepted wallet intents and historical settlements remain available to the reconciler. The Admin UI's single switch also updates `sharika_center_publishing.published`, so the same switch hides/shows the title in the app.

`sharika-game-availability.mjs` contains the fail-closed guard and regression tests. The source snapshot remains review-only; do not deploy this folder as a Worker package.

## Verified staging runtime update (2026-12-19)

The staging-only `star-games-wallet-staging` Worker was updated and is serving version `9b120a14-1784-4213-b5f6-77a7a5099fa0` at 100% traffic (deployment `c9701662-7b33-44a0-9f29-75fe503f82ba`). The upload preserved the existing `HOSTED_GAME_REDEEM_SECRET` binding and added `SHARIKA_ID_DB` pointing only to the staging `sharika-staging` database. The deployed bundle now routes Star Lion and Star TPJP legacy APIs through the authenticated room-round wallet adapter, accepts the recovered Domino client display-name field, includes current-user public profile data in game responses, and enforces Admin ON/OFF flags for new launches and new wagers while leaving existing game state and settlement reads available.

This runtime upload is separate from the source-only snapshot. The corresponding source adapter, availability guard, tests, and this deployment record are kept here for review; a future rebuild of the private Worker must carry these changes forward rather than deploying this snapshot directory as-is.

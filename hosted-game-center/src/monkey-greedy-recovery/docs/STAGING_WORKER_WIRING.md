# Staging Worker wiring

`worker/four-game-api.mjs` is the authenticated route handler for the four clean-room games. It is designed to run inside the existing Staging game-session gateway after that gateway has validated the `__Host-sharika_game_session` cookie and checked that the catalogue entry is enabled and published.

Required bindings already present on `star-games-wallet-staging`:
- `SHARIKA_ID_DB`: Sharika Staging D1 (the canonical staging wallet database).
- `SHARIKA_API`: service binding to `sharika-api-staging`.
- `SHARIKA_API_ORIGIN`: Staging API origin.
- `HOSTED_GAME_REDEEM_SECRET`: secret used by the gateway to call the internal hosted-wallet API.

Route contract:
- `POST /api/new-games/round`
- Request: `{ "round_id": "round-...", "input": { ...game-specific fields... } }`
- Game slug is taken from the validated server-side session, never from the browser.
- Browser cannot submit a result or payout.
- The handler persists a request fingerprint, debits through the existing internal wallet service, stores the server result, then credits the stored payout.

The gateway must add these four slugs to its managed-game allowlist and add this route to its authenticated action allowlist. Its catalogue check must remain in place. The Private Center's launch-ticket allowlist also needs the four slugs. Do not enable or publish any catalogue row until the real game UI, launch-ticket path, and settlement recovery tests are verified.

This handler is committed but not yet mounted in the deployed Worker. No live Worker endpoint has been changed by this file.


## Deployed Staging inspection (2026-12-20)

The live Staging Worker settings and route source were inspected before any deployment:

- `star-games-wallet-staging` already has all four required bindings listed above. Its `GAME_ORIGIN` is `https://games-private-staging.sharika.app`.
- The existing `resolveSharikaAppSession()` returns exactly the session fields this handler expects: `gameSlug`, `authUid`, `gameMode`, and `gameSessionToken`. The session token is validated against the gateway's D1 session record and the private hosted-session validation endpoint.
- The deployed gateway's `managedGameIds` does not yet contain `crash`, `roulette`, `greedy-baby`, or `fruit-machine`. The authenticated new-game action allowlist does not yet include `POST /api/new-games/round`.
- The deployed Private Center `HOSTED_WALLET_GAME_IDS` also does not contain these four slugs.
- The current `newgames.sharika.app` portal is a different origin from `games-private-staging.sharika.app`. Its browser cannot be assumed to receive or send the host-only game-session cookie. A supported launch flow must serve the game UI from the configured game origin or establish a deliberate secure session bridge.
- Staging catalogue and publishing records for all four slugs remain disabled/unpublished.

Therefore the handler is compatible with the existing validated session object and required service bindings, but it is not reachable through the deployed gateway yet. The four allowlists, same-origin launch path, and frontend integration remain deployment blockers. No production wallet or catalogue state was changed.

## Verified Staging catalogue and launch metadata (2026-12-20)

The Staging D1 rows were read without changing them:

| game_slug | launch_path | integration enabled | catalogue enabled | published |
|---|---|---:|---:|---:|
| crash | `/games/crash/index.html` | 0 | 0 | 0 |
| roulette | `/games/roulette/index.html` | 0 | 0 | 0 |
| greedy-baby | `/games/greedy-baby/index.html` | 0 | 0 | 0 |
| fruit-machine | `/games/fruit-machine/index.html` | 0 | 0 | 0 |

The existing Private Center has a static `HOSTED_WALLET_GAME_IDS` set that currently excludes all four slugs. The game gateway's `managedGameIds` set also excludes them. The current launch integration rows point at `games-private-staging.sharika.app` paths, but the portal is hosted separately and those paths have not been verified to serve the intended clean-room UI.

No allowlist was widened and no catalogue or publication flag was enabled in this step. Doing so before the new API handler is mounted and the launch path is verified could expose incomplete games or route requests into a legacy fallback. The correct next deployment is a coordinated Staging Worker bundle update (Private Center allowlist + gateway allowlist + mounted handler) followed by same-origin UI deployment and end-to-end tests.


## Exact deployed route check (2026-12-20)

A second source inspection confirmed the wallet receipt shape matches the committed adapter: the Staging wallet endpoint returns `ok`, `action`, `amount`, `coins`, `game_slug`, `round_id`, and `duplicate` on success.

A more specific gateway blocker was also found: the deployed gateway currently dispatches `/api/new-games/round` to the legacy `handleSharikaRoomRound` handler. That handler explicitly allows only `bootstrap`, `session-ticket`, `demo-ticket`, and `dev-ticket` under `/api/new-games/`; it returns 404 for `/api/new-games/round`. Therefore adding only the four game slugs to the allowlist would not make the committed settlement handler reachable. The gateway needs an explicit dispatch to `handleFourGameApi` before the legacy handler, plus the four slugs in the managed-game allowlist and Private Center launch allowlist.

A GitHub Actions workflow was added at `.github/workflows/test.yml` to run the Node built-in test suites for engine and worker files on relevant pushes and pull requests. The workflow has been committed but has not yet been observed running; test success is not claimed.


## Additional provider-source check (2026-12-20)

A second source comparison was performed against the deployed `soverix-games-provider-staging` Worker and the existing `streamplay-*-ledger-test-api` Workers:

- The provider Worker contains a separate practice-demo lobby with game IDs `greedy-royale`, `sovera-gaddy`, `greedy-classic`, `night-food-wheel`, `sovera-food-wheel`, `fruit-royale`, and `fruit-jackpot`, plus original page paths such as `/original/lion_food.html`. This is not the requested Crash / Roulette / Greedy Baby / Fruit Machine source set.
- The four named `streamplay-*-ledger-test-api` Workers expose virtual-credit ledger/session endpoints; they do not supply the four browser game UIs. The crash API has a separate round lifecycle API, but it is not a substitute for the Sharika hosted-game session gateway.
- The provider demo uses its own `demo_users` / `demo_sessions` balance and its own D1 database. It is not the Sharika canonical wallet and must not be wired into Sharika Coin settlement.
- No matching private source repository or reproducible build project for `star-games-wallet-staging` or `sharika-private-center-staging` was found among the accessible repositories. Their deployed Workers still cannot be safely rebuilt from the available source tree.

This confirms that copying the provider demo pages or connecting its practice APIs would create a different game/wallet product, not recover the requested four games. Keep the four Sharika staging catalogue rows disabled and unpublished until the correct original game assets/source and the gateway build source are available.


## Clean-room browser UI scaffold (2026-12-20)

Added a first deployable browser interface under `web/`:

- `web/games/{crash,roulette,greedy-baby,fruit-machine}/index.html` provides the four Staging launch paths already recorded in the catalogue.
- `web/assets/app.js` and `web/assets/styles.css` provide shared responsive UI and navigation.
- The browser submits only stake and player choices to same-origin `POST /api/new-games/round`; it never generates a result or payout.
- The UI input names match the controller contract: `autoCashoutX`, `pocket`, `choice`, and `lineBet`.
- If the hosted session/API is unavailable, the UI reports that the round was not played and does not show a fabricated result.

This is an original interface scaffold, not an exact visual or rules reproduction of the external StreamPlay runtime. It has been committed to the repository but has not been deployed to `games-private-staging.sharika.app`. No Staging allowlists, catalogue flags, wallet balances, or production resources were changed. CI workflow runs were queried for the latest engine-test commit but no run was returned; test success is therefore not claimed.

Remaining release gates: execute the Node test suite; deploy static assets on the configured same-origin game host; mount `handleFourGameApi` in the actual gateway build; update the Private Center and gateway allowlists; then run authenticated end-to-end debit, payout, duplicate-round, and credit-retry tests before enabling any catalogue row.

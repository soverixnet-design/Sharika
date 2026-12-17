# Recovered 37-game engine routing and Sharika app gateway

Date: 2026-12-17

## Source-derived engine families

The recovered Worker snapshot contains separate backend families. This inventory is based on route handlers and SQL references in the snapshot; it is not a claim that each route has passed runtime QA.

| Family | Game slugs | Existing route family | Existing persistence/economy |
|---|---|---|---|
| Room-round | 24 games: star-royal-1..3, star-orbit-1..3, star-monkey-1..3, star-football-1..3, star-racing-1..3, star-forest-1..3, star-food, star-fruit, star-lion, lantern, star-tp, star-tpjp | `/api/room-round/*` | Local demo sessions, local wallets and room-round settlement |
| Board-match | star-domino-1..3, star-jackaroo-1..3, star-ludo-1..3 | `/api/matches*` | Local demo sessions and board match tables |
| Slot 777 | star-777 | `/v1/games/slot777/*` | Local VCOIN wallet, spin rounds, debit/payout ledger |
| Slot 777 Pro | star-777-pro | `/v1/games/slot777pro/*` | Local VCOIN wallet, spin rounds, debit/payout ledger |
| Star Rocket | star-rocket | `/v1/games/crash/*` | Local VCOIN wallet, crash positions and cashout settlement |
| Star 77 | star-77 | `/v1/games/super77/*` | Local VCOIN wallet, round bets and settlement |

The 37 requested games are distributed across these five backend families. Star 77 is counted once in the 37-game set and uses its specialized `/v1/games/super77/*` route family rather than the common room-round handler. The existing Worker is not already Sharika-wallet aware: its handlers resolve `game_sessions` to local `players` and `wallets` and make local demo debit/credit writes.

## Added fail-closed app gateway

- `sharika-app-game-gateway.mjs` maps a slug to an expected route family.
- It accepts only an opaque game session in the Authorization header.
- It validates the session against the Sharika private service before returning bound UID/room/table/game context.
- It rejects unknown slugs, unsupported paths, route-family mismatches, missing sessions and invalid sessions.
- It does not return a balance or permit a caller to supply UID, room, table or wallet values.

Tests are authored in `sharika-app-game-gateway.test.mjs`. Together with the session-client tests, they cover the server-side validation and fail-closed routing boundary. Tests have not yet been executed in CI or on a Worker runtime.

## Critical remaining work

The gateway is not wired into the recovered Worker fetch router and does not make any engine playable. Before enabling app play:

1. Add a separate `/app/*` namespace and make the Worker redeem a one-use Sharika launch ticket server-side.
2. Keep the opaque game session server-side or in a secure first-party session mechanism; never put it in a URL or expose the service secret to a browser.
3. Replace each family's local player/session lookup with the gateway's validated Sharika identity.
4. Implement per-family debit and payout against the canonical Sharika wallet ledger, with server-calculated amounts, idempotency keys, atomic balance checks and round settlement reconciliation.
5. Ensure no app request can fall back to demo bootstrap, demo VCOIN or guest identity. Keep the existing public demo paths isolated from app mode.
6. Run D1 integration tests, concurrency/idempotency tests, abuse/negative tests, and real Android room/device tests for each family.

Until all six steps pass, all 37 integrations remain disabled. No live Worker, R2, D1, secret, route or wallet was modified by this source-only change.


## Sharika Coins transaction API added

- Private API route: `POST /internal/v1/hosted-games/wallet/transaction`.
- Authenticates the calling game Worker with `HOSTED_GAME_REDEEM_SECRET`.
- Revalidates the opaque session, game integration, active user, room membership and non-minor eligibility.
- Accepts only `debit` or `credit`, a positive bounded integer amount, a bounded idempotency key and a round reference.
- The new staging migration creates `sharika_hosted_game_transactions` and D1 triggers. The triggers atomically update `sharika_users.coins` and append `sharika_wallet_ledger` entries. Repeated request IDs return the original recorded post-transaction balance; changed payloads conflict.
- Debit entries use the existing `game_bet` ledger reason; credit entries use `game_win`, preserving existing wallet announcements.

The server-only Worker helper is `transactSharikaGameCoins` in `sharika-session-client.mjs`. Its tests cover valid debit requests, unsafe input rejection and malformed API responses.

## Not yet complete

This is the Sharika-side ledger boundary, not a finished game integration. The recovered games Worker does not yet call this endpoint, and its existing demo routes still write to the separate VCOIN wallet. The game-specific handlers must be migrated one engine family at a time and must never fall back to demo wallet/session code. The new migration has not been applied to D1. CI for the new wallet workflow is pending; earlier baseline CI did not exercise this new transaction endpoint. All 37 integrations remain disabled.


## Recovered Worker HttpOnly Sharika app-session bridge (staging source only)

- Added `sharika-app-session.mjs` and wired it into the staging copy `worker.sharika-staging.js`.
- `POST /api/sharika/session/redeem` accepts only a game-bound launch ticket and slug from the exact `https://games.sharika.app` origin. The Worker calls the private Sharika redemption API server-to-server.
- The raw 43-character game-session token is not returned in JSON. It is set only as a host-only `__Host-sharika_game_session` cookie with Secure, HttpOnly, SameSite=Lax, Path=/ and bounded Max-Age.
- The recovered Worker stores only the token SHA-256 hash and the server-bound UID/room/table/game context in its own `sharika_app_game_sessions` table. It can validate status through the private Sharika API and revoke the local session cookie.
- API routes detect the app cookie, validate it, and fail closed with `sharika_game_engine_adapter_not_ready` rather than falling through to the recovered Worker’s legacy VCOIN wallet/session handlers.
- Added `sharika-app-session.test.mjs` for origin restrictions, ticket redemption, game binding, HttpOnly cookie behavior, storage failure, validation and revocation.
- Added a separate recovered-Worker D1 migration under `cloudflare/hosted-games-recovered/migrations/`. It is not applied.

## Remaining app integration blockers

- The current Android/Private Center launch flow still needs a game-specific ticket issuer that binds the ticket to slug, room, table and mode. The generic ticket flow is not sufficient.
- The Android WebView/parent page must call the same-origin redeem endpoint with the ticket, then load the game. The native origin allowlist must be reviewed before adding `games.sharika.app`.
- The staging Worker environment still needs the private `SHARIKA_API_ORIGIN` and `HOSTED_GAME_REDEEM_SECRET` secrets, but they have not been set.
- No game API handler has been switched to Sharika Coins yet. All 37 integrations remain disabled; the new cookie path deliberately returns 503 until engine-specific wallet/settlement adapters are ready.


## Android game-specific launch handoff

- The Android room dialog obtains the generic Private Center ticket natively, redeems it with a POST to `/session/redeem`, and stores the resulting `__Host_sh_center` HttpOnly cookie before loading the page. Neither the Firebase token nor the one-use ticket appears in the URL.
- The Android room dialog then loads the private center with only the validated room/table selectors.
- The private-center web app now requests `POST /api/v1/center/game-launch-session` for one of the 37 recovered game slugs, binding the ticket to the Firebase-authenticated UID, room, table and `room` mode. The issuer also checks that the integration is enabled, wallet mode is `sharika-coins`, and the catalog entry is enabled and center-published, so hidden games cannot be launched by calling the API directly.
- Private Center `/session/redeem` checks exact Origin, consumes the ticket once, and issues a host-only `__Host_sh_center` cookie. Its CSP explicitly allows the recovered `https://games.sharika.app` frame origin.
- The native Android bridge allowlists only this additional route. On a successful response it consumes the 90-second ticket server-side at `https://games.sharika.app/api/sharika/session/redeem`, strips the launch ticket from the response returned to JavaScript, and stores the returned session only as a Secure, HttpOnly, host-only cookie in the WebView cookie jar.
- Android WebView third-party cookies are enabled for the game iframe. The session cookie uses `SameSite=None; Secure` because the staging private center and `games.sharika.app` are different sites. The iframe remains sandboxed and cross-origin; its origin is checked against the exact game host. The native bridge remains main-frame-only.
- The private-center catalog now contains the 37 recovered game cards, and its publication allowlist includes their IDs. A separate manual staging migration registers them in `sharika_game_catalog` and `sharika_center_publishing` with `enabled=0` and `published=0`.
- Read-only staging D1 inspection confirmed exactly 37 integration rows, all `enabled=0` and `wallet_mode='sharika-coins'`. All 37 `launch_path` values exactly match `/games/{game_slug}/index.html`. At inspection time, none of those 37 had a corresponding `sharika_game_catalog` or `sharika_center_publishing` row. The registration migration is prepared but not applied.
- The recovered Worker now requires a same-origin Fetch Metadata/Origin check and a valid Sharika app-session cookie on its recovered game engine API families (`/api/matches`, `/api/room-round/*`, `/api/new-games/*`, and `/v1/*`). Cross-site requests return 403; missing sessions return 401; valid sessions currently return 503 with `sharika_game_engine_adapter_not_ready`. This prevents CSRF and legacy VCOIN/demo-wallet fallback until the corresponding engine adapter is complete.
- All 37 remain disabled and unpublished. No Worker deployment, secret configuration, D1 migration application, or wallet mutation has occurred.

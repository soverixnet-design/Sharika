# Hosted games: Worker source-of-truth and routing decision

Status: implementation decision; staging-only. No Worker deployment or game enablement is authorized by this document.

## Verified current topology

- `sharika-api-staging` authenticates Firebase requests and routes `/api/v1/center/*` into `handlePrivateCenter` in `cloudflare/src/private-center.mjs`.
- `sharika-private-center-staging` is a separate deployed Worker with its own copy of the private-center implementation. It binds the same Sharika staging D1, but the deployed version is not guaranteed to match the API Worker source.
- `star-games-recovered-site` serves `games.sharika.app` and binds a different D1 (`sentosa-games-core-staging`) plus the recovered-assets R2 bucket.
- The API source has server-only `/internal/v1/hosted-games/redeem` and `/session/validate` handlers. These are source-only until deployed with a dedicated secret.
- The hosted-game registry currently remains disabled (37 registered, 0 enabled).

## Decision: one authority for identity, launch sessions, and coins

1. The authenticated Android app must call the canonical Sharika API Worker for game launch-session issuance. The Firebase ID token is accepted only by that Worker and must never be forwarded to the hosted-game iframe.
2. `sharika-api-staging` is the sole authority for user identity, room membership, launch tickets, session validation, and the `sharika_users.coins` / `sharika_wallet_ledger` economy.
3. `sharika-private-center-staging` must not maintain a second independent launch-ticket issuer. During migration it may serve read-only Center content, but game launch issuance must be routed to the canonical API handler. Remove or retire the duplicate issuer only after the Android client has been switched and verified.
4. `star-games-recovered-site` must not authenticate users against its local player/wallet tables for app-originated sessions. It must redeem a one-time ticket with the Sharika API using a server-only credential, then validate opaque sessions server-to-server. Its local Web Demo bootstrap and VCOIN wallet must remain inaccessible to app sessions.
5. The hosted Worker must not write Sharika coins directly. All wager reservations, debits, refunds, and payouts must be idempotent ledger operations owned by the Sharika API. The game-specific adapter must send a signed, replay-protected settlement request containing a unique round id and immutable result evidence. The API must independently validate limits, round state, and available balance before applying a ledger transaction.
6. A separate service binding or authenticated HTTPS service call must be configured from the hosted Worker to the Sharika API. The binding/credential is not considered present until verified in the deployed Worker architecture and a negative-auth test passes.

## Required migration sequence

- Confirm the Android client API base URL and update it to request launch sessions from the canonical API Worker. Preserve the existing Firebase token handling on the native side only.
- Deploy the canonical API launch/redeem/validate handlers to staging, with the new D1 migration already applied and a dedicated random service secret stored as a Worker secret (never in source, logs, URL, or client code).
- Add a narrowly scoped hosted-Worker-to-API service binding or authenticated HTTPS client. Verify deployed binding topology; do not rely on shared D1 as an authentication boundary.
- Change hosted-game bootstrap to require a redeemed Sharika session for app mode. Explicitly separate Web Demo mode; never silently fall back from invalid app sessions to Web Demo or local VCOIN.
- Implement per-engine adapters. Current source inspection identifies distinct protocol families: 18 hosted bootstrap/session games, 9 board-match games, 2 slot games, 1 crash game, and specialized Star 77 routes. They cannot be assumed to share one wager/settlement API.
- Implement idempotent debit, settlement, cancellation/refund and round reconciliation in the Sharika API ledger. A successful launch is not permission to wager.
- Add strict Android child-frame messaging for exactly `https://games.sharika.app`; expose only the minimum game-session capability, never Firebase credentials or a generic authenticated fetch bridge.
- Run device QA for login, launch, gameplay, duplicate taps, reconnect, background/foreground, weak network, room audio continuity, and all engine-specific settlement paths.

## Release gates

- Keep all 37 integrations disabled until their own engine adapter and runtime QA pass.
- Keep Star Box excluded (source unavailable).
- Do not merge/deploy to production or enable any game based only on HTTP 200, static build, or CI success.
- Any mismatch in session identity, room/table binding, round idempotency, wallet ledger balance, or payout reconciliation is a hard stop.


## Android integration audit (source inspection, 2026-12-17)

Files inspected on the integration branch:
- `android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java`
- `android-staging/app/src/main/java/com/soverixnet/sharika/SharikaRoomGameDialog.java`
- `android-staging/app/build.gradle`
- `hosted-game-center/web/app.js`

Verified facts:
- Both native entry points obtain a Firebase ID token on Android and POST it to `BuildConfig.SHARIKA_API_ORIGIN + /api/v1/center/launch-ticket`. The token is not placed in the page URL.
- The Android WebMessageListener is allowlisted to the private-center origin and rejects messages unless they come from the main frame. It does not expose a generic bridge to child frames.
- The existing hosted-center web app intentionally keeps the Android bridge in its main frame and relays a constrained message protocol from a sandboxed opaque-origin child iframe after checking `e.origin === 'null'` and `e.source === frame.contentWindow`.
- The current native child-frame allowlist is `https://sharika-games-web-staging.soverixnet.workers.dev`, not `https://games.sharika.app`. Therefore the 37-game production/custom origin is not currently authorized by these two WebView clients as an iframe origin.
- Android currently requests the generic `/api/v1/center/launch-ticket` ticket. The new room/game-bound `/api/v1/center/game-launch-session` endpoint is not called by either inspected Android class. The generic ticket is not equivalent to a game-specific session bound to slug, room, table, and game mode.
- The existing hosted-center `app.js` API catalog and game adapters cover legacy games; they do not establish a working bridge or settlement adapter for the 37-game origin.

Required Android work before integration:
1. Add a dedicated, strict app-mode launch contract that calls the canonical API for a game-specific ticket/session bound to the selected game slug, room ID, table ID, and room mode. Do not repurpose the generic Center page ticket as a game session.
2. Extend the native WebView child-frame policy only after the new hosted origin and exact page flow are confirmed. Permit exactly `https://games.sharika.app` for the intended child frame; keep top-level navigation restricted to the private Center origin. Do not wildcard the allowlist.
3. Keep the current main-frame-only native bridge. The parent page may relay only a fixed schema from the exact iframe window; the child must never receive Firebase ID tokens, arbitrary API paths, or a general authenticated-fetch capability.
4. Add an Android contract test proving: correct origin accepted; other origins rejected; main-frame restrictions preserved; malformed/unknown messages rejected; duplicate launch taps do not create duplicate sessions; ticket and session are not logged or exposed to child JavaScript.
5. Do not switch the origin or call the new endpoint until the API handler, deployed Worker routing, hosted redemption path, and per-engine settlement adapters are deployed and tested together.

This audit is source inspection only. It does not assert that a real Android device can launch or play any of the 37 games.


### Android room-context handoff finding

An earlier inspection found the room/table context missing from the native handoff. A later source re-check on this branch supersedes that finding: `staging-connection.js` now passes `joinedRoom.id` and the current default `tableId: "main"`; `SharikaActivity` validates both selectors; and `SharikaRoomGameDialog` stores them. The canonical API handler in `cloudflare/src/private-center.mjs` independently checks the Firebase-authenticated UID's membership in `sharika_room_members`.

The remaining gap is downstream: `SharikaRoomGameDialog.openAuthenticatedRoomGames()` still POSTs an empty body to the generic `/api/v1/center/launch-ticket`. It does not call `/api/v1/center/game-launch-session`, and the dialog does not pass room/table context into the hosted page URL. The current room-context handoff is therefore present in source, but it is not yet used to mint a game-specific ticket. Also, `tableId: "main"` is a current single-table assumption, not a dynamically discovered table identifier. Do not claim that room games use the new secure hosted-game session flow.


### Android room-context handoff implementation (source commit, not device-verified)

The staging Android path now carries the active room context from the room UI to the native room-game dialog:
- `staging-connection.js` captures `joinedRoom.id`, requires it to match the current `window.cur.id`, and passes it as `roomId`. It passes `tableId: "main"` as the current single-table default.
- `SharikaActivity` validates the 8-character room selector and table selector before opening the dialog.
- `SharikaRoomGameDialog` stores the validated room/table selectors. The selectors are not authentication or membership proof; the API must still bind the request to the Firebase-authenticated UID and verify room membership.
- Added `android-staging/hosted-game-room-context.test.cjs` to assert the source handoff and the API's membership check.

Important limitation: this change does not yet mint or consume a game-specific launch session. The dialog still performs the generic private Center bootstrap, and the hosted page has not yet been wired to request `/api/v1/center/game-launch-session` for a selected game. It also does not authorize the new `games.sharika.app` iframe origin, enable any integration, or turn on wallet settlement. Android compilation, CI execution, and real-device QA remain unverified.


### Deployed hosted Worker inspection (read-only, 2026-12-17)

The deployed Cloudflare architecture for `star-games-recovered-site` confirms the custom domain `games.sharika.app`, but the Worker currently binds only:
- `DB` → `sentosa-games-core-staging` (separate from the Sharika staging D1)
- `ASSETS` → the recovered-assets R2 bucket

The deployed Worker source was inspected through the Cloudflare script-content API. Its current app/game bootstrap paths still create or validate local `game_sessions` against its own `players` and `wallets` tables, including Web Demo/VCOIN flows. No `HOSTED_GAME_REDEEM_SECRET`, Sharika D1 binding, `/internal/v1/hosted-games/redeem` call, or `/internal/v1/hosted-games/session/validate` integration was found in the deployed Worker source.

Consequences:
- The static host is live at the custom domain, but that does not mean it is connected to Sharika identity or Sharika coins.
- Do not send a Sharika launch ticket to the current Worker bootstrap endpoints; they are not the secure redemption contract and could route into local demo identity/wallet behavior.
- Before Android changes are activated, the hosted Worker needs an explicit, narrowly scoped connection to the canonical Sharika API (prefer a Cloudflare service binding; otherwise authenticated server-to-server HTTPS), with the matching secret configured only as a Worker secret.
- The hosted Worker must expose a distinct app-session bootstrap path that redeems the single-use Sharika ticket server-side, creates/sets only an HttpOnly or otherwise non-readable session capability as appropriate, and routes every engine request through a Sharika-owned settlement adapter. Invalid app sessions must fail closed and must never fall back to local VCOIN/demo bootstrap.
- The separate `sentosa-games-core-staging` database must remain the Web Demo data store only. Do not treat it as the Sharika wallet or identity database.

This is a read-only deployed-source and architecture inspection. No Worker settings, bindings, secrets, routes, code, databases, wallets, or game enablement were changed.

### Related SOVERIX provider repository check (read-only, 2026-12-17)

A separate repository, `soverixnet-design/Game-center-soverixnet`, was inspected because it documents another hosted game provider. Its README and `docs/INTEGRATION.md` explicitly describe a separate eight-original-game catalogue and a different Cloudflare provider, `soverix-games-provider-staging.soverixnet.workers.dev`. Its B2B `POST /api/client/launch` currently returns HTTP 503 when a customer launch engine is not integrated; its own guide says the production SDK and customer wallet are unfinished. Its catalogue IDs (for example `lion_food`, `night_food`, `jackpot_fruit`, `slots`) do not match the 37 Sharika hosted slugs.

Therefore this separate SOVERIX provider cannot be treated as the source or launch API for the 37 games at `games.sharika.app`. Do not substitute its demo lobby, guest practice wallet, client credentials, or 503 launch endpoint for the Sharika session flow. The 37-game integration must be implemented against the deployed `star-games-recovered-site` Worker and its actual game engines, with Sharika identity and ledger authority kept separate from the provider's demo wallet.
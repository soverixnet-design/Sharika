# Sharika Game Center — Registry-driven redesign

## App experience
- One Game Center screen backed by `GET /catalog`; no hardcoded game list or manually maintained launch URL table in Android.
- Categories: Featured, Star Games, Original Games, Classic Free Games, Recently Played.
- Every card uses registry metadata: stable game ID, icon, title, category, version badge where useful, availability state and launch action.
- Admin enable/disable changes the tenant entitlement; catalog refresh reflects it without an APK update.
- Search and category filters operate on the returned catalog.
- A game card with missing asset, unsupported adapter or failed health check is not shown as playable; show a precise status instead.

## Launch state machine
`idle → requesting-ticket → loading-build → ready`; optional matchmaking state `waiting-for-players`; failure state `recoverable-error → retry`.

- Every request has a bounded timeout and request correlation ID.
- Retry requests a fresh launch ticket; it does not reuse an expired ticket.
- Closing a game always preserves the error state until the user sees it; do not clear an error by closing the WebView first.
- Back navigation returns to Game Center and must not silently leave a live room/session unless the game protocol confirms leave.

## Admin experience
- Game Library: search, filters, game detail, source/build versions, asset manifest, rights status, adapter status, QA status.
- Add Game wizard: upload/import source → detect entry point → define metadata → choose launch adapter → choose wallet mode → validate assets → sandbox test → publish.
- Company Apps: registered package IDs/domains, assigned game IDs, license, wallet adapter, status and last health check.
- Company onboarding wizard: create tenant → assign games → set license → register app/domain → connect wallet → run tests → activate.

## Acceptance criteria
1. Adding a game to the registry and publishing a validated version makes it available to entitled tenants without an Android code change.
2. Disabling a game for one tenant does not affect another tenant.
3. Sharika uses the same catalog/launch/license contract as every external tenant.
4. Free games never hit wallet endpoints; paid games cannot settle from client-provided outcomes.
5. Failed game loads show a persistent actionable error and Retry.
6. Tenant isolation tests prove catalog, sessions, wallet operations and history cannot cross tenant boundaries.

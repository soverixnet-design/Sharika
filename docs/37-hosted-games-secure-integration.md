# Secure integration plan: 37 hosted Sharika games

Status: staging implementation plan only. No game is enabled or published by this document.

## Verified current state

- Canonical hosted game origin: https://games.sharika.app
- Staging Android app uses an origin-scoped `SharikaGameBridge` listener for the private Game Center origin and allows the separate staging game-asset origin only in subframes.
- Android `allowedGameRoute()` currently allows only selected `/api/v1/*` game routes for the app's existing 13 native/staging games. It does not allow the hosted games' `/api/new-games/*` or `/api/room-round/*` API routes.
- Staging `sharika_game_integrations` contains 37 hosted-game rows after removing unsupported `star-box`. All 37 rows are disabled.
- `/api/v1/center/game-launch-session` issues a short-lived single-use game ticket, but returns `settlement_enabled: false`.
- Hosted game Worker currently authenticates its own game sessions and mutates its own `wallets` and `wallet_ledger`. Its bootstrap endpoint also has a Web Demo fallback that creates a demo player and virtual balance if no launch code is supplied.
- Sharika's authoritative balance and ledger are `sharika_users.coins` and `sharika_wallet_ledger` in the Sharika D1 database.

## Non-negotiable security properties

1. Never trust `userId`, room, table, game, stake, payout, balance, or result values supplied by URL parameters or browser JavaScript.
2. Firebase ID tokens remain native-to-Worker only. Never expose them to the hosted game page, iframe, query string, or local storage.
3. Issue a random, short-lived, single-use launch credential bound server-side to the authenticated Sharika UID, game slug, room ID, table ID, and permitted game mode. Store only a cryptographic hash.
4. Bind the hosted game's runtime session to that credential on the server. App-launched mode must fail closed if the credential is missing, expired, replayed, or bound to a different game/room/table.
5. Disable the hosted Worker Web Demo bootstrap and all local-wallet mutation paths for app-launched sessions. Demo mode, if retained, must be isolated from Sharika accounts and clearly marked non-redeemable.
6. All coin debits and credits must execute server-side against the Sharika D1 wallet and ledger, transactionally and with a unique idempotency key. A repeated request must return the original result without a second debit/credit.
7. Validate round phase, bet limits, game rules, payout and settlement on the trusted server. Never accept a client-computed payout as authoritative.
8. Keep all 37 games disabled and unpublished until the full end-to-end staging test suite passes.

## Required implementation sequence

### A. Contract and game-runtime audit
- Inventory each game's actual API calls, game ID, room/table semantics, command IDs, bet schema, round lifecycle, result generation and settlement logic.
- Confirm all 37 slugs and their canonical launch paths against the recovered R2 source inventory.
- Identify games that share an engine and prove the mappings; do not infer mappings from similar names.
- Define a versioned server-to-server settlement contract with request/response schemas.

### B. Sharika API
- Add authenticated launch-ticket issuance bound to UID + game + room + table + expiry + nonce.
- Add a one-time redemption endpoint for the hosted game Worker, authenticated by a server-only shared secret or signed assertion. Do not send Firebase credentials to the game Worker.
- Add server-side round reservation, bet debit, and settlement endpoints. Use D1 atomic batches/conditional updates and unique idempotency keys.
- Use `sharika_wallet_ledger` with explicit reasons and references for every debit and payout. Reject insufficient funds, stale rounds, duplicate commands, invalid limits, and overflow.
- Ensure all failed or rolled-back wagers leave the wallet and ledger unchanged.

### C. Hosted game Worker
- Add an explicit Sharika-app session mode distinct from demo sessions.
- For app mode, validate/redeem the Sharika launch ticket server-to-server and persist its UID/game/room/table binding.
- Route bet debit and round payout to Sharika's trusted settlement API. Do not write to the hosted Worker's demo `wallets` or `wallet_ledger` for app sessions.
- Keep the existing demo path inaccessible from Sharika app launches. Missing app credentials must not fall back to Web Demo.
- Preserve original game HTML, CSS, assets, animations and game logic; adapt only the authenticated bridge/API transport and necessary session contract.

### D. Android WebView
- Keep the native message listener origin-scoped and main-frame-only.
- Add only narrowly scoped bridge methods for requesting a launch ticket and proxying the documented game API. Never create a generic arbitrary-URL fetch bridge.
- Permit `games.sharika.app` only for the intended game frame/navigation flow; maintain explicit origin and navigation checks.
- Pass only the one-time launch credential to the trusted game bootstrap channel, never Firebase tokens.
- Verify room exit, WebView lifecycle, microphone/voice-room continuity and Android Back behavior.

### E. Catalog publication
- Only after runtime and wallet integration are ready, insert matching records into `sharika_game_catalog` and `sharika_center_publishing`, because the private center manifest reads those tables rather than `sharika_game_integrations`.
- Keep `star-box` excluded. Keep every other game unpublished/disabled until individually validated.

## Acceptance tests (all required)

- Each of 37 games loads its original production assets and reaches a playable state on Android.
- Launch ticket cannot be replayed, reused for another user/game/room/table, or used after expiry.
- No unauthenticated or malformed request can create an app wallet or demo identity.
- Insufficient balance rejects a wager without changing either balance or ledger.
- Duplicate bet and duplicate settlement requests are idempotent.
- Valid win/loss/draw paths produce exactly one debit and exactly one correct payout (if any).
- A forged client payout, result, UID, amount, or round ID is rejected.
- Wallet balance equals the ledger-derived balance after every test.
- Room game launch/exit does not interrupt the voice room; fullscreen launch/exit is stable.
- Test weak network, reconnect, app background/resume, WebView reload, repeated taps and server timeout.
- Verify no app-mode request touches the hosted Worker's demo wallet tables.
- Only then enable a small staging cohort; production enablement requires a separate explicit release.

## Current blockers

- The hosted Worker currently uses its own demo wallet and has a demo bootstrap fallback.
- No verified Sharika server-side game settlement endpoint exists in the inspected Worker source.
- Android allowlist does not include hosted-game API routes.
- Runtime behavior of all 37 games has not been validated; HTTP 200 responses alone are not gameplay QA.


## Verified staging registry inventory (2026-12-17)

The staging D1 table `sharika_game_integrations` was queried directly. It contains exactly 37 rows; every row has `enabled=0` and `wallet_mode='sharika-coins'`. Star Box is absent. This is a registry inventory, not evidence that the game runtime or wallet settlement is integrated.

| Slug | Display name |
|---|---|
| lantern | Star Light |
| star-77 | Star 77 |
| star-777 | Star 777 |
| star-777-pro | Star 777 Pro |
| star-domino-1 | Star Domino 1 |
| star-domino-2 | Star Domino 2 |
| star-domino-3 | Star Domino 3 |
| star-food | Star Food |
| star-football-1 | Star Football 1 |
| star-football-2 | Star Football 2 |
| star-football-3 | Star Football 3 |
| star-forest-1 | Star Forest 1 |
| star-forest-2 | Star Forest 2 |
| star-forest-3 | Star Forest 3 |
| star-fruit | Star Fruit |
| star-jackaroo-1 | Star Jackaroo 1 |
| star-jackaroo-2 | Star Jackaroo 2 |
| star-jackaroo-3 | Star Jackaroo 3 |
| star-lion | Star Lion |
| star-ludo-1 | Star Ludo 1 |
| star-ludo-2 | Star Ludo 2 |
| star-ludo-3 | Star Ludo 3 |
| star-monkey-1 | Star Monkey 1 |
| star-monkey-2 | Star Monkey 2 |
| star-monkey-3 | Star Monkey 3 |
| star-orbit-1 | Star Orbit 1 |
| star-orbit-2 | Star Orbit 2 |
| star-orbit-3 | Star Orbit 3 |
| star-racing-1 | Star Racing 1 |
| star-racing-2 | Star Racing 2 |
| star-racing-3 | Star Racing 3 |
| star-rocket | Star Rocket |
| star-royal-1 | Star Royal 1 |
| star-royal-2 | Star Royal 2 |
| star-royal-3 | Star Royal 3 |
| star-tp | Star TP |
| star-tpjp | Star TPJP |

Important distinction: the repository's existing private-center catalog currently has a separate, smaller set of first-party game engines. Do not copy these 37 external slugs into `sharika_game_catalog` or `sharika_center_publishing` until the native bridge adapter and authoritative central-wallet settlement have been implemented and tested. Doing so would expose cards that cannot safely play.


## Deployment/source parity warning (2026-12-17)

The checked-in `cloudflare/src/private-center.mjs` and the deployed `sharika-private-center-staging` Worker are not currently proven to be the same build. The checked-in module has no `/api/v1/center/game-launch-session` handler, while inspection of the deployed Worker bundle showed a handler that creates a short-lived launch session and explicitly returns `settlement_enabled: false`. Do not deploy this repository module over the live staging Worker until the complete source/build provenance and route parity have been reconciled.

The Android app's Firebase-authenticated bridge remains scoped to the private-center origin and proxies only its explicit route allowlist. It does not expose a bridge to `games.sharika.app`; the hosted game's `LumenBridge` therefore cannot be assumed to work inside the current Android WebView.

The hosted Worker source also confirms that `/api/new-games/bootstrap` can create a Web Demo player with a separate virtual wallet when no launch code is supplied. Its room-round wager and settlement handlers update the hosted Worker wallet tables. This is incompatible with Sharika's central-wallet requirement until app mode is explicitly separated and all wagers/settlements are routed through the authoritative Sharika API.

The GitHub Actions run for commit `870773f66ddf89fa49083ba5ea7d2ac5ddc059e0` completed successfully: JavaScript syntax check and the repository publication-guard unit tests passed. These tests do not verify deployed Worker parity, Android runtime, game playability, or real wallet settlement.


## Per-game bootstrap compatibility audit (2026-12-17)

The deployed hosted Worker source's `/api/new-games/bootstrap` and `/api/new-games/session-ticket` handlers contain an explicit allowlist for 25 of the 37 registered slugs:

- Pattern families: `star-royal-[1-3]`, `star-orbit-[1-3]`, `star-monkey-[1-3]`, `star-football-[1-3]`, `star-racing-[1-3]`, `star-forest-[1-3]`.
- Individual IDs: `star-food`, `star-fruit`, `star-lion`, `lantern`, `star-77`, `star-tp`, `star-tpjp`.

The other 12 registered slugs use separate engine families rather than being unsupported altogether: `star-domino-1` through `star-domino-3`, `star-jackaroo-1` through `star-jackaroo-3`, and `star-ludo-1` through `star-ludo-3` are routed through the board-match API (`/api/matches` and `/api/matches/{matchId}/...`), with game-specific state handlers. `star-777` and `star-777-pro` use `/v1/games/slot777/...` and `/v1/games/slot777pro/...` (bootstrap, state, spin, stop, history/records). `star-rocket` maps to a separately implemented crash engine (`crashGameV1`) with bootstrap, state/stream, bets, cashouts, history and records routes. The crash bets/cashouts mutate the hosted Worker's own virtual `wallets` and `wallet_ledger`; the crash bootstrap can create a demo identity with 1,000,000 VCOIN. A separate fallback in `slotGameV1` returns HTTP 501 for crash routes only if they reach that fallback, but the main request dispatcher calls `crashGameV1` first. Therefore the deployed source does not support the earlier conclusion that Star Rocket's whole engine is disabled. It is implemented as a demo-wallet engine, not integrated with Sharika's central wallet. The board-match handler authenticates against a separate game-session token and stores player wallets in the hosted game's own `wallets` table. The slot handlers also read and mutate that hosted wallet. These are separate protocols and separate wallet systems, not yet compatible with the Sharika central wallet.

Consequently, a single generic bridge adapter is not yet a safe implementation plan for all 37. The implementation must first classify each game by its actual runtime protocol, then implement and test adapters per protocol family. No Android allowlist change or catalog publication is made in this commit.


### Exact protocol-family findings from deployed Worker (2026-12-17)

| Family | Registered games | Current deployed entry protocol | Wallet / launch finding |
|---|---|---|---|
| New-games H5 | 25: six 3-game families plus Star Food, Star Fruit, Star Lion, Star Light (slug `lantern`), Star 77, Star TP, Star TPJP | `POST /api/new-games/bootstrap` or `POST /api/new-games/session-ticket`; game requests then use room-round APIs | Both bootstrap routes accept only this 25-game allowlist. Bootstrap without a launch code creates a Web Demo player and a separate 1,000,000 VCOIN wallet. |
| Board-match | 9: Star Domino 1–3, Star Jackaroo 1–3, Star Ludo 1–3 | `POST /api/new-games/demo-ticket` is present for local/demo sessions; gameplay uses `/api/matches` and `/api/matches/{id}/...` | Demo-ticket branch creates hosted Worker player/session and a zero-balance hosted wallet. Board APIs debit/join/mutate the hosted game's own session/player records; not Sharika wallet. |
| Slot 777 | Star 777, Star 777 Pro | `/v1/games/slot777/*`, `/v1/games/slot777pro/*`; bootstrap requires a launch_code for a matching pre-existing hosted game session | Spin path debits and settles the hosted Worker wallet. No Sharika central-wallet adapter exists. |
| Crash | Star Rocket | `/v1/games/crash/*` via `crashGameV1` | Engine routes exist for bootstrap, state/stream, bets, cashouts, history and records. The engine creates/uses a separate hosted virtual wallet; not Sharika wallet. |

The deployed Worker's `/api/new-games/demo-ticket` and `/api/new-games/dev-ticket` handlers accept several game families, but they create demo-only hosted identities and wallets. They are not a production launch-ticket mechanism. The 25-game `bootstrap` fallback is especially unsafe for app integration because a missing launch code silently creates a demo player. The Android app must never call that fallback.

### Required next implementation boundary

Before any of these games are enabled in the app, the Sharika API must mint a signed, short-lived, single-use game launch credential bound to the Firebase-authenticated UID, game slug, room ID, and table ID. A trusted server-side adapter must redeem it and route each family to its own game protocol while making all wager debits and settlement credits atomic in `sharika_users.coins` and `sharika_wallet_ledger`. Hosted demo wallet writes must be bypassed in app mode, with idempotent round/command IDs and server-verified outcomes. The board-match family additionally needs a multiplayer identity/seat mapping that does not expose internal player IDs. Star Rocket remains blocked until its crash engine is implemented and independently audited.

No live code, Android origins, game catalog publication, or wallet rows were changed as part of this audit. All 37 staging integration rows remain disabled.


### Correction: Star Rocket crash engine source audit (2026-12-17)

A deeper inspection of the deployed Worker request dispatcher and the complete `crashGameV1` handler corrects the earlier 501 conclusion. The dispatcher calls `crashGameV1` before the slot handler. The crash handler implements:
- `POST /v1/games/crash/bootstrap`
- `POST /v1/games/crash/enter` and `/leave`
- `GET /v1/games/crash/state`
- `POST /v1/stream-tickets` and `GET /v1/games/crash/stream`
- `PUT /v1/games/crash/auto`
- `POST /v1/games/crash/bets` and `/cashouts`
- `GET /v1/games/crash/history` and `/records`

The bets path validates round/slot/amount and an idempotency key, then debits the hosted `wallets` table and writes a hosted `wallet_ledger` debit. Cashout credits that same hosted wallet and writes a hosted ledger credit. Bootstrap validates an existing hosted launch code and creates a crash lifecycle/stream ticket. A separate `/v1/dev/launch-codes` path can create a demo player and 1,000,000 VCOIN. This is source-level protocol evidence only; it is not proof of successful live round operation or safe production settlement.

The previous statement that Star Rocket's whole engine was disabled because of an HTTP 501 fallback was inaccurate. The 501 branch is in the later slot-handler fallback; the primary dispatcher routes crash requests to `crashGameV1` first. Star Rocket remains blocked from Sharika publication because its wallet is still the hosted demo wallet and no Sharika central-wallet adapter exists. This correction does not change any deployed code, game enablement, catalog record, or wallet.


### Engine-specific route audit (2026-12-17)

The deployed request dispatcher has distinct handlers, so the 37-game integration must not assume one common H5 bootstrap:

- **New-games H5 family (25 slugs):** `POST /api/new-games/bootstrap` and `/api/new-games/session-ticket`; the current handler allowlist covers 18 numbered family games (`star-royal-[1-3]`, `star-orbit-[1-3]`, `star-monkey-[1-3]`, `star-football-[1-3]`, `star-racing-[1-3]`, `star-forest-[1-3]`) plus `star-food`, `star-fruit`, `star-lion`, `lantern`, `star-77`, `star-tp`, `star-tpjp`. Some of these also have specialized handlers below; route selection must be confirmed from each game's own JS bundle.
- **Board-match family (9 slugs):** `star-domino-1..3`, `star-jackaroo-1..3`, `star-ludo-1..3` use `/api/matches` and `/api/matches/*` with a board demo ticket. The handler enforces `gameId` equals the authenticated session's `game_slug` and stores player data in the hosted game's `wallets` table. Domino and Jackaroo are forced to `standard` mode; Ludo accepts `quick`, `classic`, or `master`.
- **Slot family (2 slugs):** `star-777` and `star-777-pro` use `/v1/games/slot777/*` and `/v1/games/slot777pro/*` (bootstrap, state, spin, stop, history, records). Spin debits the hosted `wallets` table with an idempotency key; stop settles the hosted win back into that wallet.
- **Star 77 specialized handler:** `star-77` is also handled by `star77V1` (`/v1/games/super77/state`, `/v1/games/super77/bets` and `/bets/batch`, plus stream tickets). This is an additional route family overlapping the 25-slug bootstrap allowlist, not a 26th game.
- **Star Rocket:** separate `crashGameV1` routes documented above, including crash bootstrap, state/stream, bets and cashouts. The main dispatcher calls this handler before the slot fallback. Its bets/cashouts still use the hosted virtual wallet.

This route inventory is source inspection of the deployed Worker bundle, not end-to-end gameplay validation. Demo launch-code routes can mint 1,000,000 VCOIN in the hosted Worker; they must never be called from a Sharika app session. Every family needs an explicit adapter that binds a short-lived authenticated Sharika launch ticket to the correct game slug and maps each bet/settlement to atomic central-wallet ledger operations. Until then, all 37 remain unpublished and disabled.


## Deployed Worker source/binding audit (2026-12-17)

A read-only Cloudflare API inspection compared the live staging scripts with this PR's source. This is a deployment-provenance check, not a deployment.

### Observed live staging state

- `sharika-private-center-staging` is bound to the Sharika staging D1 database. Its deployed inline handler still contains an older `/api/v1/center/game-launch-session` implementation: it validates a slug and active account, but its insert stores only `id,ticket_hash,game_slug,auth_uid,expires_at`. It does not bind the ticket to room, table, or game mode. This does not match the newer PR source in `cloudflare/src/private-center.mjs`.
- `sharika-api-staging` contains the authenticated `/api/v1/center/launch-ticket` handler, but its deployed script does not contain `game-launch-session` or `sharika_game_launch_sessions`. Android's current staging API origin points to this Worker, while the private-center page is served by the separate Worker above.
- `star-games-recovered-site` is bound to R2 bucket `star-monkey-2-recovery` and a separate D1 database, not the Sharika staging D1. Its deployed source has no Sharika launch-ticket redemption route and no service binding or service-auth secret to the Sharika API.
- The recovered Worker still exposes `POST /api/new-games/bootstrap` for browser demo sessions. The source creates a `Web Demo` player and a 1,000,000 VCOIN balance in its own `players`, `wallets`, and `wallet_ledger` tables. The same Worker has no code path for redeeming the Sharika `game-launch-session` ticket.
- The recovered Worker therefore cannot be treated as a Sharika wallet adapter. Its demo bootstrap and private virtual wallet must remain isolated from Android app sessions.

### Required before any live game launch

1. Reconcile which Worker is the authoritative issuer for game launch and route the Android/Private Center flow to that one source of truth.
2. Deploy only after reviewing the room/table/mode-bound issuer and its exact D1 schema against the live staging Worker.
3. Add an authenticated server-to-server redemption contract with a dedicated secret held only by the two Workers. The secret must not be exposed to the app, page, iframe, or query string.
4. Add a distinct app-session type in the recovered Worker. It must never fall through to `Web Demo` bootstrap or the recovered Worker wallet tables.
5. Until an authoritative Sharika wallet adapter exists, app-session wager and payout endpoints must fail closed. A redeemed ticket alone is not permission to debit or credit.
6. Prove one-time redemption, expiry, wrong-game binding, wrong-room/table binding, replay rejection, and zero hosted-wallet writes in staging tests.

**Current result:** deployed Worker provenance mismatch confirmed. No Worker was modified, no secret was created, no ticket was redeemed, no wallet was mutated, and all 37 game integrations remain disabled.

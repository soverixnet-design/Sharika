# Star Rocket — Sharika adapter status

## What is implemented in this branch

- Added `sharika-rocket-api.mjs` and routed Star Rocket's recovered `/v1/games/crash/*` API family through it before any legacy VCOIN handlers.
- The adapter accepts only a validated `star-rocket` Sharika app session bound to a room and table. Requests are bound to an active visit lifecycle; the Worker resolves the active lifecycle server-side so the recovered game client does not need custom headers.
- Added compatibility shims for the recovered client session handshake. The returned `sharika-cookie-session` string is a non-secret compatibility marker only; authorization continues to come from the HttpOnly Sharika game-session cookie. The shims do not create demo players, VCOIN wallets, or local wallet ledger entries.
- Preserved the recovered crash-point generator, exponential multiplier rate (0.06), 8-second pre-launch window, crash timing, manual cashout floor calculation, auto cashout target behavior, two independent positions, per-position limit (100,000), and per-player per-round cap (200,000).
- Bet debits and cashout credits use durable `hosted_game_wallet_intents` and the Sharika Coins server-to-server transaction API. A position is persisted before a wallet call; retries reuse the same request ID and the saved result. There is no local coin balance.
- Auto cashout and pending debit/credit recovery are processed on authenticated state/stream requests. If a client disconnects during a wallet call, the next authenticated request resumes the same intent.
- Added isolated Rocket tables for rounds, positions, auto settings, visit lifecycles, and one-use stream tickets. No existing demo Rocket tables are used by the Sharika adapter.
- Added module syntax/test workflow entries, pure crash-point tests, fail-closed API tests, and an isolated SQLite schema check.

## Important deployment and test gates

- The changes are committed only to the open draft PR #259 branch. The Worker has not been deployed with this adapter.
- `20261217_create_sharika_app_game_sessions.sql`, `sharika-rocket-schema.draft.sql`, and `hosted-game-wallet-saga-schema.draft.sql` are not applied to the recovered-games D1 database. A read-only check of the live staging database confirmed that the app-session mirror, wallet-intent table, and Rocket tables are currently absent.
- The current recovered Worker still uses its separate game-state D1 binding. The adapter requires both draft schemas to be applied to that game-state database and the existing Sharika server-side redemption/wallet API to be configured before any request can succeed.
- No Worker secrets, production settings, game enablement, catalog publication, or wallet movements have been changed.
- CI and schema tests do not replace a real WebView test. The recovered Star Rocket page still needs a device/browser test for bootstrap, cookie inclusion, state, join, manual cashout, auto cashout, disconnect/reconnect, history, and records.
- The stream preserves the recovered client's `state` events on round/phase changes and `tick` events between changes. Resume query parameters are accepted but event replay is not implemented; a reconnect receives a new snapshot. The recovered client can request the stream ticket without supplying a lifecycle header or query parameter; the server binds it to the active visit.
- There is no scheduled background saga reconciler or dead-letter/manual-review dashboard yet. Pending intents recover on a later authenticated request; a background reconciler is still required before enabling the game for general use.

## Safety decision

Keep Star Rocket disabled and unpublished until the migration pair is reviewed/applied to the correct staging D1, the required Worker secrets/bindings are configured, CI passes on the final commit, and Android/WebView end-to-end tests confirm the original UI works with the Sharika cookie session and Sharika Coins wallet.

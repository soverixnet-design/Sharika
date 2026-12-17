# Sharika room-round API adapter

Status: implemented in the staging-only recovered Worker source and protected route; not deployed and not enabled in production.

## Routes

The authenticated engine gateway now dispatches `/api/room-round/*` to `sharika-room-round-api.mjs` after:
- exact trusted same-origin / Fetch Metadata validation;
- HttpOnly Sharika game-session cookie presence;
- server-side Sharika session validation;
- game slug, room, table and game-mode binding.

Supported paths:
- `GET /api/room-round/state`
- `POST /api/room-round/bets`
- `GET /api/room-round/history`
- `GET /api/room-round/records`

The legacy demo `roomRoundAPI` remains unreachable from the authenticated Sharika route. This adapter does not read or write demo players, demo VCOIN wallets, or demo wallet ledger rows.

## Bet flow

1. Validate the current persisted round and bet phase.
2. Normalize slots, amount limits and combined stake.
3. Create a stable immutable debit intent bound to game, UID, room, table, round, command and payload.
4. Persist the command as `debit_pending`.
5. Call Sharika Wallet with the exact stable request ID.
6. Persist the exact wallet receipt through the saga intent and advance the command to `debited`.
7. Retry reuses the same intent and wallet request ID; a payload collision is rejected.

## Settlement flow

1. Persist one immutable result per game/round before any settlement.
2. Aggregate the player's persisted debited commands and calculate payout from that stored result.
3. Persist a unique settlement and credit intent before calling Sharika Wallet.
4. Credit only the stored payout, using a stable request ID.
5. Persist the exact receipt balance and mark the settlement complete.
6. Zero-payout settlements are recorded without inventing a wallet transaction.

A state poll during the settlement phase triggers settlement for that player. On reconnect, the state path also recovers up to 25 prior pending debits and settles prior rounds from their stored result before serving the current round. History creates and persists missing historical result rows; records are scoped to the authenticated game, user, room and table.

## Safety and outstanding work

- Star TPJP is excluded; its jackpot pool and share liability require a separate ledger and reconciler.
- Slot and Rocket adapters remain fail-closed. Board Match is separately implemented as free-play.
- The saga and room-round SQL files are drafts for the recovered-games Worker's own D1 binding. They must be reviewed and applied together before this adapter can operate.
- Sharika-side integration rows must be explicitly enabled only after the migration and all QA are approved.
- No D1 migration was applied, no Worker deployed, no secrets changed, no game enabled, and no Sharika Coins moved.
- There is no scheduled reconciler yet. A player retry/state poll can recover a pending intent (up to 25 prior rounds per poll); operational stale-intent reconciliation and manual-review tooling remain required before production.
- No device multiplayer QA or live end-to-end wallet transaction has been performed.

## Test status

The workflow adds syntax checks, fail-closed route tests, the room-round rule suite and isolated SQLite schema checks. CI status must be read from the latest PR commit; earlier successful runs do not prove later commits.

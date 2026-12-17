# Sharika Board Match Adapter — Implementation Notes

Date: 2026-12-17
Branch: `work/37-hosted-games-secure-integration`

## Scope

The nine Domino, Jackaroo and Ludo titles use the recovered source's existing free-play rules. This adapter ports those state transitions into isolated Sharika match tables. It does not create a coin wager, debit, payout, or game-local wallet.

## Session and room binding

- Only a server-validated `__Host-sharika_game_session` is accepted by the Worker gateway.
- Match slug, room ID, table ID, UID and display name come from the validated session; client-supplied scope overrides are rejected.
- Match list and match reads are limited to the exact game, room and table.
- Player seats are assigned server-side and unique per match.
- The adapter never reads the recovered Worker demo player or VCOIN wallet tables.

## Ported gameplay

- **Ludo:** quick/classic/master modes, dice roll, three-six turn loss, legal token movement, safe squares, captures, home path and win condition.
- **Domino:** original deck and deal, opening tile selection, legal left/right placement, draw, pass, blocked/empty round scoring, 50-point match target and next-round deal.
- **Jackaroo:** original card deal, seat layout, legal action generation, spawn, movement, split, swap, ban, discard, card cycling and win detection.
- Original timeout-turn behavior is advanced on the next authenticated match request using a version-checked update.

## Concurrency and idempotency

- Start and command updates use match-version compare-and-swap.
- Every command carries a caller-provided command ID (8–100 safe characters).
- The request body is SHA-256 hashed and stored with the exact response and resulting version.
- Identical retries replay the stored response; reusing the same ID with a different body is rejected.
- Match state update and command receipt insert run in one D1 batch. A stale version cannot create a command receipt.

## Verification

CI tests cover lobby creation/list/join scope, owner start, Ludo roll and retry replay, changed-payload rejection, Domino legal play, Jackaroo legal card play, expired Ludo timeout, and the schema's no-wallet-field invariant.

## Not yet completed

- The draft schema has not been applied to staging D1.
- The staging Worker has not been deployed or configured with the new table binding.
- No real WebView/device multiplayer test has been run.
- Automatic timeout processing occurs on authenticated match requests; it is not a background scheduler.
- Board match tables are isolated from Sharika Coins and remain free-play.
- All 37 games remain disabled and unpublished until every engine family is complete and separately approved.

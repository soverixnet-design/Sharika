# 37-game Sharika adapter implementation plan

Status: design and source audit only. This document does not implement, deploy, migrate, publish, or enable any game.

## Boundary and non-negotiable rules

- The deployed recovered Worker and its D1 database are not the Sharika wallet authority. The legacy `players`, `wallets`, `game_sessions`, and `wallet_ledger` tables are Demo VCOIN only.
- A Sharika game request must arrive through the same-origin `__Host-sharika_game_session` cookie, pass Fetch Metadata/Origin checks, and revalidate the opaque session against Sharika. The game slug, UID, room, table and room mode come only from that validated session.
- Never accept legacy launch codes, bearer tokens, dev-ticket endpoints, or local demo identities as proof of Sharika identity.
- Keep the current fail-closed response (401/403/503) until the adapter for that route is complete and tested. Never silently route a valid Sharika session into a demo handler.
- Sharika Coins and its immutable ledger remain canonical. Game-local records are durable game state and settlement intent, not an alternate wallet.

## Source-confirmed engine behavior

### Room-round family — 24 games

The source uses `roomRoundAPI` and `roomEngineState` over shared `star_room_demo_*` tables. Bet commands validate command ID, current round ID and phase, slot bounds, per-slot maximum (200,000), and total round maximum (400,000). A repeated command ID replays the saved wager response without placing another stake. Each slot amount is persisted as a wager. Settlement reads the persisted round result and wagers, applies the configured game-specific winning slots and multipliers, and credits the gross payout once per player/game/round; the original stake has already been debited.

The 24 slugs are the 18 Royal/Orbit/Monkey/Football/Racing/Forest variants plus Star Food, Star Fruit, Star Lion, Lantern, Star TP and Star TPJP. Star 77 uses a separate state surface but shares the room-round wager and settlement tables; it is tracked as a separate UI/API adapter family.

### Star TPJP shared jackpot

TPJP accrues 1% of each accepted stake to a shared pool. On settlement, the source checks the hand grade and aggregate stake on the winning main slot, computes a percentage of the pool, and distributes proportional integer shares to qualifying winners. This is a shared liability, not merely a per-user payout. It must have its own pool journal, per-round run record, winner-share records, conservation checks and idempotent finalization. Do not ship the ordinary room-round adapter with TPJP enabled until the shared-pool adapter passes its own concurrent-round and replay tests.

### Slots — Star 777 and Star 777 Pro

The source has `slotGameV1`, a persisted `slot_spin_rounds` history and a two-step spin/stop lifecycle. The spin result, stake, win, odds, detail and settled status must be persisted once. A retry must return the same stored result; stop must settle the stored win once and must never re-roll or recompute the outcome. The Sharika adapter needs a durable settlement intent keyed to the original spin/round ID.

### Star Rocket

The source has two betting positions (slots 0 and 1), a per-position stake ceiling of 100,000 and a per-player per-round combined ceiling of 200,000. Bet uses a caller idempotency key and rejects duplicate occupied positions. Manual cashout is accepted only while the same round is running and before its crash point; reward is floor(stake × current multiplier). Auto cashout uses the configured target and a deterministic round/player/slot key. Finalization marks remaining joined positions lost. Sharika credit must be idempotent and tied to the persisted position state; round transitions and credits need a recoverable state machine.

### Board-match — 9 games

Domino, Jackaroo and Ludo use versioned match commands and legal move/turn checks. No wager/debit/payout path was identified in the recovered source. Preserve free-play. Do not invent coin stakes or route board actions through wallet transactions unless a separate product requirement is explicitly approved.

## Cross-Worker transaction architecture

The Sharika API Worker and recovered game Worker use separate databases. A normal two-step sequence (debit Sharika, then write game state in the game Worker) is not a cross-database atomic transaction. Therefore each wager/settlement must use a durable saga/outbox state machine:

1. Validate the complete game command, session, room membership, round/phase, limits, slot legality and idempotency key before any coin movement.
2. Persist a unique immutable game command/settlement intent in the game database with state `pending_debit` or `pending_credit`, including exact game slug, UID, round/spin/position, request ID, amount, and a canonical payload hash. Unique constraints prevent a second intent for the same logical action.
3. Call the Sharika wallet transaction endpoint with a stable request ID derived from the game, round/spin/position, user and action. Sharika's own transaction unique key and ledger trigger make a repeated call idempotent.
4. After a confirmed debit, mark the intent `debited` and finalize the wager/position record. If the HTTP response is lost, retry the same Sharika request ID and recover the original receipt; never generate a new key.
5. Before a win credit, persist the exact computed result and immutable payout amount as `pending_credit`. Retry the same credit request ID until Sharika returns the stored receipt; then mark the game intent `settled`.
6. A scheduled/reachable reconciler must resume stale pending intents. It must compare game intents to Sharika transaction receipts and ledger rows, flag impossible/missing states, and never guess whether to refund or pay.
7. A refund is a separate idempotent credit intent referencing the original debit and an explicit terminal reason. Never automatically refund merely because a network timeout occurred; first reconcile the debit receipt and game command state.

The game database may temporarily lag the canonical wallet after a timeout, but stable request IDs and reconciliation must make the final state deterministic. No client/browser balance is authoritative.

## Required D1 game-state records

Implement per-family records (or equivalent rigorously constrained tables):

- `hosted_game_commands`: unique (game_slug, auth_uid, command_id), payload hash, room/table, round ID, accepted bet JSON, stake, state, timestamps.
- `hosted_game_wagers`: unique logical wager slot per command; immutable accepted slot and amount.
- `hosted_game_settlements`: unique (game_slug, auth_uid, round_id), persisted result hash/result, gross payout, jackpot share, exact wallet request IDs, state and receipt balances.
- `hosted_game_spins`: unique (game_slug, auth_uid, spin_id), stored RNG result/detail, stake, stored win, state and debit/credit request IDs.
- `hosted_game_positions`: unique (round_id, auth_uid, slot), stake, status, cashout point/reward, debit/cashout request IDs.
- `hosted_game_jackpot_pool`, `hosted_game_jackpot_runs`, `hosted_game_jackpot_shares`: pool journal and immutable round distribution, including integer remainder policy and conservation assertion.
- `hosted_game_reconciliation`: durable retry attempts, last error category, next retry time, and terminal/manual-review state. Never store raw session tokens.

All user/game/room/round foreign keys and state transitions require server-side checks. Add uniqueness and CHECK constraints so impossible state changes fail closed.

## Family rollout and test gates

1. **Board-match free-play:** session-bound identity and room/match access only; test illegal move, wrong turn, stale version, duplicate command and cross-room access. No wallet API.
2. **Room-round excluding TPJP:** implement one representative engine first, then prove shared code against every configured multiplier/slot map. Test bet-phase boundary, invalid slot, per-slot and round ceilings, insufficient balance, duplicate command, concurrent bets, timeout after debit, exact payout, duplicate settlement, no-wager settlement and reconciliation.
3. **Star TPJP:** separate shared-pool ledger, simultaneous round close, proportional-share rounding, repeated settlement, pool conservation and recovery tests.
4. **Star 77:** dedicated 3-slot state/timing surface mapped to shared room-round wager semantics; test round timing and result presentation independently.
5. **Slots:** persisted spin result, timeout after debit, stop replay, duplicate credit, never reroll, and restart recovery.
6. **Star Rocket:** duplicate bet, occupied slot, combined cap, manual cashout at crash boundary, auto cashout concurrency, crash finalization, timeout after debit/credit, replay and recovery.
7. Only after all family gates pass: apply staging migrations, configure secrets, deploy staging Workers, test on Android devices, and obtain explicit approval before any game is enabled/published.

## Current state

The current Worker deliberately validates the Sharika session and then returns 503 for protected engine API paths. This is intentional until the relevant adapter and its recovery tests are complete. Existing source audit and wallet transaction API do not yet constitute a playable Sharika Coin integration.

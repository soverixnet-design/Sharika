# 37 Hosted Games — Engine Settlement Audit

Branch: `work/37-hosted-games-secure-integration`  
Audited source: `cloudflare/hosted-games-recovered/worker.snapshot.js`  
Audit date: 2026-12-17

## Purpose

Record the existing game-engine transaction semantics before replacing the recovered site's demo VCOIN wallet with Sharika Coins. This is a source audit only. It does not enable games, apply migrations, configure secrets, or deploy a Worker.

## Findings by engine family

### Room-round family (24 games, including Star 77's shared round/wager settlement)

The existing bet endpoint validates a round identifier, bet slots, per-slot amount ceiling, total round ceiling, and an idempotent command ID. It debits the demo wallet before inserting the command and wager rows. A replay returns the saved wager result and does not debit again.

At settlement, the engine reads persisted wagers and the round result, computes winning slots using game-specific rules and multipliers, then credits the payout. It stores one settlement row per player/game/round and records the resulting balance. The settlement path is separate from bet acceptance; it credits payout, not the net amount, because stake was already debited.

Special case: Star TPJP contributes 1% of accepted stakes to a shared jackpot pool. Jackpot eligibility depends on the round's hand and aggregate stake on the winning main slot; the pool is reduced and a proportional share is credited to eligible players. This shared pool must not be translated into ordinary per-user credits without a separate atomic, auditable pool ledger.

Star 77 uses the same room-round wager and settlement tables but has a dedicated state presentation and round timing. It must retain its own UI/state adapter while sharing the validated room-round transaction primitives.

### Slot family (2 games: Star 777 and Star 777 Pro)

Each spin validates amount and an idempotency key, generates the result once, debits the stake, and stores a pending spin row containing bet, win, odds, result details, and post-debit balance. The separate stop action settles the pending spin exactly once and credits the stored win. The result must not be recalculated during settlement. The Sharika adapter therefore needs a durable pending-spin record and a single idempotent credit keyed by the original round ID.

### Star Rocket

The bet action validates round, slot, amount, per-round limit, and idempotency key; it debits the stake and persists a position. Manual cashout validates that the round is still running and below the crash point, then marks the position cashed and credits the calculated reward. Automatic cashout runs during round processing and uses a deterministic key per round/player/slot. Remaining joined positions become losses when the round finalizes.

The Sharika implementation must make the position transition and wallet credit atomic or recoverable under retries. A retry must never credit twice, and a crash/finalize retry must not leave a cashed position unpaid or pay a lost position.

### Board-match family (9 games: Domino, Jackaroo, Ludo)

The inspected board-match command path is state/version based: it validates whose turn it is, applies a legal move, increments the match version, and persists an idempotent command response. The inspected match engine is not wired to a wager/debit/payout flow. Preserve the original free-play match behavior; do not invent coin stakes or payouts.

## Required adapter invariants

1. Sharika's server-validated game session is the only identity source. Never use the legacy demo launch code, demo player, or VCOIN wallet as fallback.
2. Debit only after all game-specific validation succeeds; the debit and persisted game command/position must be atomic or have a recoverable idempotency record.
3. Persist the original result and settlement intent before crediting. Never recompute random outcomes on a retry.
4. Use a stable unique request ID derived from game slug, round/spin/match, player, and action. Replays return the original result and balance-after value.
5. Credit only a previously accepted pending settlement, exactly once. Enforce per-game, per-round, per-player ownership in storage.
6. Keep the immutable Sharika wallet ledger as the financial source of truth. Game-local tables may store game state and settlement references, not a shadow coin balance.
7. Treat Star TPJP jackpot pool contributions, payouts, and pool remainder as a separately reconciled shared liability with an auditable ledger.
8. Do not publish or enable any of the 37 games until each adapter family passes duplicate-request, insufficient-balance, concurrent-request, round-boundary, retry-after-timeout, and reconciliation tests.

## Current status

- Secure launch/session gateway and Sharika wallet transaction API are present in the PR.
- Family route mapping and gateway tests cover all 37 slugs.
- No complete game-family transaction adapter is certified by this audit.
- No wallet migration has been applied and no live Worker has been deployed.
- All 37 games must remain disabled and unpublished until implementation and staging QA are complete.

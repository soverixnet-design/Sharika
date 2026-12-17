# Star TPJP — jackpot rules and liability ledger

## Source behavior preserved

The recovered Star TPJP room-round engine uses three main slots with a 27-second round, 20-second betting window, and 23-second reveal/settlement boundary. Each accepted bet command contributes `floor(stake × 1%)` to the shared jackpot pool. The jackpot event is eligible only when the Teen Patti result hand category is 6 (three of a kind) and aggregate stake on the winning main slot reaches a configured grade.

Default grades and pool percentages recovered from the original source:

| Winning main-slot total | Pool percentage |
|---:|---:|
| 10,001 | 10% |
| 100,000 | 30% |
| 1,000,000 | 50% |

The highest qualifying grade is selected. The distributable amount is floored from the pool percentage. It is then split proportionally to each player's stake on the winning main slot, flooring each player's share independently. Any rounding remainder remains in the pool. A no-event round leaves the pool unchanged.

## Added source work

- `sharika-tpjp-jackpot.mjs` ports the contribution and proportional distribution rules as pure functions.
- It validates pool, hand, main slot, grade configuration and every persisted bet.
- It aggregates each player's winning-main-slot stake, preserves per-player floor rounding, and uses BigInt for exact integer proportional-share arithmetic.
- `sharika-tpjp-jackpot-schema.draft.sql` defines:
  - a shared pool state row,
  - append-only pool contribution/reserve ledger,
  - per-command contribution records linked to the room-round command,
  - one immutable result/pool snapshot per round,
  - per-player jackpot claims with idempotent wallet-intent and receipt references.
- Schema triggers prevent edits to pool-ledger entries, round financial snapshots, claim amounts, wallet intent IDs and receipts.
- Node tests cover each tier, contribution rounding, multiple bets per player, proportional-share flooring, non-winners, no-event rounds, malformed inputs and pool conservation.
- Isolated SQLite schema validation is added to the hosted-game wallet CI workflow.

## Financial design constraints

The 1% contribution is part of the already-debited bet stake; it must not cause a second player debit. It is recorded as a liability subledger entry only after the corresponding Sharika wallet debit intent has completed. Jackpot reserve is moved from available pool to immutable per-player claims exactly once per round. Each winner's claim must be credited through that winner's validated Sharika game session and the durable wallet saga, using a stable request ID. A missing response must replay the same intent, never create another credit.

The pool and claims are accounting records, not a shadow coin wallet. The Sharika wallet ledger remains the only user-balance source of truth. Pool contributions, pool reserves and paid claims must reconcile exactly; any amount not distributed because of per-player floor rounding remains in the pool.

## Not yet integrated or deployed

- The pure rules module and draft ledger schema are added to the PR, but the TPJP bet/settlement HTTP handler is not yet connected to these tables.
- No TPJP contribution or jackpot payout has been recorded in Sharika or any game database.
- The draft schema has not been applied to staging or production D1.
- TPJP remains excluded from the shared room-round API and must remain disabled/unpublished until the contribution writer, one-run-per-round reservation, per-user claim processor, retry/reconciliation worker and concurrent settlement tests are implemented.

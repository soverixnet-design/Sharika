# Sharika room-round rules module

Status: pure game-rule and validation module plus a draft persistence schema. Not wired to public Worker routes yet.

## Scope

The module ports the original room-round configuration and result/payout rules for 24 recovered non-jackpot room-round games:

- Star 77, Star TP, Lantern, Star Food, Star Fruit, Star Lion.
- Star Monkey 1–3, Star Football 1–3, Star Racing 1–3, Star Forest 1–3.
- Star Royal 1–3 and Star Orbit 1–3.

Star TPJP is deliberately excluded until its shared jackpot pool, contribution and payout liability are implemented in a separate auditable ledger. Slot, Rocket and Board Match engines are not part of this module.

## Implemented

- Original slot counts, multipliers, result counts and round/reveal/settlement durations.
- Round phase calculation.
- Teen Patti deterministic deal evaluator from a persisted seed, including tie/winner slots and card display data.
- Weighted result selection helper for non-roulette families and roulette number selection.
- Original special winning-slot rules for Monkey combos, Forest bonus, Lion presentation, roulette color/dozen/even-odd, and other families.
- Strict bet slot/amount validation, total round cap, and duplicate-slot aggregation.
- Integer payout calculation using the original per-slot multiplier table.
- Draft D1 schema for immutable round results, idempotent command state and settlement receipts; no local wallet balance columns.

## Safety boundary / remaining work

- No API route calls this module yet.
- No Sharika Coins have moved.
- Draft schema is not applied to any D1.
- No game is enabled or published.
- The next implementation step is a room-round command handler that persists the command and debit intent before calling Sharika Wallet, then persists the exact round result and payout intent before crediting. Retries must reuse the exact request IDs and stored result.
- TPJP remains excluded until its jackpot pool and shares can be reconciled independently.
- Do not enable or deploy this code until the handler, reconciler, concurrency, insufficient-balance, retry, round-boundary and device QA tests pass.

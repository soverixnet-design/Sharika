# 37 Hosted Games — Slot Adapter Foundation

Branch: `work/37-hosted-games-secure-integration`  
Source audited: `cloudflare/hosted-games-recovered/worker.snapshot.js`  
Date: 2026-12-17

## Implemented

- Added a pure rules module for Star 777 and Star 777 Pro.
- Preserved the original 777 center-row and bonus-reel multiplier calculation.
- Preserved the Pro five-payline evaluator, including the original two-symbol wild case.
- Preserved the original rounded payout calculation: `floor(bet * odds + 0.5)`.
- Added strict bet and idempotency-key validation.
- Added a draft spin ledger schema that stores the original result, exact win, debit intent reference, credit intent reference, and receipts. It contains no local wallet balance.
- Added deterministic rule tests and an isolated SQLite schema check.

## Required transaction lifecycle

1. Validate the Sharika session, game slug, amount, and idempotency key.
2. Generate the original game result exactly once.
3. Persist the spin and immutable result with a pending debit intent.
4. Execute the debit using the durable wallet saga and the same request ID on retries.
5. Mark the spin as pending stop only after the debit receipt is saved.
6. On stop, create a single credit intent from the stored win; never rerun the random evaluator.
7. Save the exact wallet receipt and mark settled. A repeated stop returns the saved spin and receipt.

## Not yet complete

The pure evaluator and schema are foundations only. The protected slot HTTP routes are not yet wired to Sharika sessions or the wallet saga. No migration is applied, no wallet transaction occurs, and both slot games remain disabled. The next implementation step is the route/command handler plus recovery tests for concurrent spins, insufficient balance, timeout after debit, repeated stop, and exact receipt replay.

Star Rocket and Star TPJP remain separate families; neither is enabled by this work.

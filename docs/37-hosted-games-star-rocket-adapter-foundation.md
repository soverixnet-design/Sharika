# 37 Hosted Games — Star Rocket Adapter Foundation

Date: 2026-12-17. Branch: `work/37-hosted-games-secure-integration`.

## Recovered rules implemented as pure functions

- Round rate is 0.06.
- Multiplier is `floor(exp(rate * elapsed_ms / 1000) * 100) / 100`.
- Manual cashout is allowed only during the running phase and strictly below the crash point.
- Cashout reward is `floor(stake * multiplier)`.
- Auto cashout triggers when the multiplier reaches the selected target, provided the target is below the crash point; payout is `floor(stake * target)`.
- Per-position stake ceiling is 100,000; total stake per player per round is 200,000.
- The recovered source's two position slots and 1.01–1,000,000 auto-target setting range are represented.

## Draft persistence

Added a position/round schema draft. Position rows bind to the Sharika UID, room, table and durable wallet saga intent IDs. It stores cashout state and receipts, but no local coin balance. Unique constraints prevent duplicate player slot and duplicate request hashes.

## Not yet complete

The pure rules and schema are not a live engine adapter. Protected Rocket routes still require session-bound command handling, durable debit/credit saga wiring, atomic state transitions, and recovery/reconciliation tests for manual/automatic cashout and round finalization. The existing legacy Rocket routes use demo VCOIN and must not be used for Sharika sessions. No schema is applied, no wallet movement occurs, and Star Rocket remains disabled.

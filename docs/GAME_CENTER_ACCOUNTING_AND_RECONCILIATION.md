# Sharika Game Center — Accounting and Reconciliation Register

Status: canonical accounting policy for hosted Game Center integration. This is a specification and evidence template, not a live financial report.

## Authority

- Coins balance authority: Sharika Cloudflare D1 database `sharika-production` in production and `sharika-staging` during staging QA.
- Balance field: `sharika_users.coins`.
- Immutable transaction journal: `sharika_wallet_ledger`.
- Identity must be resolved from a verified Firebase ID token to canonical `auth_uid`.
- Provider/game D1 stores sessions, game rounds and durable transaction intents. It must not be used as a parallel Coins balance.
- Supabase and provider-side VCOIN/demo balances are not the Sharika Coins authority.

## Accounting event rules

| Event | Wallet delta | Required journal reason | Rule |
|---|---:|---|---|
| Accepted bet | Negative stake | `game_bet` | One debit per unique session/round/request key; reject insufficient balance. |
| Win payout | Positive verified payout | `game_win` | Server-authoritative final result; same user, game, session and round. |
| Loss | 0 additional | No second debit | The stake debit is the loss cost; do not debit again. |
| Refund / void | Positive compensating amount | `game_refund` | Must reference original debit; never use generic win credit. |

## Mandatory invariants

1. A wallet balance update and its ledger row commit atomically in Sharika D1.
2. Every movement has a unique, stable idempotency/request identifier.
3. Replaying the same request returns the original committed result without another balance change.
4. A request ID reused with a different user, game, session, round, action or amount is rejected.
5. Refunds must reference an existing original debit for the same user, game, session and round.
6. Cumulative refunds cannot exceed the original debit amount.
7. Refund is its own ledger event with reason `game_refund`; generic `game_win` credit is not an acceptable substitute.
8. The browser never supplies the authoritative user ID, balance, stake result or payout.
9. Provider-side intent reconciliation may retry delivery, but may never create a second wallet movement.
10. A timeout alone is not proof that a wager should be refunded; the authoritative round state must establish that the wager was accepted and the round is void/unsettleable.

## Reconciliation equations

For one account and a selected time window:

`expected_closing_balance = opening_balance + SUM(ledger.delta)`

For each hosted game round:

`net_wallet_effect = -accepted_stake + verified_payout + verified_refund`

The round's ledger rows must reconcile exactly to the canonical balance change. A loss has zero payout and zero refund. A fully refunded void round has refund equal to the original debit, not more.

Provider intents and Sharika ledger rows must be reconciled by stable transaction/request IDs. An intent marked pending or failed is not evidence that the wallet was or was not mutated; query the canonical ledger before retrying.

## Required evidence for every QA transaction

Record in a dated QA report under `docs/qa/`:

- Canonical branch commit SHA and source file paths.
- Staging Worker name and deployed version ID (if a Worker was actually deployed).
- Staging D1 migration filename and confirmation it was applied (if applicable).
- Synthetic test account reference only; never record a real user's name, email, phone, Firebase token or private identifier.
- Game slug, session reference, round reference and request/idempotency ID.
- Event type, amount, expected delta, observed delta and returned balance.
- Matching `sharika_wallet_ledger` row ID and reason.
- Duplicate retry result, refund original-debit reference, cumulative refund total and over-refund rejection result.
- Before/after balance and reconciliation equation.
- Test command, workflow URL, actual pass/fail result and timestamp.
- Rollback steps and any unresolved discrepancy.

Do not store secrets, API tokens, raw credentials, full user profiles or production user balances in Git. For staging test evidence, use synthetic accounts and non-sensitive test identifiers.

## Current status (2026-12-18)

- The canonical D1 wallet and ledger remain the sole Coins authority.
- Seven-game D1 trigger-level debit/win-credit proof is recorded in `docs/qa/20261218_hosted_game_wallet_staging_proof.md`.
- Deployed Worker-to-wallet E2E passed for all seven hosted games in workflow run `50183131349` using synthetic one-time launch-ticket fixtures. Six room-round games each completed a 100-Coin debit, exact duplicate replay after the betting window closed, server-result settlement and win credit; Star 777 Pro completed a slot spin, duplicate Idempotency-Key replay, debit and win credit. Direct read-back from Sharika staging D1 and provider staging D1 reconciled all transaction rows, canonical ledger rows, completed intents and settlement rows. Exact round IDs, ledger IDs, transaction IDs and balances are in `docs/qa/20261218_hosted_game_wallet_staging_proof.md`.
- Deployed Worker version: `55cc1df9-0acb-4cbb-ba1e-ec9e2519df0c`. Hosted-game source/session/adapter tests in the same workflow: 51 passed, 0 failed.
- These E2E tests used synthetic launch-ticket fixtures. Firebase ID-token issuance, Android login/balance/presence and the distinct refund operation remain untested.
- An original-debit-linked refund operation remains a required gap. Do not mark refund acceptance until its own operation and ledger evidence exist.
- Earlier read-only staging audit observed zero hosted-game sessions/transactions/intents in the inspected tables at that time. This is historical, not a current financial balance report.
- No production coin balance or production ledger was changed by the repository consolidation or staging E2E.
- The seven deployed Worker-to-wallet game paths have staging E2E evidence. Do not mark production release-ready until Firebase-authenticated Android login/balance/presence, original-debit-linked refund, and explicit production approval are complete.

# Sharika Game Center — Single Source of Truth

**Canonical repository:** https://github.com/soverixnet-design/Sharika  
**Canonical working branch:** `staging/real-wallet-presence-20261218`  
**Branch URL:** https://github.com/soverixnet-design/Sharika/tree/staging/real-wallet-presence-20261218

This document is the control index for all future Sharika Game Center provider, game integration, wallet, refund, Android presence, QA, release, and reconciliation work.

## Non-negotiable working rule

All future source changes and project documentation for this work must be committed to this repository and this branch only. Do not start parallel branches, repositories, forks, or detached source archives for the same scope. Existing branches and open PRs are historical inputs only; they are not independent sources of truth. If a change must be tested separately, use a clearly named directory and configuration inside this branch, while keeping production isolated.

Do not deploy, migrate production data, change public routing, or enable production games without explicit approval.

## Canonical wallet and accounting authority

- Production Coins database: Cloudflare D1 `sharika-production`.
- Production API Worker: `sharika-api-production`.
- Canonical balance: `sharika_users.coins`.
- Canonical ledger: `sharika_wallet_ledger`.
- Identity: verified Firebase ID token resolved to canonical `auth_uid`.
- Supabase is not the Coins authority.
- Provider D1 stores game state, sessions, and durable transaction intents only. It must not become a second Coins balance.
- All accounting evidence must reference transaction IDs and ledger rows. Never commit secrets, tokens, private keys, personal data, or raw user balances to Git.

## Game scope

The initial hosted-game wallet integration scope is:
- Food: `star-food`
- Light: `lantern`
- Fruit: `star-fruit`
- TP: `star-tp`
- TPJP: `star-tpjp`
- Lion: `star-lion`
- 777 Pro: `star-777-pro`

Star Box remains non-playable / SOON until separately approved.

## Canonical source locations in this repository

- Cloudflare API and session source: `cloudflare/src/`
- Recovered game/provider integration source: `cloudflare/hosted-games-recovered/`
- Hosted Game Center source: `hosted-game-center/`
- Backend source: `backend/`
- Android staging source: `android-staging/`
- Existing game/wallet migration reference: `cloudflare/migrations/0007_original_games.sql`
- Wallet/session contract and audit: `docs/37-hosted-games-wallet-api-contract.md`
- Wallet reconciliation monitor design: `docs/37-hosted-game-wallet-reconciliation.md`
- Wallet saga primitives: `docs/37-hosted-game-wallet-saga-primitives.md`
- Consolidation history and outstanding branch audit: `docs/GAME_CENTER_CONSOLIDATION_LOG.md`
- Canonical accounting and reconciliation register: `docs/GAME_CENTER_ACCOUNTING_AND_RECONCILIATION.md`
- Secure hosted-game architecture: `docs/37-hosted-games-secure-integration.md`
- Worker routing/source-of-truth decision: `docs/37-hosted-games-worker-source-of-truth.md`
- Deployed source audit: `docs/37-hosted-games-deployed-source-audit.md`
- Staging rollout checklist: `docs/37-hosted-games-staging-rollout-checklist.md`
- Android session bridge specification: `docs/37-hosted-games-android-bridge.md`
- Canonical non-deploying QA workflow: `.github/workflows/game-center-canonical-qa.yml`
- Isolated hosted Worker staging deploy and E2E workflow: `.github/workflows/game-center-hosted-worker-staging-deploy.yml`
- Staging Worker-to-wallet E2E runner: `cloudflare/hosted-games-recovered/qa/run-wallet-e2e.mjs`
- Seven-game D1 wallet proof plus deployed Star Food Worker-to-wallet E2E evidence: `docs/qa/20261218_hosted_game_wallet_staging_proof.md`
- Wallet reconciliation design: `docs/37-hosted-game-wallet-reconciliation.md`
- Wallet saga primitives: `docs/37-hosted-game-wallet-saga-primitives.md`
- Superseded Supabase cutover note: `docs/SUPABASE_WALLET_GAME_PRESENCE_CUTOVER.md`
- Source audit: `docs/SHARIKA_COIN_WALLET_SOURCE_AUDIT.md`

Keep new design decisions, migration plans, QA results, release checklists, and reconciliation reports under `docs/`. Keep executable code in the corresponding source directories above. Update this index whenever a canonical path, resource, contract, or release gate changes.

## Cloudflare resources — inventory, not permission to deploy

Staging Workers:
- `star-games-recovered-site`
- `sharika-api-staging`
- `star-games-wallet-staging`

Staging Sharika D1: `sharika-staging`  
Provider/game-state D1: `sentosa-games-core-staging`

Production resources:
- Worker: `sharika-api-production`
- D1: `sharika-production`

Live Worker bundles and D1 state are runtime resources, not substitutes for version-controlled source. Any source recovered from a deployed bundle must be saved and reviewed in this repository before it is treated as maintained source. Do not place credentials or secrets in this document.

## Transaction contract required before staging acceptance

1. Debit: authenticated user, game, session, round, amount, and idempotency key.
2. Win credit: server-authoritative result, tied to the same user/game/session/round, with idempotency.
3. Loss: no second debit or synthetic transaction.
4. Refund: distinct operation tied to the original debit; cumulative refund cannot exceed the original debit; duplicate refund is rejected/idempotently acknowledged; ledger reason is `game_refund`.
5. All canonical balance mutations and corresponding ledger entries must be atomic in Sharika D1.
6. Provider-side durable intents must be recoverable and reconciled without creating duplicate money movement.
7. Generic credit must never be used as a substitute for refund.

## Current staging evidence (2026-12-17)

- The isolated `star-games-wallet-staging` Worker is deployed from this branch and uses the private `SHARIKA_API` service binding to `sharika-api-staging`.
- `star-games-wallet-staging` deployed version `ddee6b7b-4fb1-48cf-b31d-799a650cd256` passed a Worker-to-wallet E2E for `star-food`: launch redemption HTTP 201, bet debit 100 Coins, duplicate replay without a second debit, game settlement payout 500 Coins, final balance 10,400.
- Database read-back confirmed two `sharika_hosted_game_transactions` rows, two canonical `sharika_wallet_ledger` rows, two completed provider intents and a matching settlement row. Detailed IDs are in the staging proof report.
- Canonical source/unit QA passed: 68 tests, zero failures.
- Test launch ticket was a synthetic staging fixture. Firebase ID-token issuance and Android login were not part of this test.
- No production Worker, production D1, DNS, public route or real user balance was changed.

## Required staging release gates

- No production Worker, production D1, DNS, public route, or production game flag changes before explicit approval.
- Apply and test migrations only on staging first.
- Demonstrate a Firebase-authenticated launch/session. A synthetic one-time launch-ticket fixture proves the downstream Worker-to-wallet path but does not replace Firebase ID-token issuance testing.
- Verify debit, win credit, loss, refund, duplicate request rejection, over-refund rejection, and interrupted-request recovery.
- Inspect before/after `sharika_users.coins` and matching `sharika_wallet_ledger` rows.
- Deployed Worker-to-wallet E2E is proven for `star-food` only. Verify all seven games individually, including `star-777-pro` slot spin/payout.
- Verify Android real-wallet display and Firebase-authenticated online presence.
- Record exact commit, Worker version, D1 migration, test account identifier (non-sensitive test ID only), transaction IDs, results, and rollback procedure in a dated QA report.
- No release is complete until evidence is recorded here and the production change is separately approved.

## Current known gaps (2026-12-18)

- The original private proprietary game-engine repository URL has not been located.
- The public Game Center catalogue states that the original eight proprietary engines and private licensing backend are not in that public repository.
- Current staging API source has session validation and debit/credit handling, but a complete distinct original-debit-linked refund flow still needs implementation and verification.
- Existing runtime D1 checks showed no hosted-game session or transaction evidence in the checked staging tables at the time of audit.
- Android legacy presence code uses a Supabase Edge endpoint/token, while the Cloudflare presence endpoint requires Firebase authentication. A correct native/WebView Firebase bridge must be verified before changing the client.
- A deployed staging Worker-to-wallet E2E passed for Star Food using a synthetic launch-ticket fixture; Firebase ID-token issuance, Android E2E, the other six game routes' deployed E2E, refund, production deployment and APK release are not claimed.

## Change log

- 2026-12-18: Established this repository and branch as the sole maintained source and documentation location for the Game Center integration scope.
- 2026-12-18: Consolidated wallet API, reconciliation, saga, secure architecture, Worker source-of-truth, deployed-source audit, staging rollout and Android bridge documents.
- 2026-12-18: Executed and recorded a synthetic staging D1 debit-plus-win-credit proof for all seven hosted-game slugs; 14 canonical wallet ledger rows reconcile to the test account balance. This is D1 trigger-level proof, not Worker/client E2E.
- 2026-12-18: Canonical QA workflow run 50175239977 passed: 65 hosted-game tests, zero failures, including six room-round slug registration and Star 777 Pro slot adapter coverage.
- 2026-12-17: Deployed the isolated staging game Worker with private Sharika API service binding; staging Worker-to-wallet E2E passed for Star Food with debit, duplicate replay, settlement, win credit and database read-back. Canonical source/unit QA passed 68 tests, zero failures. See the dated staging proof report for exact IDs and limitations.
- 2026-12-18: Added the accounting/reconciliation register and non-deploying QA workflow; canonical QA workflow run 50174418078 completed successfully.

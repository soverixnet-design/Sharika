# Game Center consolidation log

Date: 2026-12-18

## Canonical destination

- Repository: https://github.com/soverixnet-design/Sharika
- Branch: `staging/real-wallet-presence-20261218`
- Control index: `docs/GAME_CENTER_SINGLE_SOURCE_OF_TRUTH.md`

All future source, documentation, QA evidence, migration plans and accounting reconciliation for this Game Center integration must be committed to that branch. No production deployment, D1 production migration, DNS change or public routing change is authorized by this consolidation.

## Imported into the canonical branch

### Wallet design and accounting documentation

Copied from `work/37-hosted-games-secure-integration` after confirming the corresponding files were absent on the canonical branch:

- `docs/37-hosted-games-wallet-api-contract.md`
- `docs/37-hosted-game-wallet-reconciliation.md`
- `docs/37-hosted-game-wallet-saga-primitives.md`

These documents are implementation/design references, not proof that every described endpoint or refund workflow is deployed.

### QA4 safety fixes

Reviewed the differences from `staging/wallet-presence-repair-qa4-20261218` and selectively carried over:

- `android-staging/app/src/main/java/com/soverixnet/sharika/HostedGameSessionBridge.java`: verify the HttpOnly game-session cookie is retained and accepted by the Worker before loading the game document.
- `cloudflare/hosted-games-recovered/worker.sharika-staging.js`: unknown `/api/*` requests fail closed with 503 rather than falling through to legacy demo/VCOIN APIs.
- `cloudflare/hosted-games-recovered/sharika-star77-api.test.mjs`: add a Star 77 session-boundary and server-settled-balance projection regression test.

The canonical `sharika-session-client.mjs` was deliberately kept: it accepts both supported `room` and `center` modes. The older QA4 version only accepted `room` and would have regressed the already committed center-mode fix.

## Branch and pull-request handling

These are historical source branches or review records, not additional canonical work locations:

- PR #259 — `work/37-hosted-games-secure-integration` to `main`: draft and not mergeable in the observed GitHub state; it is substantially diverged from the canonical branch. Three wallet design documents were copied, and selected code already present in canonical was compared. Do not merge this PR wholesale.
- PR #268 and #267 — both point to `staging/wallet-presence-repair-qa4-20261218` and target the older `staging/star-games-wallet-20261217` branch. Selected fail-closed/session-cookie changes were carried over. Do not merge either PR wholesale without reviewing the remaining diff against the canonical branch.
- PR #262 — `release/hosted-game-center-mainline` to `main`: historical draft release branch; no blanket merge or deployment.
- PR #263 — board-game matchmaking/invite staging work: separate feature chain. It remains to be audited and selectively consolidated if it is still in the active scope; it is not silently merged into wallet code.

Do not delete historical branches or close PRs as part of this source consolidation. They remain audit references until their remaining changes have been reviewed and the canonical replacement is verified.

## QA automation

Added `.github/workflows/game-center-canonical-qa.yml`. It is scoped to the canonical branch and relevant file paths. It runs JavaScript syntax checks and hosted-game unit tests only; it does not deploy Workers, apply migrations, alter D1, or publish games.

A workflow file being committed does not mean the tests have passed. Record the actual Actions run and result before marking QA complete.

## Production safety and accounting

- Canonical Coins remain in Sharika D1: `sharika_users.coins` and `sharika_wallet_ledger`.
- Provider D1 is game/session/intent state only; it is not a second coin wallet.
- Refund must be a distinct, original-debit-linked, idempotent compensating transaction with a cumulative refund cap. Generic credit is not a refund.
- No production balance, production ledger, production Worker, public domain route, or game enablement was changed by this consolidation.

## Remaining consolidation checklist

- [ ] Audit the remaining changed files in PR #259 and selectively move only required, compatible source into the canonical branch.
- [ ] Audit the remaining QA4 changes in PR #267/#268; keep only verified changes that do not regress canonical code.
- [ ] Audit PR #262/release branch for any still-required assets or source before treating it as historical only.
- [ ] Decide whether PR #263 matchmaking/invites remains in scope, then move its reviewed source/docs into this branch without merging its old base branch.
- [ ] Run the new canonical QA workflow and record the actual result.
- [ ] Complete authenticated staging E2E for session, debit, win credit, loss, refund, duplicate rejection and over-refund rejection.
- [ ] Verify all seven wallet-enabled games and Android real-wallet/presence behavior.
- [ ] Only after staging evidence and separate explicit approval, plan production rollout.

## Change record

- 2026-12-18: Wallet contract, reconciliation and saga docs copied to canonical branch.
- 2026-12-18: QA4 HttpOnly-cookie verification and fail-closed unknown API behavior copied to canonical branch; Star 77 adapter regression test added.
- 2026-12-18: Non-deploying canonical QA workflow added.


## Additional documentation consolidated

The following architecture and rollout references were copied from the historical hosted-game integration branch into this canonical repository/branch:

- `docs/37-hosted-games-secure-integration.md`
- `docs/37-hosted-games-worker-source-of-truth.md`
- `docs/37-hosted-games-deployed-source-audit.md`
- `docs/37-hosted-games-staging-rollout-checklist.md`
- `docs/37-hosted-games-android-bridge.md`

Created `docs/GAME_CENTER_ACCOUNTING_AND_RECONCILIATION.md` as the canonical accounting policy/evidence template. It defines debit, win credit, loss, refund, ledger invariants, reconciliation equations and the minimum QA evidence required. It does not contain real user balances or credentials.

## Canonical QA result

The new non-deploying workflow completed successfully:

- Workflow: Game Center canonical staging QA
- Run: https://github.com/soverixnet-design/Sharika/actions/runs/50174418078
- Job: `source-and-unit-qa`
- Result: success
- Verified steps: JavaScript syntax checks and the selected hosted-game unit test suite.
- This is source/unit QA only. It is not Android compilation, live staging E2E, wallet accounting acceptance, or production release.


## Seven-game staging wallet transaction proof (2026-12-18)

Executed a synthetic D1-only staging transaction test for all seven wallet-enabled games. Each test game recorded a 100-Coin debit and a 175-Coin win credit through the canonical `sharika_hosted_game_transactions` table and its D1 wallet/ledger triggers.

- Staging D1: `sharika-staging` (`b2c62252-12a5-4740-90c7-01a536d9a39a`).
- Synthetic test account: `qa_hosted_wallet_20261218_01`, public test number `88990001`.
- 14 transaction rows and 14 ledger rows were verified.
- Ledger reasons: 7 `game_bet`, 7 `game_win`.
- Total debit 700, win credit 1,225, net +525.
- Test balance reconciled from 10,000 to 10,525.
- Fourteen duplicate request attempts were ignored with zero rows written.

Detailed row IDs and test boundaries: `docs/qa/20261218_hosted_game_wallet_staging_proof.md`.

Important boundary: this was a direct staging D1 trigger-level proof using synthetic user/session fixtures. It was not a deployed Worker HTTP request, Firebase launch-ticket redemption, real game UI wager, Android E2E, or proof that the Worker-to-Worker secret configuration is functioning. Refund remains an open implementation gap. No production resource or real user balance was changed.


## Adapter source QA result

Added source regression tests for all six room-round wallet game registrations and the authenticated Star 777 Pro slot route. Updated the canonical non-deploying QA workflow to execute room-round and slot adapter tests.

- Workflow run: https://github.com/soverixnet-design/Sharika/actions/runs/50175239977
- Result: success
- Tests: 65 passed, 0 failed
- JavaScript syntax checks: passed

This is unit/source QA. It does not claim a live authenticated Worker-to-Worker E2E or Android E2E.


## Deployed Star Food Worker-to-wallet E2E (2026-12-17 UTC)

Workflow: https://github.com/soverixnet-design/Sharika/actions/runs/50179624827  
Deployed Worker version: `ddee6b7b-4fb1-48cf-b31d-799a650cd256`  
Canonical unit QA: https://github.com/soverixnet-design/Sharika/actions/runs/50179624900

The isolated `star-games-wallet-staging` Worker was deployed from the canonical branch. Its private `SHARIKA_API` service binding targets `sharika-api-staging`. A shared staging-only `HOSTED_GAME_REDEEM_SECRET` was rotated on those two Workers by the guarded deploy workflow.

A synthetic one-time launch-ticket fixture was used to start the downstream E2E. This deliberately does not claim Firebase ID-token issuance. From the deployed redemption route onward, the Worker flow passed:
- Launch redemption: HTTP 201 and provider session persisted.
- Food bet: HTTP 200; debit 100 Coins; canonical balance 10,000 -> 9,900.
- Exact duplicate bet replay: HTTP 200, `replayed=true`, no second debit.
- Game engine settlement: round `54471176`, stake 100, payout 500, net +400.
- Win credit: canonical balance 9,900 -> 10,400.
- Direct read-back from Sharika staging D1 and provider D1 confirmed 2 transaction rows, 2 ledger rows, 2 completed provider intents and a matching settlement record.
- Session revoked after verification; synthetic account and financial audit rows retained.

Test account `qa-hosted-e2e-20261218-ff298da88268`, public test number `90242576`. Ledger rows `152749` (`game_bet`, -100) and `152750` (`game_win`, +500). Exact transaction and intent IDs are in `docs/qa/20261218_hosted_game_wallet_staging_proof.md`.

Source defects discovered and fixed by this live test:
- Public workers.dev fetch in the wallet client was replaced by the private `SHARIKA_API` service binding.
- Bet handler local variable `request` shadowed the incoming Request and caused JSON parsing to fail; renamed to `walletRequestId`.
- Completed debit replay now returns the original receipt.
- Service binding and idempotent replay regression tests added.

Canonical source/unit QA passed: 68 tests, 0 failures. The workflow deploys only the isolated staging game Worker and does not apply production migrations or change DNS.

Boundaries: this deployed E2E covers `star-food` only and uses a synthetic launch-ticket fixture. Firebase token issuance, Android login/balance/presence, the other six game routes' deployed E2E, and distinct original-debit-linked refund remain release gates. Production resources and real user balances were untouched.


## Expanded deployed E2E — all seven hosted games (2026-12-17 UTC)

This section supersedes the earlier Star Food-only staging status above.

- Workflow: https://github.com/soverixnet-design/Sharika/actions/runs/50183131349 — **success**.
- Branch commit: `386ea1b886298209dfd39595b2ce0e4e3962a112`.
- Deployed Worker version: `55cc1df9-0acb-4cbb-ba1e-ec9e2519df0c`.
- The workflow's 51 hosted-game source/session/adapter tests passed with 0 failures.
- A readiness probe verified that `sharika-api-staging` accepted the just-written `HOSTED_GAME_REDEEM_SECRET` before any E2E launch was attempted.
- Deployed E2E passed for all six room-round games: `star-food`, `lantern`, `star-fruit`, `star-tp`, `star-tpjp`, `star-lion`. Each ran launch redemption, 100-Coin debit, duplicate replay after the betting window closed, server-result settlement, win credit, and direct read-back of canonical Sharika transactions/ledger plus provider intents/settlement.
- Deployed E2E passed for `star-777-pro`: one 100-Coin debit, duplicate Idempotency-Key replay without a second debit, 60-Coin win credit, spin status settled, canonical ledger read-back and final balance 9,960.
- Full account IDs, round IDs, transaction IDs, ledger IDs, provider intent states and reconciliation values are in `docs/qa/20261218_hosted_game_wallet_staging_proof.md`.

Additional fixes included:
- Idempotency lookup now occurs before the room-round betting-phase check, preserving the original receipt on retry after the bet window closes.
- Historical round result generation now uses a D1 batch, avoiding repeated sequential queries during state polls.
- Slot spin proof query now orders by `created_at,round_id`, matching the actual provider table schema.
- The staging workflow waits for API secret propagation before testing the private service binding.

Remaining release gates:
- Synthetic launch-ticket fixtures were used; Firebase ID-token issuance and real Android login were not tested.
- Android displayed balance and online presence E2E remain untested.
- Distinct original-debit-linked `game_refund` operation remains unimplemented/unverified.
- No production Worker, production D1, DNS/public route, or real user balance was changed.


## Ludo opposite-corner board layout (2026-12-18)

- Added responsive shared board UI at `android-staging/app/src/main/assets/star-ludo/index.html`; build output publishes all three variants: `star-ludo-1`, `star-ludo-2`, `star-ludo-3`.
- Two-player matches are assigned board colors 0 and 2, placing players in opposite corners. Three- and four-player matches retain their respective corner positions.
- Every player has a dice control in their own corner card. The active player's card is highlighted, only their dice is enabled, and legal token moves are highlighted from server-provided legal-move data.
- Player cards display move count, aggregate token progress, and finished tokens. Backend match state now exposes viewer-scoped legal moves, current player, move count, and progress.
- Ludo page redeems the one-time launch ticket to an HttpOnly session before calling match APIs.
- The legacy R2 bucket `star-monkey-2-recovery` is shared with the production `games.sharika.app` Worker. The three newly-created Ludo keys from the first upload attempt were removed and verified absent. Final pages are published only to the new isolated staging bucket `sharika-ludo-staging-assets`, bound as `LUDO_ASSETS` only on `star-games-wallet-staging`.
- Workflow run https://github.com/soverixnet-design/Sharika/actions/runs/50191719282 passed the Ludo-specific R2 publication, HTTP checks for all three pages, desktop/mobile Chromium browser QA, and staging health/session checks. The workflow's separate seven-game wallet E2E stage was still running when this Ludo report was recorded.
- Canonical QA run https://github.com/soverixnet-design/Sharika/actions/runs/50191719265 passed 80 tests with 0 failures.
- Limitations: Chromium browser test uses a mocked match API; no real two-account live match or Android emulator/device test was run. The broad all-games smoke workflow still fails unrelated legacy catalog/iframe assertions and skips its Android compile job; see https://github.com/soverixnet-design/Sharika/actions/runs/50191373702.
- Full Ludo implementation and safety evidence: `docs/qa/20261218_ludo_board_layout.md`.


## Latest Cloudflare D1 wallet acceptance — 2026-12-18

This is the latest deployed staging result and supersedes the earlier seven-game-only status above.

- Workflow: https://github.com/soverixnet-design/Sharika/actions/runs/50200068680 — **success**.
- Branch commit: `e158f4c024e5c9273977604930c76b008211749e`.
- Deployment target: isolated `sharika-api-staging` and `star-games-wallet-staging` only. Production Worker, production D1, DNS and real user balances were not changed.
- Both staging Workers accepted the shared private service secret before E2E traffic.
- All 25 room-round game slugs passed deployed Worker-to-D1 E2E: `star-77`, `star-food`, `lantern`, `star-fruit`, `star-tp`, `star-tpjp`, `star-lion`, `star-monkey-1/2/3`, `star-football-1/2/3`, `star-racing-1/2/3`, `star-forest-1/2/3`, `star-royal-1/2/3`, `star-orbit-1/2/3`.
- Each room-round E2E verified authenticated launch, canonical D1 balance, 100-Coin debit, exact duplicate replay after the betting window closed, server-result settlement, win credit, provider intents, Last 20 data, and final balance reconciliation.
- `star-777-pro` passed deployed spin, idempotency, settlement and D1 ledger reconciliation.
- Original-debit-linked refund endpoint passed synthetic E2E for all seven primary wallet games: first refund credited once, exact replay did not double-credit, and refund amounts above the original debit were rejected.
- Final direct D1 audit at the end of this run: 292 hosted-game transactions matched 292 canonical wallet-ledger entries; missing ledger rows 0, mismatches 0. All 42 refund rows matched their 42 ledger entries; missing rows 0, mismatches 0.
- The E2E tests use synthetic launch-ticket fixtures, not Firebase ID-token issuance. Android APK display/login and live device balance refresh are not covered by this Worker-level run.

Remaining wallet acceptance work: legacy `star-777` slot and `star-rocket` crash adapter still need separate deployed wallet E2E; Android real-login and in-game balance display remain unverified. Board-match games are not changed in this pass. Ludo remains deferred as instructed.

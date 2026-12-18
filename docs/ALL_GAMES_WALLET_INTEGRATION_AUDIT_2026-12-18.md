# Sharika All-Games Wallet Integration Audit
Date: 2026-12-18
Branch: fix/sharika-all-games-wallet-integration-20261218
Base: build/sharika-1045-from-8779254-dec15 (commit 4d7e775d186cfb51961988d5dcb7da108a6c7f94)

## Scope
Integrate every existing Sharika game and all Star game catalog entries with one secure wallet contract while retaining a separate partner-wallet mode for external companies. Staging only. No production deployment, production D1 writes, production balance changes, or user coin adjustments are authorized.

## Verified repository and staging facts
- The current Android staging baseline is the Dec 15 build branch above. It is a fast-forward descendant of feature/sharika-profile-current-staging-20261122 by 82 commits.
- The staging D1 database contains 38 rows in sharika_game_integrations: 37 Star-prefixed catalog entries (including disabled Star Box) plus Lantern / Star Light.
- Star Box is disabled and set to demo-only. Other Star integration rows are enabled and tagged sharika-coins. This is configuration metadata only, not proof that bet debit, settlement, balance display, and history use the Sharika wallet.
- Public https://games.sharika.app renders the Star catalog with each item labeled “Demo available”. Its visible launch links include the 37 Star catalog entries. Sample pages include Star 77, Star Domino 1, Star Ludo 1, Star Food, and Lantern.
- The Sharika repository tree on the inspected Android staging baseline does not contain the Star game asset folders or a Star-game runtime/adapter implementation. The hosted-game-center static catalog has 12 first-party games, not the Star catalog.
- The separate repository soverixnet-design/Game-center-soverixnet exists, but it is a small HTML repository last pushed 2026-11-19; its default branch must be inspected for any corresponding Star game source before implementing a provider adapter.
- The Android SharikaGameCenterActivity currently allowlists a fixed set of first-party routes (Royal Ace, Cleopatra, Royal Slots, Greedy Wheel, and selected original-games). There is no Star-game route allowlist or Star-wallet action contract in that Java bridge.
- The private hosted center currently gates game entry paths through a hard-coded 12-game path map and only exposes a read-only manifest. It does not expose a generic Star game wallet API.
- Existing native game bridge authenticates Firebase users server-side and routes allowlisted requests to the Sharika API. Existing game handlers use server-owned D1 balances and idempotent request IDs; their exact game-specific schemas are not interchangeable without a compatibility adapter.
- Staging D1 has a central sharika_wallet_ledger plus game-specific bet/session/transaction tables. A separate hosted-game transaction schema exists. Do not mix these ledgers or create a second balance authority without a deliberate migration and reconciliation design.

## Critical integration gap
The 37 Star catalog records are registered in D1, but their client assets and provider/runtime contract are not present in the inspected Sharika Android staging source tree. Public pages currently identify themselves as demos. Until the source runtime and its current balance/bet/settlement protocol are inspected, it is unsafe to claim or implement a correct adapter: guessing request payloads or outcomes could cause duplicate debits, missing payouts, or a false wallet balance.

## Required target architecture
1. Sharika App Mode: Android authenticated launch ticket/session; server resolves auth_uid; game UI receives wallet state only from the server; bet debit and win credit happen server-side with atomic ledger operations and idempotency keys.
2. Partner Mode: separate partner identity/session and server-to-server signed wallet callbacks; partner secrets never reach the browser or Android client; partner balance and transaction namespace stay separate from Sharika.
3. No client-side balance mutation. A bet request must be idempotent across retries; payout settlement must be exactly once; insufficient funds and revoked/expired sessions must fail closed.
4. Reopen/resume must re-fetch server balance and transaction history; browser/local demo balance must never be treated as Sharika coins.
5. External/demo access may remain available only in an explicitly separated mode and must not silently become Sharika App Mode.

## Staging validation matrix
For every legacy and Star game: launch auth, server wallet balance, accepted bet debit, insufficient funds, loss, win credit, duplicate bet retry, duplicate settlement retry, network timeout/reconnect, exit/reopen balance reconciliation, transaction history, disabled game rejection, expired/replayed launch ticket rejection, and partner-mode isolation.

## Current status
- Working branch created and advanced to the Dec 15 staging build baseline.
- Read-only staging D1 catalog and schema inspection completed.
- Existing game routes, native bridge allowlist, private-center gate, and representative Star game pages inspected.
- No code, D1, Worker, APK, or user wallet changes have been made on this branch yet.
- Implementation is blocked on obtaining and inspecting the actual Star game source/runtime and its current provider protocol. The website inspection/browser session did not provide source assets or an inspectable network contract.

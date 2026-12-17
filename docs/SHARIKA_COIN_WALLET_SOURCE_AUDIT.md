# Sharika Coin Wallet Source-of-Truth Audit

Date: 2026-12-18
Scope: read-only inspection of connected GitHub repositories and the authenticated Cloudflare account. No database or production writes were performed.

## Finding

The live Sharika Coins wallet is **Cloudflare D1 database `sharika-production`**, not Supabase.

Evidence:
- The deployed `sharika-api-production` Worker is bound to D1 resource `sharika-production` (binding `DB`). Its current deployment is active at 100%.
- The production Worker exposes authenticated `GET /api/v1/wallet`. The deployed implementation settles due game rounds, reads the member from `sharika_users`, and returns `coins`, `diamonds`, `xp`, and recent rows from `sharika_wallet_ledger`.
- The production D1 schema defines `sharika_users.auth_uid` as unique, with `coins`, `diamonds`, `xp`; the authoritative coin ledger is `sharika_wallet_ledger` with currency, delta, balance_after, reason and request_id, unique by (auth_uid,currency,request_id).
- Read-only aggregate inspection found 24 user rows, 152,111 coin-ledger rows and a total Coins balance of 91,849,434,257 in `sharika-production`. No individual account data was exported.
- The production Worker verifies Firebase ID tokens. The verified identity is normalized as `firebase:<projectId>:<Firebase subject>`; that identity is used as the D1 `auth_uid` principal. This is not a Supabase Auth UID.
- The production Worker’s deployed code contains the authenticated wallet GET route and existing game APIs/settlement logic. Production game bet tables queried during this audit were empty for the inspected classic/original bet tables; this does not prove that the newly requested seven external games are integrated.

## Environments distinguished

- `sharika-production`: live authoritative Wallet database, bound to `sharika-api-production`.
- `sharika-staging`: separate staging D1 database, bound to `sharika-api-staging`. It contains a copy/parallel schema for staging validation and is the safe target for integration tests, not the live account balance.
- `sharika-play-virtual`: separate virtual/play database, bound to `sharika-api-play-virtual`. Do not use its practice balances as real Coins.
- `sentosa-games-core-staging`: separate game-provider staging database. It contains provider-side `wallets` and `wallet_ledger` tables and is bound to `sentosa-games-api-staging` and `star-games-wallet-staging`. This is a separate game-provider wallet, not Sharika’s canonical account wallet.
- Public `Game-center-soverixnet` README explicitly says the original eight games retain their existing private game provider and that the unified game catalogue does not mean all wallets are connected. Its new Slots/Roulette practice database is isolated from Sharika.

## Correct integration direction

1. Keep `sharika-production` and its current `sharika-api-production` wallet contract authoritative. Do not create a Supabase wallet or copy balances to another store.
2. Build and verify the game-wallet adapter against `sharika-staging` through the authenticated Sharika API/session contract. The game provider must not settle spendable Coins in `sentosa-games-core-staging.wallets` or any demo/virtual wallet.
3. Bind each game session to the verified Firebase-backed Sharika `auth_uid`, game slug, room/table, expiry and one-use launch ticket. Do not trust a client-supplied UID or email.
4. Route debit, refund and payout to a server-side atomic Sharika D1 wallet operation that locks/serializes the wallet update, checks available balance/overflow, writes `sharika_wallet_ledger`, and uses idempotent request IDs.
5. The displayed game balance must be read from the same Sharika wallet response. If the Sharika API is unavailable, fail closed; never fall back to provider/demo coins.
6. Implement and test the seven requested games: Food, Light, Fruit, TP, TPJP, Lion and 777 Pro. Map their actual engine slugs and settlement paths before enabling any paid action. Box remains SOON/non-playable.
7. Test only against staging first. Production Worker, production D1 and live balances remain untouched until end-to-end staging tests pass and the user explicitly approves release.

## Supabase migration disposition

The earlier proposed Supabase preflight and `20261218_wallet_games_presence.sql` migration were based on an incorrect assumption that Supabase was the existing wallet. **Do not run either file.** The Supabase wallet migration is superseded by this audit. Any subsequent implementation must target the existing Sharika D1 schema and deployed API, not invent new Supabase tables.

## Limitations

This audit inspected the connected Cloudflare account and the three GitHub repositories visible to the connected GitHub integration. It did not inspect inaccessible private repositories, external VPS filesystems, or any separate Cloudflare account. The live D1 database’s existence and active Worker binding are verified; the actual seven-game debit/payout end-to-end integration is not yet verified or complete.


## Staging game adapter follow-up (read-only, 2026-12-18)

Further inspection found that the deployed `star-games-wallet-staging` Worker already contains a Sharika wallet adapter:
- It redeems one-use Sharika launch tickets through `POST /internal/v1/hosted-games/redeem`.
- It stores only an opaque game session server-side and calls `POST /internal/v1/hosted-games/wallet/transaction` for debit/credit; the opaque session is not intended for browser exposure.
- Its deployed settings point `SHARIKA_API_ORIGIN` to `https://sharika-api-staging.soverixnet.workers.dev`, and its `HOSTED_GAME_REDEEM_SECRET` secret is present. The same secret name is present on `sharika-api-staging`. Secret values were not read or disclosed, so equality was not independently verified.
- The staging `sharika_game_integrations` table currently has `wallet_mode='sharika-coins'` and `enabled=1` for all seven required slugs: `star-food`, `lantern`, `star-fruit`, `star-tp`, `star-tpjp`, `star-lion`, and `star-777-pro`. `star-box` is disabled with `demo-only`.
- The staging D1 trigger `hosted_game_tx_validate` checks the bound live session, enabled integration, account eligibility and sufficient balance. `hosted_game_tx_apply_wallet` atomically updates `sharika_users.coins`, writes `sharika_wallet_ledger`, and saves `balance_after`. This is the intended canonical settlement path.

**Important verification gap:** read-only checks found zero rows in staging `sharika_game_launch_sessions`, `sharika_hosted_game_transactions`, and provider `hosted_game_wallet_intents`. Therefore the deployed code/config/schema path exists and is enabled, but no successful end-to-end game launch, debit, payout or ledger receipt has yet been evidenced. Do not mark QA complete or claim the APK is fixed until a real authenticated staging session completes those tests and the app actually launches through this ticket flow. The provider-side D1 `wallets` table still exists for legacy/practice paths; the seven Sharika game routes must be verified to avoid reading or displaying that balance.


## Production release readiness check (read-only, 2026-12-18)

The production database is **not yet ready** for the hosted-game wallet path, despite already being the canonical wallet:
- Production has `sharika_game_integrations`, but does not yet have `sharika_game_launch_sessions`, `sharika_hosted_game_sessions`, or `sharika_hosted_game_transactions`.
- Production has none of the hosted-game transaction validation/apply triggers or the one-use launch-ticket consume trigger.
- All seven requested production integration rows exist, but each is currently `enabled=0`. No production game was enabled or charged.
- The production `sharika_users`, `sharika_wallet_ledger`, and `sharika_rooms.id` schema matches the required D1 types/columns checked against staging.

Prepared (not applied) a D1 migration at `cloudflare/migrations/20261218_hosted_game_wallet.sql` (commit `1b49f95`). It creates the missing launch/session/transaction tables, indexes and atomic wallet/ledger triggers. It deliberately leaves every production game disabled and changes no existing balances. Do not apply it to production until the staging end-to-end test passes and release is explicitly approved.

### Android launch path correction

The main `SharikaActivity` home bridge has a narrower allowlist, but the dedicated `SharikaGameCenterActivity` and `SharikaRoomGameDialog` each have their own game API allowlist and **do** allow `POST /api/v1/center/game-launch-session`. Source inspection confirms the native Game Center obtains a Firebase ID token, requests `/api/v1/center/launch-ticket`, loads the staging Private Game Center, requests a game launch session, and redeems the one-use ticket through `HostedGameSessionBridge` to set an HttpOnly cookie on `star-games-wallet-staging`. Therefore the earlier suspicion that the dedicated Game Center allowlist omitted the launch endpoint was incorrect; the ticket flow is present in the branch source.

The Gradle staging candidate is versionCode 140 / versionName `1.0.40-staging`, with API origin `sharika-api-staging.soverixnet.workers.dev`. The installed APK on the user's device was not available for inspection, so its exact version and whether it contains this flow cannot be confirmed. The staging D1 launch-session, hosted transaction, and provider wallet-intent tables all currently have zero rows. The next verification must use the current staging APK and an authorized test account, then confirm a debit, a credit/payout, the returned balance receipt, and matching immutable ledger rows.


## Why the current public game site still shows demo coins (read-only, 2026-12-18)

The deployed custom-domain route for `games.sharika.app` is currently attached to `star-games-recovered-site`, not to `star-games-wallet-staging`. Its live binding is D1 `sentosa-games-core-staging`; the deployed bundle contains direct `wallets.balance` / `wallet_ledger` virtual-demo operations, including VCOIN and demo top-ups. The bundle contains no `transactSharikaGameCoins`, no `/api/sharika/session/redeem`, no `HOSTED_GAME_REDEEM_SECRET`, and no `SHARIKA_API_ORIGIN` adapter configuration. This confirms that the public `games.sharika.app` route is still serving the old provider-side demo wallet path.

By contrast, `star-games-wallet-staging` is a separate deployed worker available on its workers.dev hostname. It has the Sharika launch-ticket and wallet adapter, points to `sharika-api-staging`, and has the service secret name configured. The staging Android Game Center source uses this staging engine origin. No `star-games-wallet-production` worker is currently deployed in the connected Cloudflare account.

**Root cause confirmed:** the app's public game domain still routes to an older game Worker backed by the Sentosa staging virtual wallet. The canonical Sharika D1 wallet is separate. The staging adapter code is not yet the code serving `games.sharika.app`.

Do not repoint the public domain or deploy the staging worker to production yet. Production D1 still lacks the hosted-game tables/triggers and the seven game integrations are disabled. The safe release sequence is: finish a real staging launch/debit/payout/ledger test; prepare a production game Worker backed by a dedicated production game-state store (or a reviewed equivalent); apply the D1 hosted-game migration to `sharika-production` only with release approval; configure matching server-only secrets and production API origin; then enable the seven production integration rows and route the custom domain. No production changes were made during this audit.


## Expanded Cloudflare-only resource inventory (read-only, 2026-12-18)

The connected Cloudflare account was also checked for other native storage that could be mistaken for the canonical Coins wallet:
- D1 inventory: 16 databases. `sharika-production` is the only live app database with the populated Sharika user/coin/ledger schema and is bound to the active `sharika-api-production` Worker. `sharika-staging` is the isolated app test database; `sharika-play-virtual` is explicitly a virtual/practice environment. Other D1 databases are game-provider, licensing, ranking QA, backup-drill, VPN, and staging support databases.
- Durable Objects: production and staging `SharikaVoiceRoom` namespaces are bound to their respective `sharika-api` Workers. They are voice-room coordination state, not the account Coins ledger. A separate legacy `sharika_work-37-hosted-games-secure-integration` namespace exists but is not bound to the current production wallet Worker and was not proven to contain canonical Coins.
- KV: the account's only listed KV namespace is `SYQA_CONFIG`; it is not Sharika's wallet.
- R2: the account has Sharika production/staging media buckets, private D1 backup buckets, play-virtual media and game asset/recovery buckets. These are media/backup storage, not a transactional user coin balance.
- The production `sharika-production` D1 contains 232 application tables. Its wallet and adjacent business tables include `sharika_users`, `sharika_wallet_ledger`, `sharika_admin_coin_adjustments`, seller/transfer, recharge, gift, room reward and game tables. This broad application schema, the populated user coin balances and ledger, and the active production API binding establish it as the app's authoritative wallet database.
- Read-only check reconfirmed 24 user rows and aggregate balances of 91,849,434,257 Coins and 759,437,248 Diamonds. Five pre-existing legacy game-bet tables checked (food deluxe, fruit royale, original games, greedy, gaddy) currently contain zero rows. The seven newer hosted-game integrations in production all have `wallet_mode='sharika-coins'` but `enabled=0`; therefore the config is present but no paid play is enabled there.

No KV, R2, Durable Object, external Postgres or Supabase store was found to supersede the production D1 wallet evidence in the connected Cloudflare account. Note: this conclusion is scoped to the connected Cloudflare account and its visible resources; it does not assert access to a different Cloudflare account or unlisted external provider.


## Refund-path correction (2026-12-18)

A follow-up schema review found that the prepared hosted-game wallet migration is **not refund-complete**. The `sharika_hosted_game_transactions.action` CHECK constraint permits only `debit` and `credit`. The apply trigger records those as `game_bet` and `game_win` respectively. The migration does not define a distinct refund action/reason, a reference to the original debit, or a constraint preventing cumulative refunds from exceeding the original debit.

Accordingly, refund safety is not implemented or verified and must not be described as complete. Before paid play is enabled, implement refunds as idempotent compensating credits tied to the exact original debit, session, game and round; enforce a unique refund request key and a hard upper bound on the unreversed original debit; and record an immutable `game_refund` ledger reason. Staging tests must cover debit then refund, duplicate refund, timeout/retry, and settlement-versus-refund races. No production migration, balance, Worker or domain route was changed as part of this follow-up.


## Live Worker source verification (2026-12-18, read-only)

The deployed Cloudflare Worker scripts were downloaded through the Cloudflare API and inspected without changing either Worker.

- `sharika-api-production` is bound to the canonical `sharika-production` D1, but its deployed bundle does **not** contain the hosted-game redeem, session-validation, or wallet-transaction handlers. Its route dispatch has no `/internal/v1/hosted-games/*` route. A read-only query of production D1 `sqlite_master` also returned zero hosted-game tables/triggers matching `hosted_game`, `game_launch`, or `wallet%game%`.
- `sharika-api-staging` does contain `/internal/v1/hosted-games/redeem`, `/session/validate`, and `/wallet/transaction`. Its deployed wallet handler authenticates the server secret, validates the game session and allows only `debit` and `credit`; its request schema rejects `refund`. Idempotency is keyed by user, game slug, and request ID, with payload conflict checks. The D1 transaction trigger performs the actual balance/ledger movement.
- This confirms the production gap is larger than the refund operation alone: production API routing and D1 hosted-game schema are not deployed. The staging API is not a production substitute and must not be pointed at the public game domain.

Next implementation must be made in the actual source/build repository for `sharika-api-staging` and then separately promoted through reviewed production deployment. The exact deployed staging bundle source is not currently present in the inspected `soverixnet-design/Sharika` Git tree (repository code search found no `handleHostedGameWalletTransaction` or `hosted-game-sessions.mjs`). Do not hand-edit a minified deployed bundle or upload a speculative replacement. Production wallet and routes remain unchanged.

## Staging D1 live schema verification (2026-12-18, read-only)

Queried `sqlite_master` in the connected `sharika-staging` D1. The hosted-game tables and triggers are present there. `sharika_hosted_game_transactions.action` is constrained to `debit`/`credit`; `hosted_game_tx_validate` checks live session, enabled integration, active/non-minor user and sufficient funds; `hosted_game_tx_apply_wallet` applies the balance change and writes `game_bet` or `game_win` to `sharika_wallet_ledger`. There is no refund table, refund trigger, original-debit reference, or `game_refund` ledger reason.

The deployed staging API handler was inspected directly. It accepts exactly `game_session`, `action`, `amount`, `request_id`, and `round_id`, and explicitly validates `action` against `['debit','credit']`. The handler first inserts the hosted transaction; the D1 triggers perform the wallet mutation. Duplicate transaction retries return the saved `balance_after` when action, amount and round match; mismatched payloads return `idempotency_conflict`.

Production `sharika-api-production` was independently inspected and has no hosted-game internal route handlers. A read-only query against production D1 `sqlite_master` returned no hosted-game session/transaction tables or triggers. Thus staging's working debit/credit path cannot be promoted merely by enabling game rows: production needs a reviewed Worker build containing the private hosted-game routes and the D1 schema/triggers, then refund support before any production paid-game release.

Do not create a refund by inserting a generic `credit` transaction: that would label the ledger movement `game_win`, and it would not prove the amount is bounded by the original debit. The required implementation is a distinct refund record linked to the exact original debit, with database-enforced cumulative refund cap and idempotency.

## Private game-provider source discovery (2026-12-18)

Inspected the public `soverixnet-design/Game-center-soverixnet` repository and its integration/release documents. The README explicitly states that the proprietary original HTML/JavaScript game engines and private licensing server are intentionally excluded from the public repository and remain on the existing Cloudflare Game Provider. The integration guide also states that the public launch API is not production-ready for original-game customer launches and that production customer identity/wallet flows are unfinished. The release-status document says the original-eight provider was not modified by the public catalogue deployment.

The connected GitHub installation currently exposes only `soverixnet-design/Sharika` and `soverixnet-design/Game-center-soverixnet` among the owner's accessible repositories; code searches in both accessible repositories did not locate the deployed staging API handler source or the private original-game engine source. Cloudflare Build Configuration GET returned “No build configuration associated with that script tag” for the named `sharika-api-staging`, `sharika-api-production`, and `soverix-games-provider-staging` Workers, so no Git-connected build repository could be recovered from those configurations.

This confirms the missing implementation source is not available in the currently connected GitHub/Cloudflare source context. Do not patch deployed minified bundles or assume the public Game Center repository contains the original game engine. Required next input is access to the private provider/API source repository (or its exact GitHub repository name and connection), after which the refund handler, schema and tests can be implemented in source and staged safely. No Worker, D1, game enablement, DNS, or production routing was changed during this inspection.


## Correction: staging source and Issue #269 (2026-12-18)

The earlier sections above saying that the hosted-game source was absent from the accessible Sharika repository are superseded by this correction. The source is present on staging branches; the earlier inspection searched the wrong branch/default tree and did not establish source absence.

Verified files on `staging/real-wallet-presence-20261218`:
- `cloudflare/src/hosted-game-sessions.mjs` — launch redemption, session validation and debit/credit wallet transaction handler.
- `cloudflare/src/index.mjs` — private hosted-game API route dispatch and Cloudflare app/presence handlers.
- `cloudflare/migrations/20261218_hosted_game_wallet.sql` — hosted session/transaction tables and debit/credit triggers (prepared on this branch; not a production migration).
- `cloudflare/hosted-games-recovered/sharika-wallet-saga.mjs` and `sharika-session-client.mjs` — provider-side durable wallet intent and server-to-server Sharika API client.
- `hosted-game-center/` and `android-staging/` — hosted UI and native app session bridge.

The provider-side staging Worker configuration is `cloudflare/hosted-games-recovered/wrangler.wallet-staging.jsonc`; it binds its own `sentosa-games-core-staging` D1 for game state/intents and points its Sharika API origin to `sharika-api-staging`. This separation is acceptable only if all actual Coins mutations are made by the Sharika API against `sharika-staging` (and ultimately the production equivalent), never against provider `wallets.balance`.

The deployed/source handler currently accepts only `debit` and `credit`; the hosted-game transaction schema likewise has only those actions. Refund remains absent and must be implemented as a distinct, original-debit-linked, idempotent and cumulatively capped compensating credit with a `game_refund` ledger reason. The provider saga currently accepts only debit/credit as well, so its intent contract and tests must be extended consistently. A generic credit must not be used as a refund.

Issue #269 was corrected: its title/body now identify Cloudflare D1 `sharika-production`, `sharika_users.coins`, and `sharika_wallet_ledger` as the sole authoritative Coins wallet. The previous Supabase wallet cutover document is marked superseded and now points to this Cloudflare-only contract.

PR #263 remains open, draft and unmerged. PR #268 remains open and unmerged; its latest Cloudflare check reported a failed, not-deployed Worker build. Neither PR is proof of a production release. The earlier claims about missing private source should not be repeated; the remaining blocker is completing, testing and deploying the correct staging source and obtaining an authorized staging account for real end-to-end verification.

No production Worker, D1, game flags, DNS or public routing was changed by this correction. Staging transaction E2E is still unproven; no successful session/debit/credit/refund ledger evidence is claimed.


## Staging source QA patch (2026-12-18)

A small session-contract mismatch was found and corrected on this staging branch: `cloudflare/hosted-games-recovered/sharika-session-client.mjs` previously rejected every verified `game_mode='center'` response even though the Sharika API explicitly supports both `room` and `center`. It now accepts either supported mode, and `sharika-session-client.test.mjs` has a regression test for a center-mode `star-food` session. Commits: `931d32437bcfae0ac46ce9513fd5ace32d2e9126` and `1f1df7da3eff075d39b1fadcb1ac42741171d0db`.

This is a source-level staging fix only. No CI check run was attached to the test commit at the time of this audit update; the regression test has not yet been executed in CI or against a live staging session. It does not prove that the seven games' timers/spins or wallet settlement are fixed. The primary app cookie bridge in `sharika-app-session.mjs` already validates both room and center modes.

# Supabase Wallet Authority and Online Presence Integration

Status: implementation contract for staging/real-wallet-presence-20261218. This is not a production release.

## User decision (2026-12-18)

The existing Sharika Supabase Wallet is the sole authoritative source for user Coins. Game balances, wagers, debits, refunds, and payouts must use that same wallet and its immutable ledger. The newer Firebase/D1 staging coin balance must not be used as a parallel spendable wallet and must never be copied over the Supabase balance.

## Confirmed current mismatch

- app/connection.js authenticates against Supabase Auth and reads GET /wallet from the existing sharika-api Supabase Edge Function.
- backend/sharika-api/index.ts resolves the Supabase JWT with /auth/v1/user and returns the authoritative sharika_users.coins and sharika_wallet_ledger. It currently has no hosted-game debit/credit route.
- The isolated android-staging APK instead authenticates with Firebase. Its README says game bets and payouts use the separate staging D1 sharika_users.coins balance. That is not the selected wallet.
- cloudflare/src/index.mjs currently verifies Firebase ID tokens and its presence heartbeat uses that Firebase UID. It cannot safely assume that Firebase UID equals the Supabase Auth user ID.
- SharikaActivity.onResume() and onPause() only start/stop the global winner ticker; they do not maintain a global app-presence heartbeat. Existing room presence routes are separate.

## Required implementation

### A. Single identity binding
1. Establish the authenticated Supabase Auth user ID as the wallet principal.
2. On native Google sign-in, exchange the Google ID token with Supabase Auth using provider=google and retain Supabase access/refresh tokens in Android protected storage. Email/password login must use the same Supabase project.
3. Link the app public profile to the Supabase Auth UID. Do not match accounts by display name, email text, or unverified client-supplied UID.
4. Any Firebase UID retained for push/legacy services must be explicitly linked server-side to the verified Supabase UID; never treat it as the wallet principal.

### B. Hosted game wallet
1. Add authenticated, idempotent Supabase Edge Function operations for game debit, refund, and payout, using UUID request IDs and round IDs.
2. Debit/credit must run through database RPC/transactions that lock/check the wallet row, reject insufficient funds/overflow, write the immutable ledger, and return the resulting balance atomically.
3. Bind each hosted-game session to the verified Supabase UID, game slug, room/table, expiry, and one-use launch ticket. Each transaction must revalidate the session and Supabase user binding.
4. The Cloudflare game adapter must call the Supabase wallet operation using the authenticated user's scoped token or a narrowly scoped signed server-to-server grant. Never put the Supabase service-role key in Android, WebView, game JavaScript, or a public Worker response.
5. The displayed game balance must come from the Supabase wallet response. Remove/disable D1 coin balance reads and local/demo fallback for all wallet-enabled games. If Supabase is unavailable, fail closed and show a retryable wallet-unavailable message.
6. Reconcile duplicate request retries by returning the original ledger receipt, never double-debiting or double-paying.

### C. Online presence (inside and outside rooms)
1. Use verified Supabase Auth UID as the canonical presence identity.
2. Add authenticated app heartbeat while signed in and foregrounded, independent of microphone permission and room membership. Use a short lease (e.g. 60 seconds) refreshed every 20 seconds; expire stale sessions server-side.
3. Room join/leave updates the same identity's room association. App presence must remain online outside rooms; room membership is an optional room_id attribute.
4. Aggregate active device sessions per user: one device leaving/backgrounding must not mark the user offline if another active device remains.
5. On background/pause, send best-effort session leave; rely on lease expiry for process death/network loss. On resume, refresh immediately.
6. Expose one authenticated presence read model for friend lists, global user lists, profile cards, and room member lists. Return online only when a live lease exists; do not infer online from cached room counts.

### D. Mandatory tests / release gate
- Supabase JWT invalid/expired/revoked; account-link mismatch; missing token.
- Wallet GET matches Supabase sharika_users.coins and most recent ledger receipt.
- Debit, refund, win payout; insufficient balance; overflow; duplicate UUID; concurrent same-round requests; lost response/retry.
- No D1 balance mutation or localStorage/demo coin fallback in wallet games.
- Two-device online/offline aggregation, room join/leave, outside-room online, background/foreground, process death, reconnect, and lease expiry.
- Build must fail if wallet integration or presence tests are skipped.
- Test with authorized staging accounts only. No production wallet mutation, schema migration, or deployment until explicit release approval.

## Wallet-enabled game scope

Food (star-food), Light (lantern), Fruit (star-fruit), TP (star-tp), TPJP (star-tpjp), Lion (star-lion), and 777 Pro (star-777-pro). Box remains non-playable/SOON unless separately approved.
## E. Every app version, every game, every wallet surface (expanded user requirement)

The integration is not complete if it works only in the newest APK or only in one Game Center build.

1. Inventory every maintained Sharika client/version and game entry point: legacy and current Android releases, each Android build flavor, web client/Game Center, and iOS when that client is brought into the supported release set. Apply the same authenticated account contract and wallet APIs to each. Do not silently leave older supported versions on a demo/local wallet.
2. All supported games must be present and behave consistently in every supported app version: Food, Light, Fruit, TP, TPJP, Lion, and 777 Pro. A game may be disabled only if its backend/gameplay is genuinely not implemented; never substitute demo coins. Box remains explicitly SOON/non-playable until separately implemented.
3. All wallet screens and entry points across those versions must read the same Supabase account wallet. There must be one authoritative ledger and one account identity, not per-version or per-game balances. Game bets and payouts use Coins; other wallet currencies/features (such as Diamonds and XP) keep their own existing currency semantics and must not be mixed into Coins or silently converted.
4. Any wallet operation from any client version must call the same authenticated server-side Supabase wallet contract, with idempotency and ledger receipts. Old versions that cannot safely support the contract must be upgraded or blocked from money-affecting game actions with a clear update-required message; they must never fall back to demo balance.
5. Presence identity must also be consistent across all supported client versions. A user online from any supported version/device must appear online in the same global/friend/profile and room views. Multi-device aggregation and stale-session expiry apply uniformly.
6. Build a compatibility matrix covering app version/build flavor × game × wallet read/debit/refund/payout × inside/outside-room presence. CI must test every supported combination; unsupported combinations must fail closed and be visibly marked unsupported, not reported as passing.

## Implementation progress (2026-12-18)

Changes committed on the staging branch (not deployed):
- Added `backend/sql/migrations/20261218_wallet_games_presence.sql`: a multi-device presence lease table and a server-role-only, idempotent Supabase game wallet RPC. The RPC validates the game allowlist, locks the wallet row, checks insufficient balance/overflow, records the immutable ledger entry and stores a replay receipt.
- Added authenticated `POST /presence/heartbeat`, `POST /presence/leave`, and `GET /presence/me` routes to `backend/sharika-api/index.ts`. Heartbeats use a 60-second lease and optional validated room membership.
- Added lease-backed online status to Supabase profile and room-member responses.
- Added 20-second foreground heartbeat and best-effort leave/refresh on visibility changes to the original Supabase web client `app/connection.js`.

Not yet complete:
- The Android staging APK still uses Firebase Auth and its separate D1 wallet. It has not yet been converted to Supabase Auth or the new wallet API.
- Cloudflare game handlers still execute their existing D1 wallet paths; they do not yet call the Supabase game settlement endpoint. The server token and Supabase user-token forwarding are not configured.
- The migration has not been applied to any Supabase database; the Edge Function has not been deployed; no live end-to-end debit/refund/payout or two-device presence test has run.
- Other maintained app versions and all game surfaces still need a version/game compatibility inventory and migration. No new APK has been built from this work.

Release remains blocked until the Android identity bridge, Cloudflare game adapter, all supported client versions, automated tests, and staging end-to-end verification are complete. Do not configure production secrets or apply this migration to production.


### F. Android identity bridge findings (2026-12-18)

- The original web client contains the Supabase project URL and public publishable key, and signs in directly through Supabase Auth. These are public client configuration values, not service credentials.
- The isolated Android staging client deliberately replaced the original Supabase adapter with native Firebase Auth and a separate Cloudflare/D1 API. Its documented test flow explicitly does not import existing Supabase users. Firebase email/password credentials and Firebase UID therefore cannot be treated as a Supabase session or Supabase UID.
- The native Google flow obtains a Google ID token but currently exchanges it only with Firebase Auth. Supabase Google-provider enablement and the exact provider/identity-link behavior have not been verified. Do not silently create or merge a Supabase account based only on matching email addresses.
- Safe next step: add an explicit dual-auth proof flow. Existing Supabase email/password accounts must authenticate against Supabase Auth; Google accounts must authenticate through the configured Supabase Google provider using the Google subject claim. Require both proofs before recording a Firebase↔Supabase UID link. If the Supabase provider is unavailable or the account cannot be proven, deny wallet/game actions and request an approved account-recovery/linking path. Never migrate balances by email match.
- The Supabase project URL and publishable key are sufficient for client Auth requests only; they do not prove provider configuration, account existence, project access, or authorize server-side wallet settlement. The service-role key and game-server token must remain server-only.


### G. Deployed staging Worker inspection (2026-12-18)

The deployed Cloudflare architecture for `sharika-api-staging` was inspected read-only. Its current deployment still binds the `sharika-staging` D1 database for `DB` and `SHARIKA_ID_DB`, plus the existing voice Durable Object, rate limits and media bucket. The deployed binding inventory does not show a Supabase service binding. This is consistent with the source audit: the active staging game API remains Firebase-authenticated and D1-backed. The inspected deployment is still the older deployed version; no new code from this branch has been deployed. Do not treat the presence of the new Supabase SQL/API code in GitHub as a live wallet integration.


### H. Android identity and live game-route audit (2026-12-18)

A second source inspection confirms the native Android activity currently initializes only `FirebaseAuth`. Email/password sign-in calls Firebase `signInWithEmailAndPassword`; registration calls Firebase `createUserWithEmailAndPassword`; Google Credential Manager exchanges the Google ID token only with Firebase `signInWithCredential`. The native lifecycle `onResume()` and `onPause()` only start/stop the global winner ticker. There is no Supabase session exchange, encrypted Supabase token storage, Firebase↔Supabase proof-link flow, or native global-presence heartbeat in this activity.

The deployed/source Cloudflare API still authenticates ordinary app routes with `verifyFirebaseToken` and uses the resulting Firebase UID as `uid`. The hosted-game launch redemption, session validation and wallet transaction handlers also read the D1 `sharika_users`, `sharika_game_integrations`, `sharika_game_launch_sessions` and `sharika_hosted_game_sessions` tables. The ordinary game dispatch routes call D1-backed handlers (`handleOriginalGameRequest`, `handleGameRequest`, `handleFruitRoyaleRequest`, `handleGreedyClassicRequest`, and related game modules). These are not safe to redirect to the Supabase wallet by substituting Firebase UID for Supabase UID.

**Implementation decision:** do not add a Firebase-UID-to-Supabase-UID shortcut, email-only merge, or partial wallet proxy. The next code change must first establish a verified Supabase identity in the native client (Google ID-token exchange only after confirming the Supabase Google provider is enabled; email/password only for credentials that actually exist in Supabase Auth), persist refresh credentials securely, and prove/link the current Firebase identity without guessing. The game launch/session contract must then carry the verified Supabase UID and an unforgeable short-lived server-validated game token; the Cloudflare game server can call `/games/wallet` only with that identity. Until that is implemented and tested, the seven games remain blocked from claiming real-wallet support, and no new APK is releasable.


### I. Read-only Supabase schema preflight (2026-12-18)

Added `backend/sql/preflight_wallet_games_presence.sql` (commit `1ab1352d36c41b021ee5de7e4d8fc1c421a9f5b3`). It is a read-only PostgreSQL preflight for the base schema assumptions used by the wallet/presence migration: required Supabase relations, UUID user identity, bigint Coins, text room IDs, the unique wallet-ledger idempotency key, and the Supabase `service_role`. Run this against the isolated staging database before applying `20261218_wallet_games_presence.sql`. It performs no DDL or data mutation. It has been committed but has not yet been executed against a database; a green result is not claimed.


### J. Canonical wallet source correction (2026-12-18)

A read-only audit of the connected Cloudflare account and deployed production Worker supersedes the earlier Supabase assumption. The actual live Sharika Coins Wallet is Cloudflare D1 `sharika-production`, bound as `DB` to the active `sharika-api-production` Worker. That Worker serves authenticated `GET /api/v1/wallet` from `sharika_users` and `sharika_wallet_ledger`. The D1 `auth_uid` principal is Firebase-backed (`firebase:<projectId>:<subject>`), not a Supabase Auth UID. The live production database contains populated user balances and a substantial coin ledger. Full evidence and safe environment distinctions are in `docs/SHARIKA_COIN_WALLET_SOURCE_AUDIT.md`.

**Important correction:** Do not execute `backend/sql/preflight_wallet_games_presence.sql` or `backend/sql/migrations/20261218_wallet_games_presence.sql`; both were drafted against an incorrect Supabase schema assumption and are superseded. Do not create a new Supabase wallet or move balances. The staging integration target is `sharika-staging` via `sharika-api-staging`; production remains untouched. The Sentosa provider D1 `sentosa-games-core-staging` and its `wallets`/`wallet_ledger` are a separate provider wallet and must not remain a spendable Coin source for Sharika games.

The seven requested game engines still require an audited mapping to the Sharika D1 wallet contract and end-to-end staging debit/refund/payout tests. No claim is made that this integration is complete.

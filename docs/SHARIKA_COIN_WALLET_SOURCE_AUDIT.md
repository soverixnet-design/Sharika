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

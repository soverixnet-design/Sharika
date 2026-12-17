# SUPERSEDED — Supabase is not the Sharika Coins Wallet

> **This document is retained only as historical context. Its former Supabase-wallet instructions are incorrect and must not be implemented.** The canonical Coins wallet is Cloudflare D1.

## Current authoritative wallet

- Production D1: `sharika-production`
- Balance: `sharika_users.coins`
- Ledger: `sharika_wallet_ledger`
- Production API Worker: `sharika-api-production`
- Staging API Worker / D1: `sharika-api-staging` / `sharika-staging`
- Authenticated API identity: verified Firebase ID token resolved to canonical `auth_uid`; never assume a Supabase UID equals the Firebase UID.

Do not use Supabase Edge Functions, Supabase RPC, Supabase wallet rows, or Supabase ledger rows for game Coins. Do not copy or migrate balances between wallet systems. Supabase may remain in unrelated legacy app services, but it is not the Coins authority.

## Correct game integration

The genuine original-game wallet pattern is in `cloudflare/migrations/0007_original_games.sql`: wager debits and win credits update `sharika_users.coins` and append immutable `sharika_wallet_ledger` entries. New hosted games must use this same Cloudflare wallet.

Staging source is present on `staging/real-wallet-presence-20261218`, including:

- `cloudflare/src/hosted-game-sessions.mjs` — launch redemption, session validation and private wallet transaction API.
- `cloudflare/src/index.mjs` — private route dispatch and authenticated app/presence API.
- `cloudflare/migrations/20261218_hosted_game_wallet.sql` — staging/production hosted-game schema proposal; it is not applied to production.
- `cloudflare/hosted-games-recovered/sharika-wallet-saga.mjs` and `sharika-session-client.mjs` — provider-side durable intent and server-to-server adapter.
- `hosted-game-center/` and `android-staging/` — hosted UI and Android bridge.

## Staging-only release gates

1. Keep the provider D1 limited to game state and durable wallet intents. All coin movement must be executed by the Sharika API against the canonical Sharika D1.
2. Current hosted-game API/schema supports only `debit` and `credit`. Implement a distinct idempotent refund linked to the original debit, bound to the same user/game/session/round, with a cumulative refund cap and a `game_refund` ledger reason. A generic credit is not a refund.
3. Prove a complete authorized staging flow: launch session, debit, win credit, refund, duplicate replay/conflict, insufficient balance, expired/revoked session and mismatch rejection. Inspect session, transaction/refund, balance and ledger rows.
4. Fix and verify the seven games (`star-food`, `lantern`, `star-fruit`, `star-tp`, `star-tpjp`, `star-lion`, `star-777-pro`) for round/timer/spin correctness. Keep Star Box SOON/non-playable.
5. The Android app must display the verified Sharika wallet balance and fail closed; never fall back to demo/localStorage for wallet-enabled games.
6. Online presence must use the authenticated Cloudflare identity, serialized foreground heartbeat, room context on join, room clear on exit, and a consistent global/room presence read model.
7. Do not modify production Worker, D1, game flags, DNS or public routing until staging end-to-end proof passes and Shakil explicitly approves release.

See `docs/SHARIKA_COIN_WALLET_SOURCE_AUDIT.md` and Issue #269 for current evidence and status.

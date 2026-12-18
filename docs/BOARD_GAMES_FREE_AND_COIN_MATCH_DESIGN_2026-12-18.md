# Ludo, Domino and Jackaroo — Free-Only Scope

Status: corrected per owner clarification on 2026-12-18.
Environment: staging review only. No Worker deployment, D1 write/migration, production access, or wallet mutation is authorized by this document.

## Final product rule

Star Ludo 1–3, Star Domino 1–3 and Star Jackaroo 1–3 remain **Free-only**.

- Do not add Coin Match.
- Do not deduct an entry fee or stake.
- Do not create a coin prize pool or winner payout.
- Do not apply a platform commission.
- Do not call Sharika Wallet debit, credit, refund or settlement APIs from these games.
- Preserve their existing authenticated match/room context and free gameplay.

The earlier proposal to add Free Match + Coin Match and a 10% platform share to these games is cancelled and superseded by this instruction.

## Verified live staging implementation

- The active `star-games-wallet-staging` Worker validates the Sharika app-session cookie before dispatching recovered game API routes.
- `/api/matches` create/list/join requests are dispatched to the board-match lobby handler; `/api/matches/{id}/start` and `/commands` are dispatched to the board-match gameplay handler.
- The board-match lobby and gameplay modules do not import or call `sharika-wallet-saga.mjs`, `transactSharikaGameCoins`, or `executeHostedGameWalletIntent`.
- Board-match game state is stored in the separate `sentosa-games-core-staging` D1 database. Its board match tables have no stake, entry-fee, prize-pool, debit receipt or settlement fields.
- The central Sharika staging D1 wallet ledger is a separate authority and must not be called by these Free-only board games.

## Registry metadata caveat

The current `sharika_game_integrations.wallet_mode` schema permits only `sharika-coins` and `demo-only`. The nine board-game registry rows currently show `wallet_mode='sharika-coins'`, even though the deployed board-match gameplay path is Free-only and makes no wallet calls.

Do not directly write `free-only` into the registry. The schema constraint and the Sharika launch-ticket issuer must be updated together first; otherwise the launch issuer may reject the board-game session. This metadata inconsistency does not authorize adding wallet transactions to the board games.

## Regression protection

The source snapshot and regression suite are under `cloudflare/star-games-wallet/runtime-snapshot/`.

The `wallet-scope.test.mjs` test asserts that:
- all nine Ludo/Domino/Jackaroo slugs are absent from the room-round coin engine;
- the board-match lobby/gameplay source contains no wallet saga imports/calls;
- all 25 room-round slugs have a server-side coin game configuration;
- Star 777, Star 777 Pro and Star Rocket remain in their separate coin adapter families.

## Safety

No staging Worker deployment, D1 write/migration, production resource change, wallet transaction or user balance change was performed for this scope correction.

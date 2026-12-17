# Hosted-game wallet reconciliation monitor

## Purpose

The recovered-game Worker cannot safely retry a stale wallet intent in the background: the Sharika game-session bearer is intentionally held in the user's HttpOnly session and is not persisted in the intent row. A background process must not invent a wallet identity, bypass the Sharika session validator, or issue a second coin movement.

This monitor therefore records stale pending intents for human reconciliation only. It does not call the Sharika wallet, change intent status, debit/refund coins, or mark a claim paid.

## Scheduled scan

- Worker scheduled handler calls `scanStaleHostedGameWalletIntents`.
- Suggested Cloudflare Cron Trigger: `*/5 * * * *` (every five minutes).
- It scans at most 100 pending intents older than five minutes.
- It upserts one review row per intent and increments an observation count while the review remains open.
- The review queue is stored in `hosted_game_wallet_reviews`, in the same recovered-game D1 as `hosted_game_wallet_intents`.
- The new table is included in `hosted-game-wallet-saga-schema.draft.sql`; it has not been applied.

## Protected read-only review endpoint

`GET /internal/v1/hosted-games/reconciliation/reviews?limit=50`

- Requires `Authorization: Bearer <HOSTED_GAME_RECONCILIATION_SECRET>`.
- The secret must be 32–256 characters.
- Returns bounded review metadata and intent details needed to investigate.
- Does not return auth UID, game-session bearer, or any secret.
- Endpoint is read-only; POST and other methods are rejected.
- Configure the secret only after explicit approval and only in the recovered-game staging Worker environment.

## Manual investigation procedure

For each open review:
1. Locate the matching request ID in the authoritative Sharika wallet transaction/ledger records.
2. If the transaction committed, verify the exact action, amount, user, game and round, then reconcile the saved game/claim receipt without issuing another wallet transaction.
3. If the transaction did not commit, do not retry from an administrative context. Wait for the player to re-authenticate and let the game adapter retry the same durable request ID under a fresh validated Sharika game session.
4. If the evidence is ambiguous, leave the review open and escalate; never assume a timeout means the wallet did not commit.

## Deployment gates

- Apply the wallet-saga schema draft, including the review table, to the correct recovered-game D1 only after explicit approval.
- Configure `HOSTED_GAME_RECONCILIATION_SECRET` in the recovered-game staging Worker.
- Add the Cron Trigger `*/5 * * * *` to that Worker.
- Deploy staging only after explicit approval, then verify a scheduled scan and authenticated read-only review request.
- Do not configure the cron on the current production Worker or enable/publish any game as part of this change.

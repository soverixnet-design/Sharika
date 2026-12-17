# Sharika Slot API Adapter

Status: implemented on the integration branch; CI verification pending.

The recovered Star 777 and Star 777 Pro slot routes now have a Sharika-session-only handler in `sharika-slot-api.mjs`. The staging Worker dispatches the two protected route families to this handler before any legacy demo route can run.

## Flow

- `GET state/history/records` reads only the isolated slot-spin records and the Sharika session context.
- `POST spin` validates the game, amount and idempotency key; persists the original random result, payout and debit-intent reference; then executes the debit through the durable Sharika wallet saga.
- `POST stop` reads the persisted result and never re-rolls. A winning spin creates and executes one idempotent credit intent. A zero-win spin settles using the debit receipt without inventing a credit.
- Retries reuse the original request ID and saved spin result. A pending debit or credit remains recoverable through the same intent.
- No local demo VCOIN wallet is used by these protected routes.

## Persistence

The existing draft `sharika-slot-schema.draft.sql` stores the original spin, bet, win, odds, detail, room/table binding and debit/credit receipt references. Its settlement constraint explicitly permits zero-win settlement with a debit receipt and requires a credit receipt for a positive win.

## Safety and remaining work

- The slot schema and wallet-saga schema remain draft-only and have not been applied.
- The staging Worker has not been deployed; no secrets have been configured.
- The 37 games remain disabled and unpublished.
- This is not yet production-ready: the schema migration must be reviewed/applied in staging, CI must pass, and end-to-end Android/WebView tests must cover insufficient balance, duplicate spin, duplicate stop, lost wallet response, concurrent retries, and session expiry.
- A scheduled reconciler/manual-review process for abandoned pending saga intents remains outstanding.

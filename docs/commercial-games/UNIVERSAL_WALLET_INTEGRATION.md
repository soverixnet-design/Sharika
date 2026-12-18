# Soverix Net Commercial Game Wallet Integration

## Purpose

This is the standard integration contract for a customer company that wants to run a licensed Soverix Net game inside its own Android, iOS, or web application while continuing to use its existing company wallet.

The customer's wallet remains the sole balance authority. Soverix Net game services request balance reads and wallet transactions from the customer's backend. The game client never receives wallet credentials and never writes a balance directly.

## Integration model

1. The company registers in the Soverix Net Merchant Dashboard.
2. It verifies a domain that hosts its server-side Wallet API.
3. It implements the four fixed endpoints in this contract.
4. Soverix Net issues a merchant ID and server-to-server signing secret.
5. The company adds the Soverix Game SDK to its application and configures the public game ID.
6. A player launches a licensed game. The Soverix game server validates the license and asks the merchant wallet to debit, credit, read balance, or refund.
7. The merchant wallet returns a signed receipt and its resulting balance.

The SDK is only a launch and presentation layer. The signing secret and wallet calls stay on trusted servers.

## Fixed endpoints

All endpoints are HTTPS POST and use JSON:

| Operation | Path | Purpose |
| --- | --- | --- |
| Balance | \`/v1/wallet/balance\` | Read a player's available balance |
| Debit | \`/v1/wallet/debit\` | Atomically reserve/deduct a stake |
| Credit | \`/v1/wallet/credit\` | Credit a verified game payout |
| Refund | \`/v1/wallet/refund\` | Reverse a specific original debit |

The registered origin is an HTTPS origin only, for example \`https://wallet.company.example\`. Soverix Net appends the fixed path. Redirects are rejected. A merchant cannot submit an arbitrary URL per transaction.

## Request authentication

Every request includes:

- \`X-Soverix-API-Version: v1\`
- \`X-Soverix-Merchant-ID\`
- \`X-Soverix-Timestamp\`: Unix seconds
- \`X-Soverix-Nonce\`: 128-bit random hex
- \`X-Soverix-Signature\`: \`v1=<lowercase HMAC-SHA256 hex>\`
- \`Idempotency-Key\`: stable key for the logical wallet operation

The request signature is:

\`\`\`text
HMAC-SHA256(secret, timestamp + "." + nonce + "." + exact_raw_request_body)
\`\`\`

The merchant must reject timestamps outside a five-minute window, reject replayed nonces, compare signatures in constant time, and authenticate the merchant ID before processing the body.

## Request body

All operations send:

\`\`\`json
{
  "api_version": "v1",
  "merchant_id": "merchant-abc-001",
  "action": "debit",
  "player_ref": "company-user-1001",
  "game_id": "star-fruit",
  "round_id": "round-2026-001",
  "amount": 250,
  "currency": "COIN",
  "idempotency_key": "bet-star-fruit-round-001-user-1001",
  "original_debit_key": null
}
\`\`\`

For balance, amount is zero. For debit, credit, and refund, amount is a positive integer in the merchant's smallest wallet unit. Do not use floating-point currency amounts. For refunds, \`original_debit_key\` is required and must identify the exact successful debit being reversed.

## Signed response

The merchant must return JSON and these headers:

- \`X-Wallet-Timestamp\`: Unix seconds
- \`X-Wallet-Signature\`: \`v1=<lowercase HMAC-SHA256 hex>\`

The response signature is:

\`\`\`text
HMAC-SHA256(secret, response_timestamp + "." + exact_raw_response_body)
\`\`\`

A successful debit, credit, or refund response:

\`\`\`json
{
  "ok": true,
  "merchant_id": "merchant-abc-001",
  "idempotency_key": "bet-star-fruit-round-001-user-1001",
  "transaction_id": "txn-company-0001",
  "balance": 9750,
  "currency": "COIN",
  "duplicate": false
}
\`\`\`

A successful balance response uses the same fields except \`transaction_id\` and \`duplicate\` may be omitted.

A rejected operation returns a signed response such as:

\`\`\`json
{
  "ok": false,
  "code": "insufficient_funds",
  "merchant_id": "merchant-abc-001",
  "idempotency_key": "bet-star-fruit-round-001-user-1001"
}
\`\`\`

Supported rejection codes include \`insufficient_funds\` and \`duplicate_key_conflict\`. The merchant must return the original result for a repeated idempotency key with the same request body. Reusing a key with different values must be rejected.

## Required wallet behavior

- Debit must be atomic: either the full amount is deducted once or nothing is deducted.
- Credit must be atomic and idempotent.
- Refund must be tied to the exact original debit and may not exceed its refundable remainder.
- Repeating the same idempotency key and same payload returns the original receipt, not a second balance change.
- A repeated key with a different player, amount, game, round, action, or currency is a conflict.
- The response balance must be the authoritative post-transaction balance.
- The merchant must retain its own immutable wallet ledger and transaction history.
- The merchant must not trust a client-supplied win result. Only a payout instruction signed/issued by the Soverix game server may be credited.

## Company onboarding and domain verification

The Super Admin Merchant Dashboard is implemented in the Sharika Admin Control Panel under **Commercial Games · Partners**. It supports merchant creation, one-time secret display, DNS TXT challenge renewal and verification, licence assignment, listing, suspension and reactivation. The dashboard is restricted to Super Admin and does not store the one-time secret in browser storage. On creation, the server generates a merchant ID, a one-time HMAC wallet secret, and a 30-minute TXT challenge at `_soverix-wallet.<hostname>`. The company publishes `soverix-wallet-verification=<challenge>` as a TXT record, then the Super Admin verifies it through DNS-over-HTTPS. Only after a matching, unexpired challenge is found does the merchant become active and the verified hostname get recorded. The wallet secret is encrypted with AES-256-GCM before storage and returned only in the creation response; the Worker secrets `COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON` (a JSON object mapping key versions to base64-encoded 32-byte AES keys) and `COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION` (the active version) must be configured. Retain prior key versions in the keyring while ciphertext encrypted with them still exists. The AES-GCM envelope binds ciphertext to both the merchant ID and key version; decryption fails if either changes.

The current adapter enforces active status, verified status, exact verified-host matching, HTTPS, no URL credentials/query/fragment, no IP-literal hosts, fixed paths, no redirects, signed requests and responses, timestamp checks, and idempotency keys. Merchant administration endpoints are limited to authenticated Super Admins. Merchant list responses never include encrypted secrets. The server-side licensed-merchant resolver decrypts credentials only after checking that both the merchant and requested game licence are active. Production secret provisioning and controlled key rotation/retirement remain separate operational tasks.

## Operational rules

- A network timeout is an ambiguous outcome. Do not generate a new idempotency key. Retry the same logical operation with the same key so the merchant can return its original receipt.
- Do not automatically retry with a new key.
- Reconcile pending game wallet intents against both the merchant transaction receipt and the game round record.
- Keep the merchant wallet isolated from every other merchant and from Sharika's own wallet.
- Do not test with production balances. Use a merchant sandbox and virtual test coins first.
- Games that are configured as free-only must not call debit, credit, refund, or settlement endpoints.

## SDK usage concept

The eventual SDK will expose a simple client-side launch interface such as:

\`\`\`javascript
const game = await SoverixGames.launch({
  gameId: "star-fruit",
  playerToken: companyIssuedShortLivedPlayerToken
});
\`\`\`

The player token is short-lived and scoped to one merchant, one player, and one game. The SDK does not accept a wallet secret or a client-side balance. Wallet transactions are performed by the Soverix game service and the company's backend.

## Current implementation boundary

Implemented in this branch:
- Super Admin-only merchant creation/list, DNS TXT verification, licence assignment and merchant status endpoints;
- Admin Control Panel **Commercial Games · Partners** dashboard for onboarding, domain verification, licence management, suspension and reactivation;
- AES-256-GCM encryption/decryption helpers for generated wallet secrets, merchant-ID authenticated additional data and multi-version keyring support (requires Worker encryption-key configuration);
- server-only licensed-merchant resolver that checks active merchant + active per-game licence before decrypting credentials;
- server-only merchant wallet adapter for balance, debit, credit and refund;
- verified-host and HTTPS origin checks, fixed endpoint paths and redirect rejection;
- request HMAC and signed-response validation, timestamp freshness and idempotency-key propagation;
- validation of authoritative returned balance and transaction receipt;
- tests for role gating, invalid origins, secret encryption/decryption, key versions, licence gating, reactivation, success, insufficient funds, invalid signatures, redirects and ambiguous retries.

Not yet implemented:
- applying migration `0135_commercial_merchants.sql` to a non-production staging D1 database after schema review and explicit staging approval;
- controlled re-encryption/retirement workflow for old key versions and production secret provisioning;
- game-specific playable bundle mounting and lifecycle integration inside the authenticated embed shell;
- public Android, iOS and Web SDK packages;
- customer sandbox portal, sample server implementations and end-to-end partner certification;
- wiring the wallet adapter/resolver into each commercial game route and implementing game-specific settlement policies.

These remaining items must be completed and tested before any external company can use the integration in production.


## Sharika Super Admin dashboard

The Sharika Admin Control Panel includes **Commercial Games · Partners** for Super Admin accounts. It uses the authenticated admin API and provides:
- Create a pending partner with company name and HTTPS wallet API origin.
- Show the generated wallet secret only in the creation response; the dashboard does not persist it in browser storage.
- Generate or renew a one-time DNS TXT challenge for pending partners.
- Verify the TXT record and activate the merchant only after ownership verification.
- List registered merchants, verified host, current status and game licence states.
- Assign or update per-game licence states; an active licence cannot be granted until the merchant is domain-verified and active.
- Suspend or reactivate a previously verified merchant. Closed merchants cannot be reactivated.

This is an administrative dashboard, not a partner self-service portal. The external partner SDK, runtime game-route integration and production secret provisioning are still outstanding.


## Launch token and Web SDK foundation

The branch now includes a server-only HMAC-SHA256 launch-token helper in `cloudflare/src/commercial-game-tokens.mjs`. It issues tokens with a five-minute maximum lifetime, one merchant ID, one player reference and one game ID; verification checks signature, expiry, issuer/audience and optional expected merchant/game scope. Configure `COMMERCIAL_GAME_TOKEN_SIGNING_SECRET` as a Worker secret with at least 32 characters. The helper is exposed through POST /api/v1/partner/game-token, which authenticates partner backend requests, enforces nonce replay protection and rechecks the active merchant/game licence before issuing a scoped token.

A thin Web SDK is added at `sdk/web/index.mjs`. It launches an HTTPS game frame, transfers the short-lived token using strict-origin `postMessage` after the frame is ready (never in the URL), and exposes a destroy handle. The `/embed/{gameId}` shell and message-handshake receiver are implemented. The shell verifies the short-lived token and rechecks the merchant licence. However, the runtime deliberately returns `503 commercial_game_bundle_unavailable` and does not emit `SOVERIX_GAME_SESSION_READY` until a real playable bundle and partner-wallet lifecycle are mounted. This is fail-closed: the current Star Games Worker and Royal Slots routes still use Sharika wallet APIs, and public static game-center assets are not a partner-wallet integration. Android/iOS SDKs and public package publishing are also outstanding.

New automated tests cover token issue/verify, expiry, signature tampering, merchant/game scope and fail-closed signing-secret configuration. These tests are included in the coin-game wallet regression workflow.


## Partner game-token endpoint

The partner backend requests a short-lived launch token from `POST /api/v1/partner/game-token`. The request must be made server-to-server and must not originate from an untrusted browser or game client.

Required headers:

- `X-Soverix-Merchant-ID`: the merchant ID issued during onboarding.
- `X-Soverix-Timestamp`: current Unix time in seconds; requests outside five minutes are rejected.
- `X-Soverix-Nonce`: 32–64 lowercase hexadecimal characters; each nonce can be used once per merchant.
- `X-Soverix-Signature`: `v1=<lowercase HMAC-SHA256 hex>`.

The signature uses the merchant wallet secret and the exact raw JSON body:

```text
HMAC-SHA256(secret, timestamp + "." + nonce + "." + exact_raw_request_body)
```

Request body:

```json
{
  "game_id": "star-fruit",
  "player_ref": "company-user-1001"
}
```

The Worker checks the merchant status and active game licence, decrypts the secret only in server memory, verifies the signature, records the nonce to prevent replay, and issues a five-minute token scoped to that merchant, player reference, and game. The response includes `token`, `token_type`, and `expires_in`. The token is passed to the game SDK at launch; it is not a wallet credential and cannot be used to select another merchant or game.

The endpoint requires the draft D1 migration `0136_commercial_partner_nonces.sql` and Worker secret `COMMERCIAL_GAME_TOKEN_SIGNING_SECRET` (at least 32 characters). Neither the migration nor Worker secrets are applied by this code change.


## Verified game-runtime boundary (2026-12-18)

Read-only repository inspection found that the active Star Games Worker has 28 coin-enabled game adapters, but those adapters use the central Sharika wallet/ledger as the balance authority. Star 777 and Star Rocket still need dedicated end-to-end staging QA. Nine Ludo/Domino/Jackaroo board games remain Free-only, and Star Box remains disabled/demo-only. The public hosted-game-center Worker explicitly serves static assets only and does not own coin balances or winning outcomes. Royal Slots has a server-authoritative game route and a browser bridge, but that bridge is coupled to the Sharika private-center origin and Sharika wallet API.

Therefore no inspected bundle is currently eligible to be exposed as a commercial partner-wallet game. The embed session endpoint verifies token and licence, then fails closed with HTTP 503 `commercial_game_bundle_unavailable`. It must not be changed to return session-ready until a registered bundle is mounted and all balance/debit/credit/refund/settlement calls use the licensed merchant wallet with idempotent receipts. No staging D1, production Worker, or live wallet was changed during this inspection.


## Server-side game wallet bridge

`cloudflare/src/commercial-game-wallet.mjs` now provides a server-only bridge for licensed game engines. It resolves the merchant and game licence from D1, decrypts the wallet secret only inside the Worker, and scopes balance/debit/credit/refund operations to the verified launch-token claims (merchant, player reference, game). The bridge rejects malformed amounts, round IDs and idempotency keys; refund calls must reference the original debit key. It never exposes wallet credentials or a client-callable credit endpoint. A game engine must persist its own authoritative round result and use stable idempotency keys before calling credit/refund.

This is an integration primitive, not a completed game integration. No current commercial game bundle calls this bridge yet; the embed endpoint remains fail-closed with HTTP 503. The bridge tests are added to the coin-game wallet CI workflow. Existing CI also reports unrelated failures in the older Family UI and Account & Features layout assertions; these are not evidence of a commercial wallet bridge regression and should be handled separately.


## First partner game engine: Fruit Royale (server-side adapter only)

`cloudflare/src/commercial-fruit-royale.mjs` adds a partner-scoped bet lifecycle using the existing Fruit Royale V2 outcome and payout functions. It creates a pending bet before calling the merchant wallet, uses a stable debit idempotency key across ambiguous retries, rejects request mutation, and requires merchant/player/game scope checks before settlement. Winning payouts use a stable credit key and a repository compare-and-set settlement claim. The repository implementation is intentionally injected; it must enforce a unique `(merchant_id, player_ref, request_id)` key, durable pending/accepted/settling/settled states, lease recovery for abandoned settlement claims, and immutable receipts.

**Not enabled for partner play.** The draft branch now includes the production-shaped D1 repository, expiring settlement lease recovery, merchant-isolated 5% jackpot contributions, one-time round reservations and proportional award persistence. It is not yet connected to a scheduled settlement worker or a playable UI bundle/authenticated runtime route, and partner-wallet sandbox E2E is still outstanding. The partner embed remains fail-closed (503). Do not assign a Fruit Royale partner licence as playable until the worker, bundle, runtime mount and partner certification are complete. No existing Sharika wallet flow was changed.


## Durable partner Fruit Royale D1 repository (draft)

The branch now contains `cloudflare/migrations/0137_commercial_fruit_royale.sql` and `cloudflare/src/commercial-fruit-royale-repository.mjs`. The schema is isolated by merchant, player reference, game and round; request IDs are unique per merchant/player; pending, accepted, settling and settled states and immutable debit/credit receipts are persisted. Settlement claims use a compare-and-set lease with an expiry, so a crashed worker can reclaim a stale claim. A reclaimed worker repeats the same `fruit-win:<betId>` credit key, relying on the merchant's required idempotent wallet contract to prevent a duplicate credit.

The migration is draft-only and has not been applied. The D1 repository is not mounted into the public embed runtime or a scheduled worker. Jackpot contribution/reservation and award distribution, scheduler, UI bundle, and partner sandbox E2E remain outstanding. A licence must not be enabled for playable partner use yet.


## Commercial Fruit Royale jackpot accounting (draft)

The partner Fruit Royale path now includes merchant-isolated jackpot accounting in `cloudflare/migrations/0138_commercial_fruit_jackpot.sql`. A successful pending-to-accepted bet transition contributes 5% of the stake to that merchant's Soverix jackpot pool exactly once; the contribution ledger is keyed by the persisted bet ID. No other merchant's pool or Sharika's own wallet is touched.

When the committed round outcome is the jackpot bonus, the repository atomically reserves half of that merchant's current pool once for the round, snapshots the eligible accepted/settling/settled stakes, and allocates the reserved budget proportionally using integer arithmetic. Per-bet awards are persisted with unique bet IDs. Fruit Royale settlement adds the stored award to the normal server-calculated payout and credits it with the same stable `fruit-win:<betId>` key used on recovery. Repeating reservation or settlement does not reserve the pool or credit the award twice.

The D1 migration remains draft-only and has not been applied. Automated Node tests cover the partner jackpot settlement path and reservation replay; an isolated SQLite script checks the 5% contribution trigger, merchant isolation, one-time reservation and immutable round stake snapshot. The scheduled settlement worker, real runtime bundle mount, partner sandbox E2E and operational monitoring remain outstanding.


## Scheduled partner settlement

The Worker now invokes the partner Fruit Royale settlement runner on a dedicated one-minute Cron trigger. Existing application maintenance jobs remain on their prior five-minute Cron. The runner scans at most 50 due bets per invocation, and only for active merchants with an active Fruit Royale licence. It reconstructs a server-only merchant wallet from the encrypted registry, then claims and settles the bet through the D1 lease repository. Expired `settling` leases are eligible for recovery; a retry uses the same bet-ID-scoped credit idempotency key. A failure for one merchant/player is logged and isolated so later rows in the batch can still proceed.

The runner does not activate any merchant licence. The playable runtime and round-opening API still require partner sandbox E2E before launch. The one-minute schedule is configuration only until a separately approved deployment; it has not been deployed.

## Partner Fruit Royale API (implementation slice)

The Worker now exposes two short-lived launch-token-authenticated routes for the `fruit-royale` game:

- `GET /api/v1/partner/fruit-royale/round` creates or retrieves the current betting window (or the next window if the current bet cutoff has passed), and returns the round ID, timing, seed commitment, and live balance read from the partner's wallet.
- `POST /api/v1/partner/fruit-royale/bet` accepts `round_id`, `fruit_id`, `amount`, and a caller-generated stable `request_id`. The server persists a pending bet, debits the partner wallet using the stable debit idempotency key, and returns the accepted state and debit receipt balance.

Both routes require the launch token in an Authorization Bearer header, enforce merchant/player/game claims, reject cross-origin browser calls, and do not return the server seed or merchant wallet credentials. The partner wallet remains authoritative. The API does not expose client-controlled outcomes or balance mutation.

- `GET /api/v1/partner/fruit-royale/bet/{request_id}` reads a bet using the launch token's merchant and player scope. It returns lifecycle status while pending/accepted/settling, and reveals payout/outcome only after the server settlement worker marks the bet settled. A request belonging to another player is indistinguishable from a missing bet.

The `fruit-royale` embed now serves a playable browser UI with fruit selection, stake entry, round countdown, partner-wallet balance, bet submission, and settlement polling. Its session endpoint opens only for a valid short-lived token and an active merchant/game licence; other game IDs remain fail-closed. The browser keeps the token in memory only, does not persist balances or generate outcomes, and receives the result only from the scoped bet-status API after server settlement. This is a staging implementation slice, not a launch approval: partner sandbox E2E, real D1 migration review/application, production key provisioning, and monitoring are still required. No migrations or deployments are performed by this change.

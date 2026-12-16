# Recovered 37-game engine routing and Sharika app gateway

Date: 2026-12-17

## Source-derived engine families

The recovered Worker snapshot contains separate backend families. This inventory is based on route handlers and SQL references in the snapshot; it is not a claim that each route has passed runtime QA.

| Family | Game slugs | Existing route family | Existing persistence/economy |
|---|---|---|---|
| Room-round | star-royal-1..3, star-orbit-1..3, star-monkey-1..3, star-football-1..3, star-racing-1..3, star-forest-1..3, star-food, star-fruit, star-lion, lantern, star-tp, star-tpjp | `/api/room-round/*` | Local demo sessions, local wallets and room-round settlement |
| Board-match | star-domino-1..3, star-jackaroo-1..3, star-ludo-1..3 | `/api/matches*` | Local demo sessions and board match tables |
| Slot 777 | star-777 | `/v1/games/slot777/*` | Local VCOIN wallet, spin rounds, debit/payout ledger |
| Slot 777 Pro | star-777-pro | `/v1/games/slot777pro/*` | Local VCOIN wallet, spin rounds, debit/payout ledger |
| Star Rocket | star-rocket | `/v1/games/crash/*` | Local VCOIN wallet, crash positions and cashout settlement |
| Star 77 | star-77 | `/v1/games/super77/*` | Local VCOIN wallet, round bets and settlement |

The 37 requested games are distributed across these six backend families. The existing Worker is not already Sharika-wallet aware: its handlers resolve `game_sessions` to local `players` and `wallets` and make local demo debit/credit writes.

## Added fail-closed app gateway

- `sharika-app-game-gateway.mjs` maps a slug to an expected route family.
- It accepts only an opaque game session in the Authorization header.
- It validates the session against the Sharika private service before returning bound UID/room/table/game context.
- It rejects unknown slugs, unsupported paths, route-family mismatches, missing sessions and invalid sessions.
- It does not return a balance or permit a caller to supply UID, room, table or wallet values.

Tests are authored in `sharika-app-game-gateway.test.mjs`. Together with the session-client tests, they cover the server-side validation and fail-closed routing boundary. Tests have not yet been executed in CI or on a Worker runtime.

## Critical remaining work

The gateway is not wired into the recovered Worker fetch router and does not make any engine playable. Before enabling app play:

1. Add a separate `/app/*` namespace and make the Worker redeem a one-use Sharika launch ticket server-side.
2. Keep the opaque game session server-side or in a secure first-party session mechanism; never put it in a URL or expose the service secret to a browser.
3. Replace each family's local player/session lookup with the gateway's validated Sharika identity.
4. Implement per-family debit and payout against the canonical Sharika wallet ledger, with server-calculated amounts, idempotency keys, atomic balance checks and round settlement reconciliation.
5. Ensure no app request can fall back to demo bootstrap, demo VCOIN or guest identity. Keep the existing public demo paths isolated from app mode.
6. Run D1 integration tests, concurrency/idempotency tests, abuse/negative tests, and real Android room/device tests for each family.

Until all six steps pass, all 37 integrations remain disabled. No live Worker, R2, D1, secret, route or wallet was modified by this source-only change.

# Star Box and Star 77 center-mode staging rollout

## Star Box game rules

Star Box is an original eight-chest game. The player chooses a chest for the reveal animation; the prize is drawn independently by the server using Web Crypto. The client never supplies a prize index or payout amount.

Server-owned outcome table (each outcome has probability 1/8):

| Outcome | Multiplier |
|---|---:|
| Empty × 5 | 0× |
| Coins | 1× |
| Rare | 2× |
| Royal | 4× |

Expected gross return is 87.5% before any promotional adjustments. The UI discloses that chest choice controls the reveal only. Stake limits: 50–100,000 coins; suggested chips: 50, 500, 5,000 and 50,000.

## Wallet and recovery

- Uses the existing durable `hosted_game_slot_spins` debit/credit saga.
- Idempotency is enforced per authenticated user and game; the selected chest is bound to the same idempotency key.
- Winning payouts are credited by the server once; zero-win rounds settle without creating a credit.
- The `/v1/games/starbox/recover` action resumes a pending debit with the same server request ID after a network interruption.
- The staging slot ledger table was rebuilt additively to permit `star-box`; all 52 prior settled `star-777-pro` rows were preserved and re-counted after migration.
- R2 game page, CSS and JS were uploaded to `star-monkey-2-recovery` under `games/star-box/`; the eight existing chest images are under `games/star-box/assets/art/`.

## Staging-only deployment

- Worker: `star-games-wallet-staging`
- Deployed Worker version: `93dd8e91b37447b6afa40f2d167b88f2`
- Main API + Private Center staging deploy workflow: `50229478750` (success; health and Star Box asset/CSP/auth smoke checks passed)
- Main API Worker version: `4b932c60-5bb8-4a73-a217-511e16b19670`
- Private Center Worker version: `1146baeb-48c0-412a-ad26-367b6689a130`
- Staging Android debug APK workflow: `50228540732` (success); artifact `Sharika-Android-Staging-Debug`, SHA-256 `0738c6f260093efe3704a7053a2c3410fc6f6c47629c70cdf286fba9fd688360`
- Star Games D1: `efab521f-9e92-457f-8e16-a51804fc63b7`
- Main Sharika staging D1: `b2c62252-12a5-4740-90c7-01a536d9a39a`
- Main D1 migration 0135 registers `star-box` as `sharika-coins`; after the API and Private Center staging deploy passed, the staging integration, catalog and publication rows were enabled.
- Production Workers, production D1, Play Store and real user coin balances were not changed.

## Star 77 outside rooms

- The Star 77 server session guard now accepts both `room` and `center` modes.
- The Android bridge already redeems a center session with the synthetic `center` scope; the old room-only rejection was removed.
- The Game Center launch path no longer blocks Star 77 outside a room.
- Existing room sessions remain supported.

## QA limits

Automated source tests cover the server payout table, stake bounds, center session validation, API input validation, pending-debit recovery routing and UI wallet-flow guards. The Star Box entry is now enabled and published in the isolated staging Game Center. No authenticated real-user spin/debit/credit test or physical-device UI test has been performed; verify with a staging test account before any production rollout.

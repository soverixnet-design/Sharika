# Ludo board layout QA — 2026-12-18

## Implementation

- Shared responsive board source: `android-staging/app/src/main/assets/star-ludo/index.html`.
- Build output publishes the same board UI to `/games/star-ludo-1/index.html`, `/games/star-ludo-2/index.html`, and `/games/star-ludo-3/index.html`.
- Two-player matches are assigned opposite board corners: color/seat 0 and color/seat 2. Three-player matches use 0/1/2; four-player matches use all four corners.
- Each player card owns its own dice control. Only the active player's dice is enabled; active turn is highlighted.
- Player cards display successful token-move count, aggregate progress, and finished-token count. Legal token choices are exposed by the server for the authenticated current player and highlighted on the board.
- Ludo pages redeem the one-time launch ticket at `/api/sharika/session/redeem` before using match APIs; the game session remains in the HttpOnly cookie.
- Server state now records `moves`, `boardSeat`, `progress`, `finishedTokens`, `turnPlayer`, and viewer-scoped legal moves.

## Staging deployment and test evidence

- Canonical branch: `staging/real-wallet-presence-20261218`.
- Worker deployment and asset publication: https://github.com/soverixnet-design/Sharika/actions/runs/50191719282
- The deployed staging Worker serves all three Ludo pages with HTTP 200.
- The three page objects are in the staging-only R2 bucket `sharika-ludo-staging-assets`, bound as `LUDO_ASSETS` only on `star-games-wallet-staging`.
- The original `ASSETS` binding to `star-monkey-2-recovery` remains for recovered legacy games. That bucket is also bound to the production `games.sharika.app` Worker; no Ludo page objects remain in that shared bucket.
- Chromium browser QA passed at desktop and mobile viewport sizes. It exercised launch-ticket redemption (mocked API), opposite-corner player cards, enabled/disabled dice, rolling, legal token selection, move counter/progress updates, turn highlight, and four-player mobile visibility.
- Canonical unit QA: 80 passed, 0 failed. The board-game backend test uses a fake D1 store to verify two-player opposite seats, legal moves, move count, and progress.
- No production Worker deployment, production D1 mutation, DNS change, or production app release was performed.

## Limitations

- Browser QA uses a mocked match API; it is not a real two-account live match.
- No Android emulator or physical-device Ludo session was run in this task.
- The broad all-games smoke workflow still fails unrelated legacy catalog/iframe assertions; its Android compile job is skipped until that smoke stage passes. See https://github.com/soverixnet-design/Sharika/actions/runs/50191373702.

## Production-storage guard correction

The first asset-upload attempt mistakenly targeted the legacy R2 bucket shared with the production `games.sharika.app` Worker. The three newly created Ludo object keys were deleted and a subsequent Cloudflare API read confirmed all three keys absent from the shared bucket. The final staging deployment uses the newly created isolated bucket `sharika-ludo-staging-assets`. No production Worker code or production D1 was changed. The temporary shared-bucket object write is recorded here for audit transparency.

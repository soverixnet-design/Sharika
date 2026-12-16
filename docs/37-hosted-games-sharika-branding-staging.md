# SHARIKA-branded recovered games Worker (staging only)

Date: 2026-12-17

## Change made

Created `cloudflare/hosted-games-recovered/worker.sharika-staging.js` from the read-only snapshot of the deployed `star-games-recovered-site` Worker.

Only three collection-level branding strings were changed:

- HTML document title: `SOVERIXNET GAME CENTER` → `SHARIKA GAME CENTER`
- Collection header wordmark: `SOVERIXNET` → `SHARIKA`
- Collection footer label: `SOVERIXNET GAME CENTER` → `SHARIKA GAME CENTER`

The existing CSS, icon treatment, game card rendering, game titles, game assets, URLs, API routes, session code, wallet/demo logic, and all engine handlers were preserved byte-for-byte outside those three replacements. Individual game artwork and game branding were not altered.

## Verification

- Re-fetched the original snapshot and new staging variant from this branch.
- Compared the complete contents after applying exactly the three expected replacements.
- Exact comparison: PASS.
- Source length: original 135682 characters; staging variant 135673 characters.
- The 38-title catalog snapshot remains unchanged; Star Box remains excluded from the requested 37-game integration scope.

## Safety boundary

This is a source artifact only. It has not been uploaded to Cloudflare, deployed as a Worker version, or routed to `games.sharika.app`. The live Worker, R2 objects, D1 data, secrets, wallet balances, and game enablement remain unchanged.

The 37 games must remain disabled until the server-side Sharika session redemption, secure Android child-frame bridge, per-engine Sharika wallet settlement, and real gameplay/device QA are implemented and pass. The existing demo VCOIN wallet must never be used as a fallback for Sharika app sessions.

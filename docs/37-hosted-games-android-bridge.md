# Hosted games Android secure-session bridge

Status: source implementation and static regression checks are present. This document supersedes the earlier proposal for a separate child-frame native bridge. It does not enable games, deploy Workers, apply D1 migrations, or authorize wallet mutations.

## Deferred UI request — Ludo (do later)

Priority: deferred. Do not interrupt the currently active Game Center wallet/online-presence QA workflow to work on Ludo. Resume this item only after the current workflow is complete or explicitly reprioritized.

Requested Ludo UI behavior:
- In a two-player game, each player plays from their own opposite corner.
- Each player's dice control is positioned beside that player's own home/corner.
- Make the active player's turn visually obvious.
- Display how many moves/turns each player has taken.

This is a UI/layout request only; it does not authorize changes to wallet behavior, game rules, matchmaking, production data, or deployment. Preserve the existing game and wallet integration while implementing it later.

## Current architecture

A second Android native bridge inside the game iframe is not required for the current secure-session design. The trusted Private Center main frame uses the origin-scoped AndroidX WebMessageListener to ask Sharika API for a one-use game launch ticket. Native Android redeems that ticket directly with the recovered games Worker and stores the resulting opaque session as an HttpOnly cookie scoped to `https://games.sharika.app`.

The game iframe is sandboxed on the separate first-party games origin. It never receives the Firebase token, raw launch ticket, game-session token, native Android bridge, or generic authenticated-fetch API. Its requests to the recovered Worker carry the browser-managed HttpOnly cookie. The Worker validates the cookie, the exact same-origin Fetch Metadata/Origin, the stored session, room membership, game slug and enabled integration before dispatching to an engine adapter.

## Implemented source flow

1. Android opens the room-only Dialog while keeping the voice-room Activity alive.
2. Android obtains a short-lived Private Center launch ticket from Sharika API using the Firebase ID token. The token is sent only in the native HTTPS Authorization header.
3. Android redeems the ticket at the Private Center `/session/redeem` endpoint with the exact Private Center Origin and stores `__Host-sh_center` as Secure/HttpOnly/SameSite=Lax.
4. The Private Center main frame requests `/api/v1/center/game-launch-session` with server-validated `game_slug`, `room_id`, `table_id`, and `game_mode`.
5. Native Android validates the returned ticket and slug, redeems the ticket at `https://games.sharika.app/api/sharika/session/redeem`, and stores `__Host-sharika_game_session` as Secure/HttpOnly/SameSite=None for the game origin.
6. Native Android removes the raw ticket from the reply and returns only a `session_ready` marker to the trusted parent page.
7. The parent opens the game iframe only after the native redemption succeeds. Its message handler checks the exact child origin and `frame.contentWindow` before processing game UI messages.
8. The game iframe sends same-origin requests to the recovered Worker. The Worker resolves the HttpOnly cookie and validates the server-side Sharika session; no child-frame native bridge is exposed.
9. Engine routes fail closed for missing/invalid sessions and do not fall through to the demo VCOIN wallet for Sharika sessions.

## Security invariants

- Keep `SharikaGameBridge` scoped to the exact Private Center origin and main frame. Do not widen its allowed-origin rules.
- Keep the child iframe on `https://games.sharika.app`; top-level navigation remains on the Private Center origin.
- Never put Firebase credentials, launch tickets, game-session tokens, or wallet credentials in URLs, page JavaScript, localStorage, or postMessage payloads.
- Keep the game-session cookie Secure, HttpOnly, SameSite=None, Path=/, and scoped to the game host.
- Validate the exact game origin and `Sec-Fetch-Site: same-origin` on game-engine requests. Mutating requests require the exact Origin.
- The Worker, not the iframe, determines UID, game slug, room, table, game mode, stake validity, result and payout.
- The Sharika API remains the only wallet authority. The iframe cannot directly choose a balance, payout, or wallet ledger entry.
- Do not replace the typed, server-validated launch/session flow with a generic native fetch bridge.

## Automated checks

`android-staging/hosted-game-secure-session.test.cjs` checks:
- Main-frame bridge remains restricted to the Private Center origin.
- The game host is allowed only as the child frame; top-level navigation is not widened.
- Center and game tickets are redeemed natively with exact Origin headers.
- Secure HttpOnly cookie attributes and cookie storage origins are preserved.
- Raw game tickets are removed before returning to JavaScript.
- The parent page validates child postMessage origin and source window.
- Worker engine requests require the HttpOnly cookie and validated session before adapter dispatch.

The Android route QA workflow builds a staging Debug APK and validates the packaged APK and generated JavaScript. These are source/build checks, not a substitute for a real Android device/WebView test.

## Remaining release gates

1. Apply the reviewed session and wallet schema drafts to the correct staging D1 only after explicit approval.
2. Configure the two Worker service secrets/bindings and deploy staging only after explicit approval.
3. Test native ticket issuance, both cookie stores, iframe session status, room membership revocation, and game API responses on a real Android device.
4. Test room audio continuity, background/foreground, weak network, reconnect, dialog dismissal, and duplicate taps.
5. Test each engine family and wallet path before enabling or publishing any game.

All 37 integrations remain disabled and unpublished. No staging or production Worker deployment, D1 schema application, secret configuration, or coin movement is performed by this source-only work.

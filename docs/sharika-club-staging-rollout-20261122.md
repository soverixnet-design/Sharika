# Sharika Club rollout record — 22 November 2026

## Current deployment state
- Staging Android package: `com.soverixnet.sharika`, debug/QA artifact for versionCode 140, connected to `sharika-api-staging.soverixnet.workers.dev`.
- Staging Cloudflare Worker: `sharika-api-staging`, 100%-deployed version `7859deea-8326-498f-999f-fa0b280c453f`.
- Original staging Worker version before Club-only overlay: `5bfce566-f051-4569-8794-9be7a3b10f5d`. Its code and non-Club bindings/handlers were preserved with a content-only append of the enhanced Club handler. The appended handler is defined in `cloudflare/src/clubs.mjs`; legacy bundle remains intact.
- Staging D1 `b2c62252-12a5-4740-90c7-01a536d9a39a`: added `status`, `dissolved_at`, and index `idx_sharika_club_status_exp` with schema-checked additive operations. The existing single Club remained active. No real club has been dissolved. Do not replay migration 0112 blindly.
- The `d1_migrations` ledger did **not** previously track Club migration 0111, despite Club tables existing. Leave ledger alone until general migration history is reconciled; do not run the old 0111 or 0112 SQL blindly. `.github/workflows/sharika-club-staging.yml` was changed to safe **verification-only**, not full redeploy.

## Verified automated checks
- [Staging Worker verification](https://github.com/soverixnet-design/Sharika/actions/runs/44985397208): passed current Worker version, source sentinel, D1 schema, public staging health and protected endpoint auth.
- [Live staging API smoke](https://github.com/soverixnet-design/Sharika/actions/runs/44985200875): passed /health and unauthenticated HTTP 401 for Club Home, Avatar and Dissolve.
- [Mobile UI and photo/dismiss simulation](https://github.com/soverixnet-design/Sharika/actions/runs/44985508558): passed at 393×852 CSS px, 5 screenshot artifacts, 0 broken images, Club Home / Members / Levels / Options, WebP photo upload UI and owner-confirmed Dismiss flow. It uses isolated in-browser fixture data, not real accounts.
- [Registered Google OAuth QA APK](https://github.com/soverixnet-design/Sharika/actions/runs/44983629943): passed APK signing checks and packaged Club assets; signing verification is **not** a substitute for on-device Google Login.
- Club unit/SQLite tests cover creation, invites, application approval, ownership, wallet ledgers, owner photo restrictions and safe soft dissolution retaining historical gifts/awards. They do **not** test real mobile-device Firebase authentication.

## Functional behavior
- Club is a fullscreen section with separate Home, Level, Members, Ranking, Create and Settings views; Invite/Options/Rule are contextual overlays.
- Bronze/Silver/Gold/Diamond have 8 vector badge/frame assets; Wealth/Charm/Active have 3 original trophy icons.
- Club owner photo upload uses Android file chooser, center-cropped compressed WebP data URI with a 24,000-character limit; server restricts changes to active Club owner.
- Dismiss requires exact Club name + Club ID confirmation, soft closes the Club, ends memberships and pending requests, does **not** refund creation coins, and preserves historical gift and wallet ledgers.
- A Club owner cannot simply leave while maintaining the Club: first transfer ownership, or dismiss the Club.

## Outstanding blockers before Play Store release
1. **Play Worker is not Club-ready.** Read-only Cloudflare inspection confirms `sharika-api-play-virtual` active version `9d03bcd6-9e48-4f38-b453-dd6ed2405f9e` has no Club API handler or the staging overlay. Do not publish Club in Play until a separately reviewed, policy-safe, production-compatible Club API is integrated with the play-virtual backend and its separate DB.
2. Android **physical-device** login and real authenticated Club Photo, Create/Join and Dismiss need owner-directed end-to-end testing. Do not dismiss the existing Y77 club for QA.
3. Wealth and Charm Club Star scoring rules remain undefined; the UI deliberately shows no fabricated scores. Daily/Weekly/Monthly Active ranks use actual gifted coin-contribution data.
4. Browser visual QA is useful but not proof of exact parity with supplied third-party screenshots or Android WebView rendering.
5. GitHub PR [#190](https://github.com/soverixnet-design/Sharika/pull/190) remains open/draft, not merged. Production data, backend and Play Store are unchanged.

## Rollback caution
If staging Club handler causes regressions, restore the **previous deployed staging Worker version** `5bfce566-f051-4569-8794-9be7a3b10f5d` using Cloudflare Worker Deployments. Do not revert staging D1 additive columns or delete existing Club records. The old Worker does not use the new status columns and remains compatible with them. Reconcile any deployments made after this record before rollback.

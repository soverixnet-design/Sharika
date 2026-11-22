# Sharika Club rollout record — 22 November 2026

## Current deployment state
- Staging Android package: `com.soverixnet.sharika`, debug/QA artifact for versionCode 140, connected to `sharika-api-staging.soverixnet.workers.dev`.
- Staging Cloudflare Worker: `sharika-api-staging`, 100%-deployed version `79ea5b7f-909e-4dc9-8405-0168e49a0555`.
- Original staging Worker version before Club-only overlay: `5bfce566-f051-4569-8794-9be7a3b10f5d`. Its code and non-Club bindings/handlers were preserved with a content-only append of the enhanced Club handler. The appended handler is defined in `cloudflare/src/clubs.mjs`; legacy bundle remains intact.
- Staging D1 `b2c62252-12a5-4740-90c7-01a536d9a39a`: added `status`, `dissolved_at`, and index `idx_sharika_club_status_exp` with schema-checked additive operations. The two existing clubs (Y77 and Banglade) remain active. No real club has been dissolved. Do not replay migration 0112 blindly.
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
- Club owner photo upload uses Android file chooser, center-cropped compressed WebP or JPEG (with PNG fallback) data URI, with a 180,000-character server limit; server restricts changes to active Club owner.
- Dismiss requires exact Club name + Club ID confirmation, soft closes the Club, ends memberships and pending requests, does **not** refund creation coins, and preserves historical gift and wallet ledgers.
- A Club owner cannot simply leave while maintaining the Club: first transfer ownership, or dismiss the Club.

## Outstanding blockers before Play Store release
1. **Play Worker is not Club-ready.** Read-only Cloudflare inspection confirms `sharika-api-play-virtual` active version `9d03bcd6-9e48-4f38-b453-dd6ed2405f9e` has no Club API handler or the staging overlay. Do not publish Club in Play until a separately reviewed, policy-safe, production-compatible Club API is integrated with the play-virtual backend and its separate DB.
2. Android **physical-device** login and real authenticated Club Photo, Create/Join and Dismiss need owner-directed end-to-end testing. Do not dismiss the existing Y77 club for QA.
3. Wealth and Charm Club Star scoring rules remain undefined; the UI deliberately shows no fabricated scores. Daily/Weekly/Monthly Active ranks use actual gifted coin-contribution data.
4. Browser visual QA is useful but not proof of exact parity with supplied third-party screenshots or Android WebView rendering.
5. GitHub PR [#190](https://github.com/soverixnet-design/Sharika/pull/190) remains open/draft, not merged. Production data, backend and Play Store are unchanged.

## Rollback caution
If staging Club handler causes regressions, restore the **immediately previous staging Worker version** `ef862518-d5f3-4ddd-a6e7-83f167ff1dfa` using Cloudflare Worker Deployments. Do not revert staging D1 additive columns or delete existing Club records. The old Worker does not use the new status columns and remains compatible with them. Reconcile any deployments made after this record before rollback.

## First-visit ranking and joined-user photo fixes (22 Nov 2026)
- Users with **no current Club** now open directly to the Club Daily/Weekly/Monthly podium and Club discovery; they can apply for a Club or create one using the fixed bottom action button. Android Back closes ranking-first entry rather than looping. Existing Club members still open their Club home.
- Joining a Club is an application requiring the Club owner's approval, **not immediate enrollment**. The server checks for a saved `sharika_club_requests` record after insertion and returns `pending:true`; repeated applications remain idempotent. Pending requests are displayed explicitly.
- The original failed Join attempt from the second account predates that account creating its own Club, so it must **not** be attributed categorically to a preexisting membership. The precise original failure could not be recovered because there is no pending request record. Staging currently has two active Clubs.
- Club profile photo updates now support bounded safe WebP/JPEG/PNG data URIs; client-side center-crop compression adjusts dimensions/quality. Owner-only backend permission remains enforced. Ranking payload returns full Club photos for the top three only to limit mobile data transfer.
- Dismiss confirmation remains deliberate (exact name + checked confirmation) and no live Club was dismissed. Errors during the dialog now appear **within the dialog** instead of hidden under it.
- [Fresh guest first-visit visual QA](https://github.com/soverixnet-design/Sharika/actions/runs/44989051610) passed; [updated Android staging QA](https://github.com/soverixnet-design/Sharika/actions/runs/44989051673) passed; [staging Worker+DB verification](https://github.com/soverixnet-design/Sharika/actions/runs/44989133796) and [live staging security smoke](https://github.com/soverixnet-design/Sharika/actions/runs/44989149593) passed.
- The signed staging APK [Google OAuth QA run](https://github.com/soverixnet-design/Sharika/actions/runs/44989016888) succeeded. This does **not** prove a phone sign-in, gallery selection, or real member approved application; those still require manual user testing.

## Uploaded original icon artwork, verified SBF, and signed APK
- Inspected user's `Sharika_All_Separate_Icons.zip`. Exactly **37** transparent icons: 12 Club level (Bronze/Silver/Gold/Diamond in 3 sizes), 16 ranking/reward ornaments, 3 numeric Level 72/74/83 emblems and 6 **VIP** tier images (VIP0/1/3/5/7/13). **The ZIP contains no SBF artwork.** Do not relabel VIP as SBF.
- Converted all 37 transparent PNG assets to optimized WebP and checked into `android-staging/asset-packs/` (Club/Ranking/VIP archives). Gradle unpacks them into the APK's offline `assets/sharika-icons/` directory; original user archive remains unmodified. During CI, visual QA expands the same assets.
- Club Home/Levels use source matching-level, size-specific artwork. Rankings use source's Gold/Silver/Bronze decorations, **cropped to exclude hardcoded demo scores**; actual rankings and balances remain server-authoritative. Verified Level 72/74/83 and VIP images are shown only for matching server-supplied real values.
- Added `cloudflare/migrations/0113_sbf_verified_tag_grants.sql`; staging D1 schema applied without assigning any badge. `sharika_sbf_grants` is empty by default. Expired and missing grants display **no SBF tag**.
- Separate from VIP/SVIP, SBF level 1–8 is shown next to **authenticated member and profile IDs** only when `sharika_sbf_grants` has an unexpired allocation. `GET /api/v1/clubs/sbf?user=<public_no>` requires authentication; owner-only Club member lists and ranking owner SBF use the same D1 authority. New `POST /api/v1/clubs/sbf/grant` and `/revoke` require the server's `super` role, validate level 1–8, default 30-day expiry/max 30 days and write to admin audit; never let ordinary users self-award. No real grants/revokes have been executed.
- Applied a **scoped Club-only Worker patch** to the existing staging Worker: 100% version `79ea5b7f-909e-4dc9-8405-0168e49a0555`. Original non-Club voice/country bundle and source map preserved; Y77 and Banglade Club records remained active.
- QA: [Club staging QA including actual 37 packaged icons](https://github.com/soverixnet-design/Sharika/actions/runs/44990929800), [signed registered Google OAuth staging APK](https://github.com/soverixnet-design/Sharika/actions/runs/44990798157), [mobile browser SBF/Ranking visual checks](https://github.com/soverixnet-design/Sharika/actions/runs/44990798170), [safe staging Worker verification](https://github.com/soverixnet-design/Sharika/actions/runs/44990921172), and [live Club/SBF endpoint unauthorized 401 smoke](https://github.com/soverixnet-design/Sharika/actions/runs/44990929788) all **passed**. Android physical device Google login and real grant visual checks still unverified.
- Strictly a staging-only APK and backend change; no Play or production deployment was made.

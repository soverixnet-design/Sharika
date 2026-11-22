# Sharika Club — Play-virtual backend rollout (22 November 2026)

## Applied in isolated Play D1
The dedicated `sharika-play-virtual` D1 database (`5b151101-1ac0-4b13-ab8e-e41cb06014fa`) was verified to have **no existing Club tables** before any Club migration. Club migrations were applied **in their authored order** from `cloudflare/migrations/0111_sharika_clubs.sql`, `0112_club_photo_and_soft_dissolve.sql`, and `0113_sbf_verified_tag_grants.sql`, including 11 Club triggers. Corresponding `d1_migrations` entries were recorded as IDs 84, 85 and 86. **Do not replay these migrations.**

Before and after the additive migrations, `sharika_users` contained 21 records and its total main-coin balance was **27,271,761**. No Club, member application, gift or SBF grant was created for a real account. Staging clubs Y77 and Banglade reside in a different D1 database and were not modified. The `sharika-production` database (`44425c0a-c691-4e39-9be5-1763b94acd46`) was not modified.

## Applied in Play-virtual Worker
Cloudflare Worker `sharika-api-play-virtual` had previous version `9d03bcd6-9e48-4f38-b453-dd6ed2405f9e`. An authenticated, Play-environment-guarded route for `/api/v1/clubs/*` and the Club handler from `cloudflare/src/clubs.mjs` were inserted without replacing the existing voice/gifts/account routes, preserving the original source map and bindings.

Current reviewed Worker deployment: `dca525c9-e672-4c6a-8057-e9ee91f1d5b6` (100% traffic). Marker: `SHARIKA_PLAY_CLUB_VIRTUAL_20261122`.

The Club handler requires the normal authenticated Firebase UID, active user status and all three explicit environment protections: `SHARIKA_PLAY_VIRTUAL_ONLY=true`, `SHARIKA_PLAY_ISOLATED_DATA=true`, and `SHARIKA_COINS_CASH_REDEEMABLE=false`. This integration is **virtual-only**: no monetary withdrawal, payout or external transfer is introduced. Original restricted Play routes remain blocked.

The scheduled handler preserves the existing tasks and invokes `settleClubWeeks(env.DB)` with the same strict virtual-only guards. The Worker has Cron `*/5 * * * *`. This schedule and code path are verified; real payouts have **not** been tested because there are zero Club gift/award records.

## Source and Android packaging
- `cloudflare/src/index.mjs` contains the persistent, authorized Play-virtual Club routing gate, an active Club field in authenticated `/me`, and safe Club settlement scheduling. Do not redeploy the older Worker code that blocks Play Clubs.
- `android-staging/app/build.gradle` now includes the `My Club` entry and `club-ui.js` in the Play-virtual presentation as well as staging. Existing `play-virtual-ui.js` remains active to enforce the policy-safe interface.
- 37 supplied WebP images are expanded from three ZIP packs for Club levels, Ranking and VIP. SBF 1–8 uses verified, non-expired server-admin grants, **not** automatically VIP images. New users see the Club daily/weekly/monthly podium first and can apply to join a Club; approval is a distinct action.
- CI: `.github/workflows/sharika-club-play-smoke.yml` tests the Play Worker health and 401 guards. `.github/workflows/sharika-20themes-play-aab.yml` builds a signed review-only Play AAB from the branch, verifying Club files/assets. It does **not** publish any release.
- **Signed AAB verified:** [GitHub Actions run 45023724592](https://github.com/soverixnet-design/Sharika/actions/runs/45023724592) completed with all three essential steps successful: build, package/signature validation, and artifact upload. `Sharika-20Themes-v140-Signed-Play-Review-AAB` is available as a private 96,360,096-byte Actions artifact ZIP. It packages the Play-virtual origin, authenticated Club entry, `club-ui.js`, restricted Play UI and all 37 WebP Club/Ranking/VIP icons. It is a review-only AAB, **not published to Google Play**.
- Prior Play AAB failures were caused by a duplicated Gradle asset block and an incorrect regex for `.webp` asset counting. The duplicated block was removed with exact byte-for-byte suffix comparison, and the subsequent successful run validates the fixed packaging.


## What was verified
[Live Play-virtual unauthenticated smoke run](https://github.com/soverixnet-design/Sharika/actions/runs/45023645845) succeeded: `/health` reports `play_virtual`; all tested Club endpoints (home, sbf, create, apply, approve, accept, avatar, dissolve, sbf/grant) reject unauthenticated requests with HTTP 401.

Local SQLite Club handler tests cover 10 coin wallet/reward tiers, ownership, join approval, photo authorization, soft dismissal preserving ledger/gift history, SBF expiry and grant permission. These are mock-data tests, not real device Firebase login.

## Unverified and blockers
1. No authorized two-user real-world end-to-end test of **Create -> Apply -> Approve -> Join -> Gift -> Rank**, and no real Owner **Photo -> Dismiss** device test. **Do not dismiss** Y77/Banglade or otherwise manipulate user Club records for testing.
2. No confirmed real payment of weekly Club awards because there is no Club gift history yet. Automated distribution is a virtual-coin system and must be audited on test data before broad availability.
3. Wealth and Charm Club Star daily/weekly/monthly scoring policy was not defined; do not fabricate scores. Active Club Stars and Club podium use verified gift contribution.
4. Play-virtual UI requires a new signed Android App Bundle that has **not** yet been published. A candidate AAB alone is not an installed Play Store update.
5. A successful Play Store signing check does not prove the user's physical-device Google Login or gallery picker works.
6. PR [#190](https://github.com/soverixnet-design/Sharika/pull/190) remains draft/open pending release review.

## Rollback
If Play-virtual Club Worker disrupts other endpoints, use Cloudflare Deployments to restore the prior Play Worker version `9d03bcd6-9e48-4f38-b453-dd6ed2405f9e` **only after checking if newer unrelated deploys occurred**. This stops the Club API while leaving all additive Club tables in place. Do **not** delete Club tables, migration entries, wallet records, user data, or downgrade the Production Worker. Future deployments must preserve the scoped route and environment protections.

Important: Play-virtual D1 is separate from production and staging. Never connect a Play release directly to the staging Worker or production D1.

# Club animated monthly Member rewards — 22 November 2026

Status: **staging-only API and D1 deployed**; UI changes on feature branch; Android signed staging APK build is a separate QA step. NOT production or Google Play.

## Behavior
- Four server-derived Club tiers: Bronze (0 EXP), Silver (20 million), Gold (100 million), Diamond (1 billion).
- Every active owner/admin/member receives a tier-matched monthly Medal + Frame after membership is persisted. Applying to join alone grants nothing.
- Rewards are non-purchasable, virtual-only cosmetic inventory entries, renewable at 00:00 UTC on the first calendar day of the next month.
- D1 join trigger grants both items immediately; the existing five-minute Worker cron renews bounded batches and upgrades tiers; authenticated Club Home checks and repairs the current user's entitlement.
- On leave, removal or Club dissolution, Club-only items/equipped records are revoked automatically. Weekly ranking award history, other cosmetics and wallets are untouched.
- A Club's accumulated EXP sets a single current tier for its members; increasing that EXP upgrades member items. Separate from VIP, SVIP, SBF and weekly ranking awards.
- Club Home, Level preview and current member list show animated tier icons/frames using packaged club-lux-*.svg artwork. CSS adds subtle swaying, light pulses and highlights, with reduced-motion support.
- For exact previously rendered raster GIF/WebP concepts, the separately generated asset pack must be imported and optimized before claiming that those files are in the APK; this patch animates the existing bundled Club luxury SVG artworks instead.

## Safe rollout order
1. Run existing Club tests and Android visual QA on this feature branch (no deployment implied).
2. Inspect target STAGING D1 schema and migration ledger; existing staging Club tables predate their migration ledger entries. Never replay the entire migration directory or blindly run 0111/0112. Confirm cosmetics inventory expiry column, equipped table, active Club tables and SQL triggers exist.
3. Apply ONLY additive migration cloudflare/migrations/0114_club_monthly_animated_cosmetics.sql to the verified staging DB, with backup and schema confirmation.
4. Deploy the matching staging Worker version after migration. Do not point it at Play or production D1.
5. Install a signed staging APK with new Club UI/CSS, then verify two logged-in accounts: apply without reward; approval then 2 items; monthly renewal; tier upgrade; leave/rejoin; dissolution only on a disposable Club.
6. Run visual/performance QA with animations enabled and reduced motion enabled; check profile and Backpack if separate equip is used.

## Safety
- No awards for pending applicants or non-members.
- No duplicate grants during repeated home requests or cron retries.
- Membership approval and join triggers remain server-authoritative.
- Work on a new feature branch; no automatic merge or deploy.
- Existing Club/room ranking logic remains unchanged.

## Applied staging changes (22 November 2026)
- Verified Cloudflare staging D1 schema and preserved both active Clubs.
- Applied **only** migration 0114 via targeted D1 SQL, without replaying 0111 or other untracked historical migrations.
- Immediate backfill gave the two existing Club members a total of four current-month cosmetic entitlements (Medal + Frame each).
- Created staging Worker version `53369c4f-5f6c-42c9-8557-a4dd6d877de8`, inheriting all 22 existing bindings; deployed at 100% to `sharika-api-staging`.
- Previous staging Worker version retained for rollback: `79ea5b7f-909e-4dc9-8405-0168e49a0555`.
- Existing Worker Cron schedule: every five minutes; updated Club monthly settlement invoked by a safe scheduled wrapper.
- Github Actions [staging unauthenticated API smoke](https://github.com/soverixnet-design/Sharika/actions/runs/45025554237) **passed**.
- **Known gap:** the exact previously generated animated WebP binaries are in separate local import-ready ZIP, not yet committed into GitHub. Current UI uses existing Club SVG art with CSS animation.
- **Known gap:** end-to-end authenticated two-device join, reward, upgrade, leave and monthly rollover remains to be done. Unit tests passed but do not replace device testing.
- No Play or production Worker deployment or migration.

### Safe rollback
If the staged Worker has a regression, deploy the stored previous Worker version `79ea5b7f-909e-4dc9-8405-0168e49a0555` at 100%. Avoid dropping or rolling back additive D1 schema while populated. The rollback does not undo cosmetic entitlements already created.

## Follow-up staging release and signed APK (22 November 2026)
- Fixed same-tier monthly renewals so a previously equipped Club Frame/Medal remains equipped; tier changes still retire old Club cosmetics without touching unrelated items.
- Deployed revised staging Worker version `1733bfe3-cb3b-4733-b6d9-8fdd2b8e0aa0` at 100%; preserved all 22 bindings. Previous monthly version `53369c4f-5f6c-42c9-8557-a4dd6d877de8` and pre-monthly version `79ea5b7f-909e-4dc9-8405-0168e49a0555` remain available as rollback targets.
- Registered Google-OAuth certificate staging APK build [completed successfully](https://github.com/soverixnet-design/Sharika/actions/runs/45026059830), verified Club assets and global Club cosmetics rendering map. Built Android APK ZIP artifact is available in the linked workflow.
- The Android build **does not yet include** the separate eight compressed animated WebP binaries from the user-facing import-ready pack; only the original eight Club SVGs animated through CSS are shipped.
- Real-device Google Login and month-boundary integration testing remain unverified.


## Club cosmetics UI and auto-equipping (22 November)
- The profile and backpack register four matched `club-<tier>` medals and frames using the already bundled `club-lux-<tier>-{badge,frame}.svg` originals.
- Club Rewards and Club Medals galleries are available; only authenticated server-owned inventory can be equipped.
- `0115_club_monthly_auto_equip.sql` was applied **staging only** after passing the isolated Club unit test. It auto-equips club cosmetics if no style is selected, or updates a formerly selected Club tier; custom user-selected non-Club styles are preserved.
- The two existing active members have separate non-Club selections, which were deliberately not replaced.
- Firebase-registered signed staging APK after profile integration: [GitHub Actions](https://github.com/soverixnet-design/Sharika/actions/runs/45028412337) (successful), containing Profile and Backpack Club options. This APK still uses bundled SVG+CSS, not the separately generated animated WebP binary ZIP.
- End-to-end two-account sign-in and real Android WebView animations remain **untested**.

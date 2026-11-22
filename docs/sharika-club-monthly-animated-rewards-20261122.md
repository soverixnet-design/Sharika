# Club animated monthly Member rewards — 22 November 2026

Status: implementation branch / staging QA, NOT a live release.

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

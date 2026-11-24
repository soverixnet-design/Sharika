# Sharika Android development baseline — 23 November 2026

**Source of truth:** Keep the newest integrated Android profile + Club/Game/Wallet fixes, not the earlier cosmetics or Royal Profile branch.

- This integration branch starts from `fix/sharika-club-photo-dismiss-game-visuals-20261123`, commit `c3be6e6da481f1cd5cd38acfaa2307c71d5d0de3`. It includes `integration/sharika-all-updates-20261123`, which inherited the latest 22 November reference profile, Exchange, Club, Games, Voice, and Wallet work.
- Overlay cosmetics from `fix/sharika-exact-uploaded-new-user-gifs-20261123` *selectively* and preserve the baseline `staging-connection.js` profile layout. The old cosmetics branch is **not** the next APK's application base.
- Never replace the complete current Android JS, `SharikaActivity.java`, or `cloudflare/src/index.mjs` with an older branch version to add a feature. Port only the necessary bounded changes.
- Protect latest profile elements: one ID row, country flag by name, compact medals/tags, follower layout, reference profile spacing, and the existing Club/Game/Exchange UI.
- Keep current NEW USER Claim All: 5 cosmetics across 4 categories (Gold + Amethyst Frame, Entry, Medal, Tag), single grant, original 7-day expiry; frame artwork displays only NEW USER.
- Coin Shop: 12 purchasable frames, owned in Backpack after verified coins debit. Restricted Official/VIP identity packs: 10 roles × 4 cosmetics, server-verified/admin-granted only. CP cosmetics **excluded** from this integration.
- Test on a **new Android staging APK** built from the integration commit. Verify actual profile layout, GIF animations, NEW USER Claim, Coin Shop Buy/Equip, role locks, Club/Games/Exchange, Google sign-in. A successful compile does not prove visual/device QA.
- Separate staging DB/Worker from production. Do not publish to Play or merge to main without signed APK QA and explicit release review.
- On each new Sharika task: compare the target branch to the *current* newest integrated branch and rebase/merge any intervening changes first. Reject any build that reverts the reference profile markers.

# UI migration: progress

## Street look (D67, branch `ui/street-home` from `75602d4`)
| Part | Status |
|---|---|
| Home, tabs, animation switches, skeletons, one-time tip | **Built** (2026-12-28), local commit only. Screens: visual-diff/street-home/. Checks: `node scripts/ui-migration/test-home-street.mjs` plus the usual gate |
| A posted picture stays a picture; a card only when the card is posted | **Built** (2026-12-28), local commit only: `feedKinds.ts`, `PostComposerSheet.tsx`. Home 20/20, composer and card e2e 6/6, tsc, lint, test:feed, build, check:protected OK; scanner 12/15 = baseline |
| Battery and smoothness on a real phone | Owner |
| Profile, Leaderboard, Garage, card, Settings, scan and New find (D68) | **Built** (2026-12-28), local commit only. Screens: visual-diff/street-home/screens-*.jpg. Checks: `node scripts/ui-migration/test-street-screens.mjs` 8/8, test-home-street 20/20, tsc, lint, build, check:protected OK; scanner 12/15 = baseline. ui e2e run in 4 parts: each failure passed on a rerun (4 from load, the rest after the expected look was updated), except the old "looks (D62): flag off" |
| Pages inside Profile, chat menu, report window (D69) | **Built** (2026-12-28), local commit only. Screens: visual-diff/street-home/profile-pages-light.jpg and -dark.jpg. Checks: test-street-screens 13/13, test-home-street 20/20, tsc, lint, build, check:protected 791/791 OK; scanner 12/15 = baseline; ui e2e in 4 parts: 5 expectations updated to the approved look, only the old "looks (D62): flag off" fails |
| Share sheet and new post screen (D70) | **Built** (2026-12-29), local commit only. Screens: visual-diff/street-home/share-post-light.jpg and -dark.jpg. Checks: test-street-screens 14/14, test-home-street 20/20, feed, scans, rank, onboarding, tsc, lint, build, check:protected 791/791 OK; scanner 12/15 = baseline; ui e2e in 4 parts: 2 page-load timeouts passed on rerun, only the old "looks (D62): flag off" fails |
| Home a bit smaller, Profile end, sign-in and onboarding, map controls, notifications, camera buttons (D71) | **Built** (2026-12-29), local commit only. Screens: visual-diff/street-home/d71-*.jpg. Checks: test-street-screens 17/17, test-home-street 20/20, e2e: every test passed, 12 of them only when run again alone (7 were load timeouts, 4 expected the old look, 1 found the theme bug in D71; the Looks-off test needs `VITE_LOOKS=false`); onboarding, scans, feed, rank, tsc, lint, build OK; scanner 15/15. check:protected fails only on `android/app/src/main/assets/public/`, from the owner's sync |
| Launch card discounts (D72) | **Built** (2026-12-29), not committed. Screens: visual-diff/launch-discount/all-light.jpg and all-dark.jpg. Checks: offline launch tests 43/43, cheat report SQL on made-up rows, ui e2e in 4 parts: 98/104, then the other 6 passed when run again alone (5 page reloads; the Looks-off test needs `VITE_LOOKS=false`); street 17/17, Home 20/20, scanner 15/15, onboarding, scans, feed, rank, funnel, tsc, lint, build OK. check:protected fails only on the owner's Android sync. Not tried with a real Play offer: needs the three offers in Play and one test purchase per card |
| Cut-out cars | Not started, waiting for the owner |
| The 3 old scanner test failures | Fixed 2026-12-29 (window 13; guard opened by the owner; `--no-verify` and re-protect on the owner's OK): scanner tests 15/15. API rebuilt by the owner; Haiku tests on the built file 84/84. Next: the owner pushes, tries real cars on a preview, then releases |

## Plain light redesign (D49, branch `ui/redesign-light` from `2b6a687`; plan `redesign/PLAN.md`)
| Phase | What | Status |
|---|---|---|
| 0 | Records (D49, rules), card sample, before screenshots | **Done** (b7b094d) |
| 1 | Theme switch (light default), tokens, Manrope everywhere | **Done** (2026-11-29): tsc, lint, build OK; contrast 54/54 (both themes); e2e part 1 35/35, part 2 35/35 after the chat bubble colour assertion was moved to the D49 colours; new theme test PASS; scanner 12/15 = baseline; check:protected OK. Screens: docs/ui-migration/visual-diff/redesign/phase1-light/ |
| 2 | Home: no glow or aura, fewer boxes, bigger text, carousel lag | **Done** (3e82786): AmbientGlow and HeroCardAura no longer rendered; rows instead of boxes; flat carousel (no rotateY, perspective or brightness filter). Frame-time measurement on a phone still to do (owner checklist) |
| 3 | Camera button and scan overlay simplified | **Done** (2026-11-29): solid camera button; overlay without Target locked, 3/5, part tags; plain reticle and live view. Gate for phases 2-3: tsc, lint, build OK; e2e 36/36 + 35/35; scanner 12/15 = baseline; check:protected OK. Screens: visual-diff/redesign/phase3-light/ |
| 4 | Cards (sample A) | **Done** (2026-11-29): RelicCard plain (photo on top, make caps, model bold, thin bars, rarity dot + XP; mythic yellow border); no torn frame, glow or sparkles; Home carousel uses the compact card ~12% smaller. Gate: tsc, lint, build OK; e2e 35/36 + 35/35, the one failure (streak countdown tick) passed 2/2 on rerun (timing); scanner 12/15 = baseline; check:protected OK. Screens: visual-diff/redesign/phase4-light/, phase4-dark/ |
| 5a | Garage, reveal, card detail, old header | **Done** (2026-11-29): converted with scripts/ui-migration/redesign-theme-convert.cjs (COLORS -> THEME) and redesign-class-convert.cjs (dark Tailwind classes -> theme variables), then hand fixes. Gate: lint, build OK; e2e 36/36 + 34/35, the one failure (composer draft) passed 2/2 on rerun; scanner 12/15 = baseline; check:protected OK |
| 5b | Feed, Map, Home modals (Mastery tier, timed quest), unboxing reveal | **Done** (2026-11-29): converters + hand fixes (feed empty-state art, map controls, panels and pins plain). Gate: lint, build OK; e2e 36/36 + 35/35; scanner 12/15 = baseline; check:protected OK |
| 5c | Old modals and sheets (20 files: Wrong car? sheet, streak, delete, paywalls, shops, composer, comments, DMs, notifications, vehicle selector, city search, hunts, moderation, old Home header) | **Done** (2026-11-29): converters (class converter extended: light text, gold accents and gold buttons -> theme). Gate: lint, build OK; e2e part 1 35/36 (dev-gallery scan button page-load timeout, passed on rerun), part 2 35/35; scanner 12/15 = baseline; check:protected OK |
| 5d | Old profile modals (settings, customization, badges, public profile), onboarding and sign-in, hunts, media composer, spatial sheet, confetti | **Done** (2026-11-29): converters + fixes (inverted buttons: old white-on-dark text now on-primary; placeholders; selected chips; confetti black, grey, yellow). Gate: lint, build OK; e2e 36/36 + 35/35; scanner 12/15 = baseline; check:protected OK |
| 5+ | Remaining screens one by one (grep `gradient\|glow\|blur\|drop-shadow\|sparkle\|italic\|Cormorant\|Barlow`) | Queued |

**Still dark (not converted yet):** every screen, until its phase is done.

## Work queue (from `APEX_SESSION_PROMPT.md`; update every session)
**Scope changed by the owner on 2026-11-16 (DECISIONS D11).** The rows from 4b on replace the old queue (old items 5–19).

| # | Item | Size | Status |
|---|---|---|---|
| 0 | P1 commit (d): `test:ui:e2e`, contrast check, gallery visual diff | S | **Done** (commit (d), 2026-11-13) |
| 1 | Header icons and Settings (F04) | M | **Done** (2026-11-14). Old-settings code is not deleted: there is no full cutover any more (D4, D11) |
| 2 | Notifications and hunts drawer (F03) | M | **Done** (2026-11-14). In-app only; push is a later backend task (owner, D6) |
| 3 | Streak sheet (F05) | S | **Done** (2026-11-15). Freeze row stays hidden behind a flag (owner, D8) |
| 4 | Your own Profile (F10) | M | **Done** (2026-11-16): name / bio / dream car when set, Settings "Profile appearance" row, one profile under `NEW_UI` (D9, D10) |
| 4b | Other users' profile (F10) | M | **Done** (2026-11-19, D13) |
| 5 | Rank / leaderboards (F10), incl. "Unranked" for a user with no XP or spots (D10) | M | **Done** (2026-11-19, D14). Server read not verified live |
| 6 | Friends and Chat (F10), incl. B-11 | M | **Done** (2026-11-19, D15). Server reads not verified live |
| 7 | Post composer (F07) | L | **Done** (2026-11-19, D16). Migration applied (owner); `COMPOSER_EXTRAS` **on**; "Start a hunt" hidden (B-12) |
| 8 | Share sheet (F09); then show the Profile's share icon (`featureFlags.profileShare`) | S | **Done** (2026-11-19, D17): sheet + public post link (`api/p/[id].js`, live after deploy); Share to story waits for item 9; profile share icon waits for OQ-18 |
| 8b | Map "cars nearby" sheet (F08) | M | **Done** (2026-11-20, D18) |
| 8c | Home fixed in place: type scale (F01), quests spacing (F02), all-quests screen (F06); the old Home level card opens your Profile (D3, D12 c). No Home redesign | M | **v1.2** (owner, 2026-11-22) |
| 9 | New card system (brief §5, F12; also Dial and Pips, D-P1-7), swapped into every place cards appear today; then the Profile placeholders | L | Queued |
| 10 | Card details tabs (F11) | L | Queued |
| 11 | App-side fixes 2a (duplicate guard) and 2b (no repeat XP or quests for a recorded scan); honest reveal labels "Saved to your garage" / "Add to garage" (D1, D12 b) | S | Queued |
| 12 | Map lighter: base, roads, labels brighter; markers stay clear; before / after | S | **v1.2** (owner, 2026-11-22). The capture may load tiles from the app's existing tile host, for this item only (D12 d) |
| 13 | Scanner: "3 scans left today" overlaps "Live Viewfinder"; layout only | S | **v1.2** (owner, 2026-11-22). **Protected file: show the exact change and ask first**; scanner suite must match 12/15 |
| 14 | Performance on a Samsung Galaxy A54: measure first, then fix lag (card after a scan, flips, sheets, scrolling) | M | Queued. No phone or emulator on this PC: the owner tests on the phone from a checklist |
| 14b | Restyle the badge showcase and the Customize window in the new style (D12 a) | S | Queued |
| 15 | Release: `NEW_UI` on for the finished screens, device test checklist, release build | M | Queued. The owner publishes (no push, merge or release from here) |

**Dropped for now (D11):** new Home, Garage redesign, Feed redesign, Scanner skin, Map restyle beyond item 12, logo / app icon / splash, full cutover. Those screens keep the old UI.

## Session log
### 2026-11-19 (2 h, `APEX_SESSION_PROMPT.md`)
Start: branch `ui/replace-v1` at `9dc50db`, `check:protected` OK (693/693).

**Item 4b (other users' profile, F10): done** (this commit; DECISIONS D13).
- **New:** `src/features/profile/PublicProfileScreen.tsx` (full-screen layer, lazy chunk 14.45 kB), `publicProfileData.ts` (data + follow / friend actions + realtime, from the old modal, without its invented values), `PostTile.tsx` (moved out of `ProfileScreen.tsx`, shared), layer styles in `profile.css`.
- **Touched old file (flag-guarded):** `SocialScreen.tsx`: lazy import, the new screen when `NEW_UI` is on, old modal only when it is off. Every place that opened the old modal now opens the new screen.
- **Removed invented values:** the "not found" fallback spotter (level 8, Yokohama, …) → "Profile not found"; read error → message + Retry; stock avatar, "Local Area", card defaults → empty / not shown.
- **Escape / back:** the old moderation window gets its own layer, so Escape closes it before the profile.
- **Visual diff:** `visual-diff/profile.md` (new section, deviations 11–15) with `profile/public-top.png`, `public-full.png`, `public-notfound.png` (new script `capture-public-profile.mjs`). Avatar, level bar, stats strip, buttons, rarest row and grid at your own Profile's positions.
- **Tests:** 2 new e2e tests with a local Supabase REST stub: (1) Feed `@handle` opens the new screen (old modal not rendered); real handle, name, joined date, Spots 48 / Garage 37 (exact total) / Followers 12, no streak tile; rarest = mythic, legendary, epic; 2 posts; no invented values; Follow → Following → Follow with the right inserts / deletes; a failed follow write reverts; friend request send → cancel deletes it; ⋯ opens the moderation window, Escape closes it, Escape closes the profile; Message closes the profile and opens the DM window; (2) not found (no invented spotter), back; read error → Retry → ready; a guest sees no Follow / Message / friend row, an honest line instead. `test:ui:e2e` 33/33.
- **Harness:** `offline-browser.mjs` now closes every non-localhost WebSocket. The capture showed the app trying to reach the production Supabase realtime host; it is blocked and reported as `ws:<host>`.
- **Found on the way:**
  - Changing a fixture user's id makes the once-a-day streak popup open (its "shown" mark is per user id); it opened behind the profile and took the first Escape. Test setup fixed (mark set for the new id).
  - One run had the older streak test fail because the page reloaded mid-test while I ran the build in parallel (fresh state in its screenshot). Not reproduced in the two runs since; do not run builds during `test:ui:e2e`.
  - **Old DM window, user without a photo:** it now gets an empty avatar (the old modal passed a stock photo), so its header shows an empty image until item 6 (Chat) rebuilds it. Its encrypted channel errors offline (expected; allowed in that test only).

**Gate at the end:** tsc 0, lint 0 (no warnings in the changed files), build 0, `test:ui:e2e` 33/33, `test:guard` 107/107 + 4/4, scanner 12/15 = baseline, `check:protected` OK (693/693).
- **Build:** Vite regrouped the shared chunks again (index 1,101.01 + jsx-runtime 341.65 + 7.79 + 1.39 + 0.19); eager JS = **1,452.02 kB** (+0.42 vs 2026-11-16). PublicProfileScreen 14.45 kB, ProfileScreen 7.31 kB.

**Same day, owner: "continue". Item 5 (Rank, F10): done** (its own commit; DECISIONS D14).
- **Found (read-only):** the old Ranks tab and the Profile's "Rank · #N" ranked only the accounts saved on this phone, by XP inside the current level, so a new user was "#1 Global".
- **New:** `src/features/rank/` (`RankBoard.tsx`, `rankData.ts`, `rank.css`; lazy chunk 4.18 kB JS + 1.54 kB CSS). Reads `profiles` (ranked spotters, level then XP, top 200), your position by a count, total XP from the level table; Global / Country / City / Friends; "Unranked" (D10); honest guest, no-place, empty and error states. **Not verified against the live database** (row-level security for a list of profiles; `city` / `country` columns).
- **Touched:** `SocialScreen.tsx` (the Ranks sub-tab renders the board when `NEW_UI` is on), `ProfileScreen.tsx` / `profileData.ts` (Rank button: "Rank · Unranked", your server position, or "Rank"; no longer the phone's list). `socialNav.ts` stays (the button opens the Feed's Ranks sub-tab).
- **Visual diff:** `visual-diff/rank.md` with `rank/rank-screen.png`, `rank/rank-board.png` (new `capture-rank.mjs`); 8 deviations. Profile captures re-taken: only the Rank button text changed ("RANK" for the guest fixture, "RANK · UNRANKED" for the new user); measured positions identical.
- **Tests:** 2 new e2e tests (stubbed REST): Profile Rank → board (old list not rendered), the query (ranked only, level then XP), order, sub line, total XP, podium colours, your row marked, pinned #214 from the count, 64 px rows, City / Country / Friends filters, 0 / 200 rows (`content-visibility: auto`), error → Retry, a row opens the public profile, your row opens your Profile; a new user "Unranked" on both, offline error with no rows, no city → no city read. `test:ui:e2e` 35/35.

**Gate:** tsc 0, lint 0, build 0 (eager JS 1,452.37 kB, +0.35), `test:ui:e2e` 35/35, `test:guard` 107/107 + 4/4, scanner 12/15 = baseline, `check:protected` OK (693/693).

**Same day, owner: "continue with the work". Item 6 (Friends and Chat, F10): done** (its own commit; DECISIONS D15).
- **Found (read-only):** the old Friends tab kept friends and requests on this phone only (`userService.ts`, localStorage), so a request never reached the other person, while profiles used the server's `friend_requests`. Two friend systems. The old DM window loaded the first 50 messages, never the newest, and nothing ever set `read_at`.
- **New:** `src/features/friends/` (`FriendsBoard.tsx`, `friendsData.ts`, `incomingCount.ts`, `friends.css`) and `src/features/chat/` (`ChatScreen.tsx`, `chatData.ts`, `chat.css`). Lazy chunks: FriendsBoard 7.08 kB + friendsData 5.46 kB, ChatScreen 10.69 kB (+ CSS 2.73 / 3.53 kB). Server friends, requests (Accept / Decline / Cancel), Follow / Following, spotter search, live request updates; Chat: latest 100, day labels, Comments-style bubbles, "Seen" / "Sent", marks their messages read, failed send → retry, "…" menu (View profile, Report or block), keyboard offset; honest guest / no-account / empty / error states. **B-11 fixed** (initial when no photo).
- **Touched:** `SocialScreen.tsx` (Friends sub-tab and every "Message" open the new screens when `NEW_UI` is on; the Friends tab badge counts server requests; the Feed column is `w-full` under `NEW_UI`, it shrank to its content with `mx-auto` alone), `Segmented.tsx` + `primitives.css` (optional `badge` count), `RankBoard.tsx` (Friends scope = server friends; a result for another scope is not shown under the new tab for one frame), `rank.css` / `friends.css` (no own background over the Feed's).
- **Visual diff:** `visual-diff/friends.md` with `friends/friends-screen.png`, `friends-board.png`, `friends-requests.png`, `chat-screen.png` (new `capture-friends.mjs`); 9 deviations. Search, segmented control, banner (56, one line), 64 px rows, 30 px pills in 44 px targets, chat header 104, bubbles, composer measured as the mockups. Rank screenshots re-taken (background only).
- **Tests:** 3 new e2e tests (stubbed REST) + 2 updated: Friends (old tab not rendered; server query; counts and badge; banner; sorted 64 px rows; pill 30 / target 44; follow state and insert; Message → new Chat; row → profile; Accept / Decline / Cancel writes; search query and empty result; 0 / 200 rows with `content-visibility`; error → Retry); guest (honest line, phone-only friend not shown, full width); Chat (B-11 initial; history query; mark read; day labels; order; bubble colours / shape / sides; Seen; empty send does nothing; send with nonce → Sent; failed → retry; 44 px composer; menu Escape; View profile). Profile 4b test now expects the new Chat; Rank test reads friends from the server. `test:ui:e2e` 38/38.

**Gate:** tsc 0, lint 0 (no warnings in the changed files), build 0 (eager JS **1,453.53 kB**, +1.16), `test:ui:e2e` 38/38, `test:guard` 107/107 + 4/4, scanner 12/15 = baseline, `check:protected` OK (693/693).

**Same day, owner: "Yes, start item 7". Item 7 (post composer, F07): done** (its own commit; DECISIONS D16).
- **Found (read-only):** the `posts` table holds one photo / video, a caption and `car_id` only; the old Feed composer sent `car_id: null` and, when an upload or write failed, still "posted" on the phone only. Hunts are local mock hunts made at scan time.
- **Owner decision (in chat):** additive SQL migration + rollback + apply guide + read-only checks, not applied by me; all controls built, the ones needing the new columns behind `COMPOSER_EXTRAS`; "Start a hunt" hidden with the server needs listed. Files: `docs/ui-migration/db/migrations/2026-11-19_posts_composer.sql`, `…_rollback.sql`, `db/APPLY_posts_composer.md`. The app writes to `public.posts` (and `public.post_media` with the flag on).
- **Found during the session:** commits `4027da9` and `2d2c953` on this branch came from another session (not this one): they committed the migration files unchanged, narrowed the `db/` guard glob to `record_car_scan.sql`, moved `GUARD_COMMIT`, and say the migration was applied to the live project through a Supabase connector. Not verified here (offline rule); `COMPOSER_EXTRAS` stays off until the owner confirms (OQ-16). The narrowing makes one guard self-test case fail (OQ-17, guard tooling, not changed).
- **New:** `src/features/composer/` (`PostComposerSheet.tsx`, `composerData.ts`, `composerLoader.ts`, `composer.css`; lazy chunk 25.61 kB JS + 7.60 kB CSS, loaded on pointerdown, kept mounted after the first open), `isComposerExtrasEnabled()` in `src/ui/flags.ts`.
- **Touched:** `SocialScreen.tsx` (Upload and both "+" open the new composer under `NEW_UI`; the old create sheet is unchanged with it off), `AppHeader.tsx` (Upload preloads the chunk on pointerdown).
- **Fixed while testing:** a picked @ / # suggestion put the caret back one frame later, so fast typing landed before it ("fer#"); the caret is now set right after the text update. Suggestions show only while typing in the caption.
- **Visual diff:** `visual-diff/composer.md` with `composer/composer-top.png`, `composer-full.png`, `composer-discard.png` (new `capture-composer.mjs`); 9 deviations.
- **Tests:** 3 new e2e tests (stubbed storage + REST) + 1 updated (header Upload → new composer): flag off (one item, no extras, GIF rejected, upload path, 500 limit inline, highlights, unsynced card not linkable, failed post keeps everything, header pill posts, only today's columns, feed entry with the card); flag on (2 items, crop and alt per item, @ server and # garage suggestions, location from privacy incl. hidden, sharing / comments / visibility written, 5-minute location delay, post_media rows, failed post_media deletes the post); draft / discard / Escape / guest. `test:ui:e2e` 41/41.

**Gate:** tsc 0, lint 0 (no warnings in the changed files), build 0 (eager JS **1,454.33 kB**, +0.80), `test:ui:e2e` 41/41, `test:guard` 107/107 + **3/4** (OQ-17, from `4027da9`), scanner 12/15 = baseline, `check:protected` OK (693/693).

**Same day, owner: migration applied (checked the 7 columns and `post_media`); turn `COMPOSER_EXTRAS` on and test; OQ-17 fix approved; continue with item 8.** (own commit)
- `COMPOSER_EXTRAS` on by default (`src/ui/flags.ts`; off with `VITE_COMPOSER_EXTRAS=false` or localStorage "0"). Capture script no longer sets it.
- **Extra controls tested** (offline, stubbed storage + REST): existing extras test now runs on the default; new test: 11 picked → 10 kept with the limit message, Add hidden at 10, remove (stored files deleted), drag to reorder written in the new order (`post_media` order and `posts.media_url` = new first item), exact location → precision "exact", 15-minute delay. The off path keeps its own test (flag "0").
- **Found and changed:** Reorder now tracks items by their stable key instead of the item object (each crop / alt edit replaces the object). The first test failure was the test's own: typing the alt text scrolls the sheet, so the photos were off screen when it dragged.
- **OQ-17:** guard self-test case replaced as approved; `test:guard` 107/107 + 5/5.
- **Gate:** tsc 0, lint 0, build 0 (eager JS 1,454.33 kB, unchanged), `test:ui:e2e` 42/42, `test:guard` 107/107 + 5/5, scanner 12/15 = baseline, `check:protected` OK (693/693).

**Item 8 (share sheet, F09): done** (its own commit; DECISIONS D17).
- **Found (read-only):** the old Share called `navigator.share` with the app's own `localhost` address, and the Android WebView usually lacks `navigator.share`, so it did nothing; `@capacitor/share` was installed but unused; no public post link and no story export existed.
- **Owner decisions (in chat):** post links as a Vercel function; Share to story hidden until item 9.
- **New:** `api/p/[id].js` (public post preview with link-preview tags; anon key + RLS; `allow_sharing`; escaped; storage images only; hand-written, no build step; `vercel.json` unchanged; live after deploy), `scripts/ui-migration/test-post-preview.mjs` (9 offline tests), `src/features/share/` (`ShareSheet.tsx`, `shareData.ts`, `shareBridge.ts`, `share.css`; lazy chunk 6.47 kB JS + 1.06 kB CSS, loaded on pointerdown).
- **Touched:** `FeedScrollList.tsx` (Share named "Share"; under `NEW_UI` it opens the new sheet), `SocialScreen.tsx` (hosts the sheet).
- **Visual record:** `visual-diff/share.md` with `share/share-sheet.png`, `share-friends.png` (new `capture-share.mjs`; no PNG mockup, measured against the Feed mockup's markup: padding 20 / 20 / 32, title 22 px, rows 56 px).
- **Tests:** 2 new e2e tests (accessible name, rows, no Share to story; Copy link to the clipboard, the fallback, a failure that keeps the sheet; More… shared with the link, cancelled without an error, failed with a toast, unsupported → copied; Escape; Send to a friend: failure toast, then a DM with the link and a nonce; sharing switched off; a phone-only post without a link). `test:ui:e2e` 44/44. Not covered offline: the native Capacitor share path (check on the phone); the 100 ms open target was not measured on a release build.
- **Open:** OQ-18 (profile link for the Profile's share icon).
- **Owner follow-up (same day):** the unavailable page is a calm "This post isn't available" (not an error); "Get Apex" (Play Store) on both pages; no location or time anywhere. Post-link tests 11/11; pages rendered to `visual-diff/share/post-link*.png`.

**Gate:** tsc 0, lint 0, build 0 (eager JS **1,455.05 kB**, +0.72), `test:ui:e2e` 44/44, post-link 11/11 (after the follow-up), `test:guard` 107/107 + 5/5, scanner 12/15 = baseline, `check:protected` OK (693/693).

### 2026-11-20 (owner: "continue from where you left off"; item 8b)
Start: branch `ui/replace-v1` at `5c26d99`, tree clean, `check:protected` OK.

**Item 8b (Map "Nearby cars" sheet, F08): done** (its own commit; DECISIONS D18).
- **Found (read-only):** the old "Found nearby" panel was a fixed box of 3 cards (no drag, scroll or dismiss), shown only without an active hunt; a separate hunt banner otherwise.
- **New:** `src/features/map/` (`NearbySheet.tsx`, `nearbyData.ts`, `nearby.css`; lazy). Snaps peek 112 / half 50 % / full = area − 164 px (the old Map header stays visible); handle / header drag with `touch-action: none` only there; nearest-snap or one-step flick; list scrolls only at full, contained; pull down at the list top collapses; Escape / Android back collapse one step; header button steps through. Rows: hunts first (countdown), then cars nearest first; coarse times on purpose (privacy); filters All / Hunts / Legendary+ / Epic / Rare / Uncommon / Common.
- **Touched:** `MapScreen.tsx` (under `NEW_UI` the sheet replaces the old panel and hunt banner; a car row pans the map and opens the existing spot card, a hunt row opens the hunt).
- **Visual diff:** `visual-diff/nearby.md` with `nearby/nearby-peek.png`, `nearby-half.png`, `nearby-full.png` (new `capture-nearby.mjs`); 7 deviations.
- **Tests:** 2 new e2e tests (drag peek → half → full, slow and flick; list not scrollable at half, scrolls at full; pull down at the top collapses; Escape and back; rows, coarse times, filters, car → spot card, hunt → hunt window, empty state, 320×640 and 430×932). The runner can now run one half (`UI_E2E_PART=1` / `2`): the full suite outgrew one 10-minute run.
- **Found during the session:** another session worked in this tree at the same time (its commit `8ac53a5`, media shrinking); I stopped, the owner confirmed it stopped, then I continued. Its run showed my 2 map tests failing: (1) my test data put 2 of 24 cards just over 3 km away (the "22 within 3 km" was right; cards moved closer); (2) a re-seed waited for "peek" while the sheet was still at "half" from the previous step (the seed now steps it back with Escape). Both test-side; the sheet was not changed for them. The next runs found one real bug: with a mouse, pulling down at the list top ended with a click that opened the row under the pointer (the click after a pull is now ignored); and three more test-side issues (a page scroll between two measurements at 320×640, a measurement during the slide, `innerText` on a row skipped by `content-visibility`).

**Gate:** tsc 0, lint 0 (no warnings in the changed files), build 0 (eager JS **1,458.10 kB**, including the other session's `8ac53a5`; the sheet is a lazy 8.21 kB chunk), `test:ui:e2e` 46/46 (part 1 23/23, part 2 23/23), post-link 11/11, `test:guard` 107/107 + 5/5, scanner 12/15 = baseline, `check:protected` OK (693/693).

**Same day, owner follow-ups on the map sheet** (own small commit; DECISIONS D18):
- (1) "AUTH: …" debug badge: `App.tsx` loads it only in dev builds; the release build (`dist/`) and the Android copy contain no trace of it (checked by text search).
- (2) An empty list puts the sheet back at peek.
- (3) Location switch: "~1 km" → "Approx.", with honest descriptions. **Not done as asked:** the 15- / 5-minute delays and 800 m–2.5 km are not implemented anywhere (the switch only draws your own position on your own map), so no label claims them: OQ-19.
- (4) A searched city is the reference point for distances, count and order; the count names it ("0 within 3 km of Tokyo").
- **Tests:** 1 new e2e test; `test:ui:e2e` 47/47 (part 1 24/24, part 2 23/23). **Gate:** tsc 0, lint 0, build 0 (eager JS 1,457.93 kB), `test:guard` 107/107 + 5/5, scanner 12/15 = baseline, `check:protected` OK.

**Same day, owner: "Yes, plan it" (OQ-19).** Plan written: `docs/ui-migration/PLAN_location_delays.md` (what is shared today, the server design, 6 steps with approvals, decisions A–D). Found while planning: B-13 (the record path can upload an exact, unblurred position in a rare fallback; protected, not changed). Nothing built.

**Same day, owner decisions on the location plan (DECISIONS D19):** Exact removed from public sharing (public = Approx. 800 m–2.5 km after 5 min, or Hidden); A = the Map switch becomes the sharing setting; B = step 2 approved (protected diff shown first); C = existing spots left; D = pg_cron. Written into DECISIONS D19 and the plan file. Owner: "Stop starting new work." Session stopped here; nothing built for the location plan.

**Where to resume (2026-11-20, branch `ui/replace-v1`, last commit = this docs commit, tree clean apart from the untracked owner folders):**
1. **Location plan (D19), step 1 next:** write `docs/ui-migration/db/migrations/<date>_location_sharing.sql` + rollback + apply guide + read-only checks: `profiles.location_sharing` (`approx` / `hidden`, default `approx`), `spot_locations` and `post_locations` (owner-only RLS), the `garage` BEFORE INSERT trigger (ring 800–2500 m picked once, `publish_at` = +5 min, hidden = no point), the `pg_cron` job (every minute; the owner enables the extension). Do not apply it. Then step 2: prepare the exact diff for `ScannerModal.tsx`, the store record path and `components/scanner/PostComposer.tsx` (true position, B-13 fix) and **show it to the owner before editing**; scanner regression must stay 12/15. Steps 3–6 as in the plan.
2. **Or the UI queue: item 8c, Home fixed in place** (below), if the owner prefers.
3. Still open: OQ-18 (profile link for the Profile's share icon).

**Exact next step: item 8c, Home fixed in place (F01 type scale, F02 quests spacing, F06 all-quests screen; the old Home level card opens your Profile).** Read F01, F02, F06 in `APEX_UI_FIX_BRIEF.md` and `png/QuestsAll.png`. Open: OQ-18 (profile link for the Profile's share icon).

### 2026-11-20, later session (`APEX_NEXT_SESSION_PROMPT.md` Part A; owner: "Do A1 first if it isn't done yet", then build A2 from D19 and the plan; time not given)
Start: branch `ui/replace-v1` at `60e2d28`, `check:protected` OK (693/693). Untracked at start, not touched: the owner folders plus `docs/store/ios/` and `APEX_NEXT_SESSION_PROMPT.md` (new since the last log; not made by this session).

**A1 (image upload fallback): done** (its own commit; DECISIONS D21). A photo the browser cannot decode is no longer uploaded as the original (full size, with its EXIF): the new composer drops the item with "This photo format isn't supported — try a JPEG or a screenshot"; the old Feed composer stops with the same message. Files: `src/features/media/prepareImage.ts`, `src/features/composer/composerData.ts`, `PostComposerSheet.tsx`, `src/components/social/MediaPostComposerModal.tsx`; e2e fixture is now a real 16 × 12 JPEG plus an undecodable one.
- **Gate:** tsc 0, lint 0, build 0, `test:ui:e2e` part 1 24/24; part 2 **23/23** (run 4). Runs 1–3 had 1, 1 and 2 failures, a different test each time (map flick, streak claim, public-profile offline, rank offline), none in A1 code; run 3's evidence shows the page reloading mid-test. I was editing files in the repo during runs 1–3 (the dev server apparently reloads on any file change, as in the 2026-11-19 note); run 4, with no edits, was clean. **Rule for later sessions: edit nothing in the repo while `test:ui:e2e` runs.** All 4 composer tests passed in every run. `test:guard` 107/107 + 5/5, post-link 11/11, scanner 12/15 = baseline, `check:protected` OK (693/693).

**A2 (location privacy), step 1 written, not applied** (its own commit; DECISIONS D20):
- `db/migrations/2026-11-20_location_sharing.sql` + `_rollback.sql`, guide `db/APPLY_location_sharing.md` (steps, 9 read-only checks), self-test `db/checks/2026-11-20_location_sharing_selftest.sql` (rollback-only, 11 checks), optional `…_legacy_hidden.sql` / `…_legacy_reblur.sql` with rollbacks.
- **Not run anywhere:** no database access (offline rule) and no local Postgres. The owner's self-test run is the first execution (OQ-20 c offers PGlite).
- **Found:** B-14 (the store's direct garage upsert sends coordinates for Hidden spots), B-15 (the phone blur is reversible: offline check `scripts/ui-migration/check-legacy-blur.mjs`, 5/5 positions recovered to 2–6 m among 5–16 candidates). B-13 and B-14 are fixed by the migration itself, once applied. OQ-20 (f): `sighting_contributions` geohash-5 for the A4 audit.
- **Step 2** (protected `ScannerModal.tsx`, store record path, `PostComposer.tsx`): exact diff in `proposals/A2_step2_protected_diff.md`, **not applied**, waiting for the owner's OK (OQ-20 d).

**Same day, owner decisions:** re-blur all old spots (required step, corrects D19 C); PGlite approved (dev only): `test-location-sql.mjs` 45/45, self-test passes offline. A2 step 1 committed (`deaf46f`). Step 2 not applied: the diff as written still sends coordinates for Hidden from the phone (fails the owner's B-14 condition; two more store lines needed) and the project deny rules block edits to `ScannerModal.tsx` / `useApexStore.ts` (owner to lift).
**Owner applied `2026-11-20_location_sharing.sql` in the SQL editor (2026-11-20; result `schedule = 1`, i.e. the last statement ran, so the whole transaction committed).** From now on new spots are delayed 5 minutes and blurred 0.8–2.5 km on the server. Not yet run: the one-row check, the self-test, `…_legacy_hidden.sql`, `…_legacy_reblur.sql`.
- **One-row check (owner):** all as expected; 11 profiles `approx`; `c8` = 0 (no old Hidden spot with a point, so `…_legacy_hidden.sql` changes nothing), `c9` = 7 (old reversible points).
- **Self-test, first run (owner): failed inside `record_car_scan`** (`column "image_hash" does not exist`): **B-5 confirmed live**, not a migration problem; nothing saved. The self-test now writes test cards the way the app does (a template from a real garage row, direct insert / upsert) and only reports the RPC (T12). Offline: `test-location-sql.mjs` 51/51, including a run on the live 22-column garage shape, where it passes and reports the broken RPC.
- **Self-test, second run (owner, live): `APEX SELF-TEST PASSED: 11 checks (ring 812 - 2500 m)`, scan RPC reported as failing (B-5).** Then `…_legacy_reblur.sql` ran ("Success. No rows returned"). `…_legacy_hidden.sql` skipped (c8 = 0, nothing to do). One-row check afterwards (owner): everything as before, all c7 = 0, c8 = 0, **c9 = 0**. **A2 server part (step 1) is live and verified.**

**A2 app side (owner: "App side first"): done** (its own commit; DECISIONS D22). After the restart: gate tsc 0, lint 0, build 0 (main `index` chunk 1,223.18 kB, +7.35 kB: the two privacy modules load with the Map and Settings), `test:ui:e2e` part 1 24/24, part 2 24/24 (after two fixes, below), `test:guard` 107/107 + 5/5, post-link 11/11, SQL 51/51, scanner 12/15 = baseline, `check:protected` OK (693/693).
- **Fixed during the gate:** (1) an old screen's `exact` was not put right when Approx. was already the setting (the sync now normalises the old field); (2) the map-sheet flick test failed for the second time (also on A1 run 1, before any map change): a 52 px flick only counts above 500 px/s, and a loaded machine delivers the mouse events too slowly. The sheet was not changed; the test now tries the flick up to 3 times and still fails on a two-step jump.
- The Bash tool works again after the restart. New: `scripts/ui-migration/gate.ps1` runs the gate steps, outputs in `docs/ui-migration/test-runs/gate/` (untracked).

**Protected-change window 1 planned, NOT applied** (owner: plan step 2 + B-5 in one window, show diffs first): `proposals/PROTECTED_WINDOW_1.md` (exact diffs for `ScannerModal.tsx`, `useApexStore.ts` (5 places: scan-time call without position, Hidden saves without position in both upsert paths, `specs.locationSharing`, no second XP award = 2b; quests optional), `scanner/PostComposer.tsx` (not protected), `ui/flags.ts`; order; re-protect = new checksums + BASE_COMMIT moved, then GUARD_COMMIT). B-5 migration `db/migrations/2026-11-21_record_car_scan_columns.sql` + rollback + `db/APPLY_record_car_scan_columns.md`, tested in PGlite (18/18, file 69/69). **Found while planning:** the scan-time path (`onScanCompleted`) sends the position before you choose Hidden (harmless today only because the RPC fails); fixing B-5 alone would double XP on the phone (2b). Waiting for the owner's answers (section 3) and the guard. Then A3.
**2026-11-21, owner:** approved as recommended + the quest fix; release first, then B-5 (D23). Guard-lift steps in the plan's section 5a (deny lines 18 and 32 of `.claude/settings.json`, `# ` before lines 32 and 48 of `PROTECTED_FILES.md`, restart). Read-only XP query on the live database: 3 users lost scan XP (phone showed 3,750 in total; server base XP owed 4,350 by server rarity without duplicates, 6,000 by phone-written rarity); back-fill proposed in OQ-21, not built. **Next:** the window, after "guard lifted"; then A3.

**2026-11-21, protected-change window 1: applied** (owner "guard lifted"; D23). Start commit `1cbc949`.
- **Guard lift corrected first:** the owner's edit had removed the deny line for `src/types/apex.ts` (my instructions gave line numbers; deleting line 18 first shifted line 32) and put `#` at the end of the two list lines (still protected). Both guard files were restored and re-edited by text, exactly as section 5a; the hook then allowed exactly the two files and still denied `types/apex.ts` and `privacyPipeline.ts`.
- **Applied exactly as planned:** `ScannerModal.tsx` (measured position when `isServerLocationSharingLive()`), `useApexStore.ts` (a) no position at scan time, (b) Hidden save without position + (c) in the unsaved-cards sync, `specs.locationSharing`, (d) 2b no second XP award for a server-recorded scan, (e) quests counted once; `scanner/PostComposer.tsx` (Approx. / Hidden, honest labels, default = saved setting, Exact removed); `ui/flags.ts`. Nothing else.
- **Checks:** scanner suite 12/15 = baseline; coordinate-log search over `src/` and `api/`: no `console.*` prints a position or a whole card / payload / row; tsc 0, lint 0, build 0; `test:ui:e2e` 25/25 + 24/24 (new "scan record path (window 1)" test: scan-time call without position, Approx. save with position and `specs.locationSharing: approx`, Hidden save without, XP and quests once for a recorded scan, once for an unrecorded one); post-link 11/11; SQL 69/69; `test:guard` 104/107 while lifted (the 3 cases that check exactly these two files), **107/107 + 5/5 after the guard was put back**. Not covered by a test: the post-a-spot screen's rendering (it opens only after a real scan; typecheck only).
- **Guard put back** inside the window (`git checkout -- .claude/settings.json docs/ui-migration/PROTECTED_FILES.md`), before any commit.
- Commits: A (this code, `--no-verify` on the owner's approval), B (re-protect: new checksums, BASE_COMMIT → A), C (GUARD_COMMIT → B).
- **B-5 not applied** (release first; `db/APPLY_record_car_scan_columns.md`). Then the XP back-fill decision (OQ-21). **Next: A3.**
- Commits: A `18319fc`, B `47c90b6`, C `704b73e`; `check:protected` OK (693/693), guard files identical to HEAD.

**Session end 2026-11-21 (owner: "wrap up for tonight").** The three accounts with lost scan XP are the owner's own (OQ-21): no real user affected; back-fill optional.

### 2026-11-21, later: A3 committed; A4, A5 proposal and Part B written (uncommitted at the end of that session)
(See DECISIONS D24, D25; A3 = `4b6707a`.)

### 2026-11-21, review of A3 / A4 and the 11 fixes (owner: review only, then "fix plan, in this order …")
Start: `4b6707a`, `check:protected` OK. **Review (read-only):** 12 issues (SECURITY_AUDIT §9, R1–R11 + the Part C
webhook notes). **Owner's order:** commit A4 as it is, then fixes 1–11, one commit each; protected files as exact diffs
only; migrations additive, PGlite-tested, rollback + guide, owner applies; RevenueCat notes into Part C; check the live
chat and sign-up functions before anything is applied (DECISIONS D26).
- **Live checks (read-only catalog, owner-requested):** L8 chat fix safe (`get_or_create_direct_conversation` never
  calls `is_conversation_member`); `handle_new_user` cannot raise stats (fixed values) but copied any avatar (fix 8).
  **A3 and A4 are not applied live**, so the fixes changed those two files in place.
- **Commits:** A4 `bab47ac` · fix 1 `c9ebd47` (ingest retired: window-2 diff) · fix 2 `b32c892` (guest caps, guest pool,
  per-IP cap, savepoint) · fix 3 `9a2bd62` (parser revoked, card write limits, 6 MB cap) · fix 4 `01373a1` (no mock
  purchases; app) · fix 5 `9a07c0f` (full photo cleaning JPEG / PNG / WebP, uncleanable not stored, honest report) ·
  fix 6 `5f5b518` (upload limits by size / declared type, atomic trigger) · fix 7 `38d8e1c` (insert allowlist, no
  self-delete) · fix 8 `f3d968b` (scan count / Pro out of profiles, avatars only from our storage; app) · fix 9 `655f867`
  (missions endpoint through the atomic RPC) · fix 10 `de674ad` (read-only owner switches; why no read counter) · fix 11
  `6e424b6` (IP header trusted only after a self-test) · Part C notes `e26fb1b`.
- **Gate at the end (final state):** tsc 0, lint 0, build 0, `test:ui:e2e` part 1 26/26 + part 2 25/25, post-link
  12/12, missions claim 13/13, SQL 69/69 (location) + 145/145 (cost guards) + 80/80 (security fixes), scanner 12/15 =
  baseline, `test:guard` 106/107 (OQ-24, stale case, pre-existing) + 5/5, `check:protected` OK (693/693).
- **Not provable offline (written down):** real concurrency (row locks reasoned), Storage's live write path (simulated
  from its source), which IP header Supabase passes (owner self-test), Vercel deploys.

### 2026-11-21, owner applied A3 + A4 on the live project (SQL editor; files of `13d9cb1`, unchanged in later commits)
Applied in the order of WHERE TO RESUME step 1. Nothing was applied by Claude; the checks below are the owner's.
1. **`2026-11-21_cost_guards.sql`**: owner reports the guide's check as expected.
2. **Client IP:** the self-test ran; `apex_settings.client_ip_source` = **`cf-connecting-ip`** (owner pasted the value),
   so per-IP limits are on. The first self-test calls failed with "Invalid API key" because a masked key was pasted;
   the project's legacy anon key is valid and the same as in the repo. `used_now` after the switch: not reported.
3. **`2026-11-21_security_fixes.sql` + optional `…_storage_list.sql` + optional `…_legacy_exif.sql`**: check row
   pasted: `2, 1, 0, true, 0, false, false` = expected (both triggers, own-folder list policy, public list policy gone,
   chat check hardened, no stored card photo with metadata, parser not callable by anon / authenticated).
   Then **`2026-11-21_cost_guards_legacy_avatars.sql`** ("Success. No rows returned"); owner reports its check as
   expected (no `outside_link`, profile guard back on).
4. **`2026-11-21_read_limits.sql`** + switch-on (`pgrst.db_pre_request`): owner reports the check as expected
   (`1, true, false, true`) and "everything as it should be".
**Live now:** analyze limits across instances, profile guard, write / card / upload limits, per-IP limits on
`cf-connecting-ip`, photo metadata cleaning, receiver-only friend accept, hardened chat check, no bucket listing, the
read switches. **Not yet:** the per-user daily scan cap and the global budget for signed-in scans (window 2).
**Verified by Claude (read-only catalog + counts, same day):** the migration files are unchanged since `13d9cb1`;
every function in its newest form (8-argument quota, avatar rule, private counters, IP setting), all 12 triggers, the
policies (public bucket listing gone), `client_ip_source` = `cf-connecting-ip`, read switches at their defaults, the
hook on; photo report 13 / 13 clean; profile photos 11 / 11 empty. **First use not seen yet:** `apex_rate_counters` was
empty and the API logs showed no service-role request, so no scan has run since the apply; one scan confirms it
(OPEN_QUESTIONS OQ-A3 update).

### 2026-11-22 (owner: 10 h, weekly usage limited; start `8397403`, `check:protected` OK 693/693, tree clean)
**Owner's order today:** protected-change window 2 (owner lifts the guard) + one quick re-review → Part C core
(paywall, server Pro via the RevenueCat webhook, free 10 / Pro 30 scan cap) → creator attribution if time allows →
stop and report remaining usage. One gate per finished part. Part B drafts exist since `bab47ac`; touched again only
where Part C changes what the app does (subscriptions, referral).
**Moved to v1.2 (owner, 2026-11-22):** Part D UI items 8c (Home fixed in place), 12 (lighter map), 13 (scanner text
overlap), OQ-18 profile link; and A5 (age confirmation / minors rules, OQ-22) incl. its build work.
**Release blockers that stay in v1 (owner):** L1 (account deletion really deletes, incl. files) and L6 (profile
columns readable by everyone) must be done before release, even if after Pro.
Window 2 anchors checked against the code at `8397403`: all four files still match the proposal's text.

**Protected-change window 2: applied** (owner "guard lifted"; DECISIONS D27). Commits A `c66f192` (code + test,
`--no-verify`), B `aede16e` (checksums, BASE_COMMIT), C `ea131c0` (GUARD_COMMIT). Guard put back before the gate.
- Kill-switch fix inside the lifted files (`GLOBAL_DAILY_SCAN_BUDGET=0` gave 500 through `pipelineConfig`).
- **Gate:** tsc 0, lint 0, build 0, `test:ui:e2e` 26/26 + 25/25, post-link 12/12, claim 13/13, SQL 69/69 + 145/145 +
  80/80, new `test-scan-quota.mjs` 35/35, scanner 12/15 = baseline, `test:guard` 106/107 (OQ-24, pre-existing) + 5/5,
  `check:protected` OK (693/693) after C.
- **Owner:** deploy to Vercel for the server part (ingest 410, quota); the phone part (gate 10, busy text) ships with
  the next app release. Until deployed, `/api/scans/ingest` stays open.
- **Found for Part C:** `isPremium` = +10 % XP per scan in the protected store (D27); Pro must not set it until removed.

**Part C core: done** (`69ca0a2`, DECISIONS D28). Migration `2026-11-22_apex_pro.sql` (+ rollback, `db/APPLY_apex_pro.md`;
**not applied**), webhook `api/revenuecat-webhook.js`, `src/features/pro/` (billing adapter, server Pro status, paywall
sheet portalled to body), Settings "Apex Pro" row + scan-limit button, all behind `PRO_BILLING` (off). RevenueCat
`@revenuecat/purchases-capacitor` 14.1.0 installed (owner OK); `npx cap sync` blocked by the guard → owner runs it.
Window 3 written, not applied (`proposals/PROTECTED_WINDOW_3.md`: remove the +10 % XP so Pro can set `isPremium`).
Found in testing: the paywall opened behind Settings (fixed by the portal).
**Creator attribution: server + app done, Android plugin proposed** (this commit, D29): `2026-11-22_creator_attribution.sql`
(`attach_referral`; not applied), `src/features/pro/referral.ts`, Creator Code field on the paywall,
`proposals/ANDROID_INSTALL_REFERRER.md` (needs the owner's OK; MainActivity is not in this repo).
**Gate (final):** tsc 0, lint 0, build 0 (paywall lazy 6–7 kB), `test:ui:e2e` 26/26 + 26/26, post-link, claim, SQL
location / cost / security all passing, scan quota 35/35, Pro SQL 49/49, creator SQL 24/24, webhook 31/31, scanner
12/15 = baseline, `test:guard` 106/107 (OQ-24) + 5/5, `check:protected` OK (693/693).

**L1 + L6 (owner: "Start L1 + L6"; DECISIONS D30):** L1 done in code (endpoint deletes files, then data, verifies,
200 only then; CORS; Settings shows a failure and keeps you signed in). L6: `get_my_profile.sql` (step 1) +
`profile_columns.sql` (step 2) written, **not applied**; the store's two own-profile reads added to window 3;
`userService.ts` no longer reads other users' private columns. Guide: `db/APPLY_profile_columns.md`.
Tests: `test-account-delete.mjs` 23/23, `test-profile-columns-sql.mjs` 28/28, e2e "account deletion (L1)";
`test:ui:e2e` 27/27 + 26/26. One PGlite crash in the gate (WASM assertion), same test 28/28 on two reruns.
**Found:** a `npx cap sync android` run outside this session (11:52 / 12:09) changed protected Android assets; owner chose
"revert, re-sync later" and ran `git checkout -- android/` + `git clean` (the guard blocks both for Claude: OQ-24);
`check:protected` OK afterwards. **Re-run `npx cap sync android` at the release build.**

**Protected-change window 3: applied** (D31): XP bonus removed, own profile through `get_my_profile()`, Pro sets
`isPremium`. **`get_my_profile.sql` must be live before this build ships.** Commits A / B / C below in git log.

### 2026-11-26 (owner + tester feedback)
Release guard in Downloads\Apex-main (D35); legal pages v2.0 + real deletion request (84728fd); friends' scans on the
Map (2f18e99, D36); paywall 15 s limit with the reason shown (c7c244d); Android back = previous tab / closes scanner /
"press again to exit" on Home (a25abf7, D37); card/Home performance (f3931e9, D38: no device measurement here);
deleting a post now deletes the server row, media rows and own files (D39; the store's delete targeted a
non-existent `feed_posts` table). **Not done:** device check of the lag, the RevenueCat reason (needs the next build),
Feed / Friends / Leaderboard / Chat check against the live data, Home typography (F01).

## WHERE TO RESUME (2026-11-22 end)
1. **Owner:** deploy to Vercel (window 2 server part + webhook); apply `2026-11-22_apex_pro.sql` then
   `…_creator_attribution.sql` (`db/APPLY_apex_pro.md`), set `REVENUECAT_WEBHOOK_AUTH`, RevenueCat webhook + test event.
2. **Window 3** (owner lifts the guard for `useApexStore.ts`): remove the XP bonus, Pro sets `isPremium`. Required
   before `PRO_BILLING` goes on in any release.
3. **Android referrer plugin** (owner OK; on the build machine), `npx cap sync android`, internal-testing build with
   the `goog_` key, licence-tester device test (C8.5).
4. **Before release (v1):** deploy L1; apply L6 step 1 before the window 3 build, step 2 once old builds are gone;
   the 13 sign-in accounts without a profile (owner, Auth dashboard). Then C7 payout report, Pro badge / accent themes / custom title (C3), onboarding Creator Code field.
5. **v1.2:** Part D UI items 8c, 12, 13, OQ-18 profile link; A5.

## WHERE TO RESUME (next session, from `APEX_NEXT_SESSION_PROMPT.md`)
Branch `ui/replace-v1`, last commit = this progress commit, tree clean apart from the untracked owner folders.
Start as §1 says: read the docs, `git status --short`, `npm run check:protected`, then:
1. ~~Owner applies~~ **Done 2026-11-21** (session log above): cost guards, Client IP = `cf-connecting-ip`, security
   fixes with both optional files, legacy avatars, read limits with the switch-on step.
2. **Protected-change window 2** (`proposals/PROTECTED_WINDOW_2.md`): retire `/api/scans/ingest` (3.0), the scan quota
   with guest / IP caps in `/api/analyze` (3.1, 3.2), phone gate 3 → 10, optional busy text. Owner lifts the guard by the
   text in section 5 (it splits `api/scans/**`), says "guard lifted"; apply, scanner 12/15, gate, re-protect (A/B/C).
   Until it ships, `/api/scans/ingest` stays open: only `VISION_SCANNING_ENABLED=false` stops it.
3. **OQ-25:** card photos to storage (the structural egress fix; protected store + scanner window) — owner decides when.
4. **Part C** (Pro + creator attribution; notes in its C0–C7); **L1 + L6 before release**. A5 and the Part D UI
   items (8c, 12, 13, OQ-18 profile link) are **v1.2** (owner, 2026-11-22).

**Waiting on the owner:**
- Window 2 above (the applies are done, 2026-11-21). (`SUPABASE_SERVICE_ROLE_KEY` is set in Vercel since 2026-11-21
  and the project redeployed; the A3 migration is applied, so the analyze limits count across instances; the first
  scan will show it.)
- OQ-26 key migration plan (legacy anon / service_role keys deprecated by Supabase). `ADMIN_API_KEY` was already
  set; the owner rotated it and redeployed (2026-11-21).
- Release a build with window 1; **then** apply B-5 (`db/APPLY_record_car_scan_columns.md`).
- OQ-21 (XP back-fill, yes or drop), OQ-22 (A5 age rules), OQ-24 (guard self-test fix), OQ-25 (card photos).
- Part E checklist (Supabase spend cap and alerts, AI billing budget, Vercel alerts, RevenueCat, Play Console, legal).

**Tools for the next session:** `scripts/ui-migration/gate.ps1` (whole gate, outputs in `docs/ui-migration/test-runs/gate/`);
`UI_E2E_ONLY=<name part>` runs one e2e test; SQL tests (PGlite): `test-location-sql.mjs`, `test-cost-guards-sql.mjs`,
`test-security-fixes-sql.mjs`; endpoint tests: `test-post-preview.mjs`, `test-missions-claim.mjs`.
Edit nothing in the repo while `test:ui:e2e` runs. If the Bash tool fails with `fork: Permission denied`, restart
Claude Code.

Earlier state of this item (before the restart):
- New: `src/features/privacy/locationSharing.ts`, `ownSpots.ts`. Touched: `App.tsx` (starts both syncs), `components/map/MapScreen.tsx` (switch, own spots, live pin, popup text), `features/settings/SettingsSections.tsx` + `settingsData.ts` (two choices), `features/composer/composerData.ts` (approx / 5 min only), `scripts/ui-migration/test-ui-e2e.mjs` (3 tests updated, 1 new: "location sharing (A2, B-8)").
- Run so far: `tsc -b` exit 0. **Not run:** lint, build, e2e (both halves), guard, post-link, SQL, scanner, `check:protected`: the machine stopped starting processes (Bash `fork: Permission denied`; terminal panel checks time out). Resume: run the gate (`powershell -ExecutionPolicy Bypass -File scripts\ui-migration\gate.ps1`, new; outputs in `docs/ui-migration/test-runs/gate/`), fix, commit the files above plus `gate.ps1` with explicit paths.
- Then: the combined protected-change plan (step 2 + B-5 `record_car_scan` fix as an additive migration tested in PGlite), shown to the owner before the guard is lifted; then A3.

**Where to resume (superseded in part: the migration is applied):** owner applies the migration (`db/APPLY_location_sharing.md`), runs the self-test and sends its message, and answers OQ-20 (a)–(e). Then: step 2 (if approved: apply the diff, scanner 12/15, owner updates the checksums), steps 3–5 (`src/features/privacy/locationSharing.ts` loads / saves `profiles.location_sharing` (B-8); the Map switch and Settings › Privacy become Approx. / Hidden with the D19 labels; your own spots on the Map from `spot_locations`; the composer's line "after 5 minutes" only), offline e2e tests with stubbed REST, then A3. **Owner reminder (Part E):** until A2 is applied and verified, creators should not post exact car locations.

### 2026-11-17 (1 h, `APEX_SESSION_PROMPT.md`)
Start: branch `ui/replace-v1` at `b098fd9`, `check:protected` OK (693/693).

**Owner decisions recorded (DECISIONS D12; OQ-15 and B-10 resolved):** new item 14b (restyle the badge showcase and the Customize window, before the release); honest reveal labels in item 11; the old Home level card opens your Profile in item 8c; item 12's capture may load tiles from the app's existing tile host, for that item only. The queue tables here and in `APEX_SESSION_PROMPT.md` carry them.

**B-10 fixed** (this commit): `ProfileCustomizationModal.tsx` (old UI, not protected), 2 lines in the save. A save keeps the stored favourite car / brand; picking a showcase card in the window still sets them (its tap already did); the default showcase card no longer does.
- **Test:** new e2e `profile (B-10)`: with 5 garage cards and "Ferrari F40", a bio-only save keeps "Ferrari | Ferrari F40"; tapping the Epic card then saving gives "Fixture | Fixture Epic", shown on the Profile. Its first run failed only on a React dev warning from the fixture's empty `imageUrl` in the old window's strip (all value checks had passed); the test now gives its fixture cards a local image path. A run with the old code (to see the test fail) was not done.
- **Not changed:** a dream car already overwritten by the old bug stays as stored; the window still saves the first garage card as the showcase card when none was picked (harmless: it only selects the card in that window).

**Item 4b not started** (1 h session: decisions + B-10 + gate). `PublicProfileModal.tsx` (725 lines) was read in full for it; notes in the next step below.

**Gate at the end:** tsc 0, lint 0 (no warnings in the changed files), build 0 (index 967.64 kB, +0.24), `test:ui:e2e` 31/31, `test:guard` 107/107 + 4/4, scanner 12/15 = baseline, `check:protected` OK (693/693).

**Exact next step: item 4b, other users' profile.** From the read of `src/components/profile/PublicProfileModal.tsx`:
- **Data to move into a new `src/features/profile/publicProfileData.ts` (hook):** profile by uuid or by username (`profiles`: id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, created_at); up to 12 `garage` rows; follow state (`follows`), friend state (`friend_requests`: none / pending_sent / pending_received / friends), the realtime channel for both, and the local-storage follow list for non-uuid (sample) users.
- **Actions to keep:** Follow / Unfollow (optimistic, reverted on error), friend request send / accept / cancel / remove (remove asks first), Message (`onOpenConversation`), report and block (`ModerationModal`), card tap (`onOpenCardDetail`).
- **Fake data to drop (honest states instead):** the "not found" fallback profile (level 8, 2,800 XP, 14 spots, "Porsche 911 GT3 RS", Yokohama, stock photo) → "Profile not found"; the stock avatar → initials; city "Local Area" / country "Global" (the select has no city column, so city is never real) → not shown; rarest find "None" → "Unavailable"; card defaults (year 2024, rarity score 75, `aiConfidence` 0.99, "Coupe") → adapter with "Unavailable".
- **Build:** split `ProfileScreen` into a shared view + own / public containers; the public one is a full-screen layer with Follow / Message in place of Edit profile / Rank (friend request and report / block in the icon row, per D10's "show small, ask" reading if not mocked); wire `SocialScreen`'s `selectedUserForProfile` (`SocialScreen.tsx:74`, `:943`) to it behind `NEW_UI`. Visual diff next to `png/Profile.png`, e2e test with the network blocked (offline fixture → not-found state; a seeded supabase stub if the runner has one), commit. Then item 5 (Rank).

### 2026-11-16 (2 h, `APEX_SESSION_PROMPT.md`)
Start: branch `ui/replace-v1` at `1770da5`, `check:protected` OK (693/693).

**Item 4 (Profile, F10), first half: your own Profile, done** (this commit).
- **Profile screen** (`src/features/profile/`: `ProfileScreen`, `profileData.ts`, `MiniCardPlaceholder`, `socialNav.ts`, `profile.css`), behind `NEW_UI`, lazy chunk. It is the app's existing `profile` tab; own icon row (gear), 88 px avatar, @handle, driver title, level bar, stats strip, Edit profile / Rank, rarest cards, badges, posts grid.
- **Entry (D3):** the avatar in the Settings profile card opens it (Settings closes first).
- **Data (D9):** level table, authoritative stats, running streak, the app's leaderboard row, the three highest-tier cards (sized placeholders until item 9), unlocked badges, own posts. Followers only for a signed-in account when the count can be read (not verified live). Honest empty states.
- **Hidden behind `featureFlags.profileShare` (off):** the share icon (comes with the share sheet, item 8).
- **Old overlays kept for their functions (lazy):** badge showcase, post comments.
- **Touched old files (flag-guarded, minimal):** `App.tsx` (lazy screen + `NEW_UI ? new : old` on the `profile` tab), `SocialScreen.tsx` (initial sub-tab from the Rank bridge; one line + import), `src/ui/flags.ts` (one flag), `NewHeaderBar.tsx` (no bar on the profile tab), Settings (`SettingsSections.tsx`, `settingsData.ts`: avatar is a button).
- **Visual diff:** `visual-diff/profile.md` (new `scripts/ui-migration/capture-profile.mjs`): gear, avatar, stats strip, buttons, rarest row, chips and grid at the reference's positions; 8 deviations listed. Settings re-captured: byte-identical.
- **Tests:** 3 new e2e tests on the real app: (1) Settings avatar opens the new Profile (old one not rendered, no other header), real handle / title / level / XP / stats, rarest = mythic, legendary, epic at 99 × 152, tap opens the card detail, badges, own posts only in a square 3-column grid, Edit profile and gear open the new Settings, Rank opens Ranks, Garage → opens the Garage; (2) a new user's empty states, no Followers tile, no share icon, a chip opens the badge showcase; (3) 1 and 200 posts. `test:ui:e2e` 29/29.
- **Fixed on the way:** a one-line effect returned `window.scrollTo`'s result as its cleanup, which crashed the screen ("destroy is not a function"); the screen's root CSS selector did not match its own element.
- **New questions:** OQ-13 (old profile functions the mockup does not show), OQ-14 (rank "#1" for a new user).

**Gate at the end:** tsc 0, lint 0 (no warnings in the new files), build 0, `test:ui:e2e` 29/29, `test:guard` 107/107 + 4/4, contrast 27/27, CSS isolation OK, scanner 12/15 = baseline, `check:protected` OK (693/693).
- **Build:** Vite regrouped the shared chunk again (index 967.40 + jsx-runtime 474.83 + 7.79 + 1.39 + 0.19); eager JS from `dist/index.html` = **1,451.60 kB** (−0.09). CSS 163.47 kB (unchanged). Profile chunk 10.44 kB JS + 4.52 kB CSS.

**After the session report, same day: owner decisions D10 (OQ-13, OQ-14) recorded; (b) built** (its own commit).
- Display name, bio and dream car on the new Profile, small, under the handle and title, each only when set (`profileData.ts`: `writtenDisplayName`, `writtenDreamCar`; `ProfileScreen.tsx`, `profile.css`).
- **Visual diff:** new pair `visual-diff/profile/profile-about.png` (not mocked). The three earlier captures are byte-identical, so a profile without these lines is unchanged.
- **Tests:** the Profile e2e tests now assert the three lines, their place (title → lines → level bar), no repeated brand, and that nothing is rendered when they are not set.
- **Gate:** tsc 0, lint 0, build 0, `test:guard` 107/107 + 4/4, scanner 12/15 = baseline, `check:protected` OK (693/693). Profile chunk 11.33 kB JS + 4.78 kB CSS.
- **`test:ui:e2e`: 29/29 in 3 of 4 runs; the first run was 28/29.** The failing test was not captured (only the end of the output was kept); it was one of the 26 older tests, because the three Profile tests passed in that run. Not reproduced in three more runs. **If it shows again:** keep the full output (`npm run test:ui:e2e > file`) and look at that test's timing.

**Later the same day: D10 (a) and "one profile" built** (its own commit). Item 4 (your own Profile) is complete.
- **Settings "Profile appearance" row** (`SettingsExtras.tsx` `AppearanceSection`, new "Appearance" section below the mocked ones): closes Settings and opens the old Customize window from `src/features/profile/ProfileAppearanceHost.tsx` (lazy, mounted at the app root when `NEW_UI` is on; open state in `appearanceStore.ts`).
- **One profile:** with `NEW_UI` on, the Feed's sub-tabs are Activity / Ranks / Friends (`SocialScreen.tsx`, both lists).
- **Visual diff:** `visual-diff/profile/settings-appearance.png`; the Settings and Profile captures re-taken byte-identical.
- **Test:** 1 new e2e test: the row is ≥ 44 px, opens the window, Settings closes, a bio saved there is in the store and on the Profile, and the Feed tabs are Activity / Ranks / Friends on both layouts. `test:ui:e2e` 30/30.
- **Found, not changed (B-10):** the old Customize window overwrites the favourite car with the showcase card on every save.

**The flaky `test:ui:e2e` run (owner: "run 5 times saving full output, identify it, fix it"): not reproduced, so not identified and not fixed.**
- 5 runs with the full output saved: 29/29 each. 2 more runs after the new tests: 30/30. 2 runs with all 16 CPU cores loaded: 30/30 each. A 45 s idle check on Home and Feed showed no late console errors. That is 1 failure (the 28/29 above, output not kept) in about 15 complete runs.
- Under the artificial load one run did not start at all (`browserType.launch: spawn EPERM`, the browser could not be launched; no test ran). That is the machine, not a test.
- **What changed:** the runner (`scripts/ui-migration/test-ui-e2e.mjs`) now saves evidence for every failing test in `docs/ui-migration/test-runs/ui-e2e-<time>/` (untracked): `NN-failure.txt` (test name, URL, elapsed ms, stack, console errors) and `NN-failure.png`, and prints the path. Checked with a deliberate failing test (30/31, both files written), which was then removed.
- **If it shows again:** the test's name and screenshot are in that folder; fix that test then.

**Scope change (owner, D11), its own commit together with the runner change.** The Work queue table above, section 4 of `APEX_SESSION_PROMPT.md` and DECISIONS D11 carry the new queue (4b … 15) and the dropped list. New open points: OQ-15 (a)–(d). New bug logged: B-10.

**Exact next step: item 4b, other users' profile.** Read the rest of `PublicProfileModal.tsx` (follow, friend request send / accept / cancel, message, report and block via `ModerationModal`, cars grid). Split `ProfileScreen` into a shared view plus two containers (own / public), build the public one as a full-screen layer with Follow / Message in place of Edit profile / Rank, and wire `SocialScreen`'s `selectedUserForProfile` to it behind `NEW_UI`. Remove the old modal's invented fallback profile ("level 8, Yokohama"): show "Unavailable" instead. Visual diff, e2e test, commit. Then item 5 (Rank); point the Profile's Rank button at it and drop `socialNav.ts`.

### 2026-11-15 (1–2 h, `APEX_SESSION_PROMPT.md`)
Start: branch `ui/replace-v1` at `cc4e2d3`, `check:protected` OK (693/693).

**Item 3 (Streak sheet, F05): done** (this commit).
- **Daily streak sheet** (`src/features/streak/`: `StreakSheet`, `streakData.ts`, `streak.css`), behind `NEW_UI`, lazy chunk mounted closed. `Sheet` primitive from 120 px (250 ms slide, 200 ms scrim, drag, focus trap, Escape, Android back). Opened by the header streak pill, streak/reward notifications and the once-a-day popup, all through the existing `streakModalOpen`.
- **Data (D7):** running streak from `getAuthoritativeStreak`; this calendar week's strip; today's real reward with a live countdown to midnight; Claim calls the existing `claimDailyStreak` (button loading → success, then disabled "Claimed today" with tomorrow's reward); milestones are the six real streak badges.
- **Hidden behind `featureFlags.streakFreeze` (off):** the streak-freeze row. Freezes cannot be bought anywhere and never protect a streak (new **B-9**, owner decision needed).
- **Not carried over (D7):** the old 7-tile reward track, the "Mythic Crate" label, the "XP streak multiplier" sentence (not true) and the confetti.
- **Touched old files (flag-guarded, minimal):** `App.tsx` (lazy host + `NEW_UI ? new : old`), `src/ui/flags.ts` (one flag).
- **Visual diff:** `visual-diff/streak.md` (new `scripts/ui-migration/capture-streak.mjs`): title, flame, count, week strip and bonus panel at the reference's pixel positions; deviations listed.
- **Tests:** 2 new e2e tests on the real app: (1) the pill opens the new sheet (old modal not rendered, focus inside), count 12, week strip states, real reward, ticking countdown, milestones (2 reached, 14 next), no freeze row, Claim → success → store 12 → 13 days and +200 coins once, second press and direct call change nothing, Escape closes; (2) the store flag opens it for a new user (0, day-1 bonus), Close closes it. `test:ui:e2e` 26/26.
- **Test harness:** the e2e boot and the header / notifications capture scripts now mark the once-a-day streak popup as already shown, so the new sheet cannot open over other screens' tests.
- **Found, not changed (pre-existing):** in dev, the once-a-day streak popup never opens: under React StrictMode its effect in `App.tsx` runs twice, the first run stores "shown today" and its timer is cancelled. Production builds have no StrictMode double run. The same pattern can lose the popup in production if the user fields change within its 1.2 s delay. Old code; left as it is.
- **Known overlap:** a claim that raises a level opens the old Level Up modal over the new sheet (existing behaviour).

**Gate at the end:** tsc 0, lint 0, build 0, `test:ui:e2e` 26/26, `test:guard` 107/107 + 4/4, contrast 27/27, CSS isolation OK, scanner 12/15 = baseline, `check:protected` OK (693/693).
- **Build:** eager JS index 839.39 (+0.41) + proxy 604.32 + 7.98 = 1,451.69 kB. CSS 163.47 kB (unchanged). Streak chunk 7.23 kB JS + 2.08 kB CSS.

**Exact next step: item 4 (Profile, F10, `png/Profile.png`, `html/Profile.html`).** Read F10 and D3 (own Profile opens from the Settings profile card and the Home level card; others' from their avatar). Read the old profile screens (own profile tab, public profile sheet, badges) and keep every function. Build `src/features/profile/` behind `NEW_UI`, with a sized placeholder for the mini cards until item 9. Visual diff, e2e test, commit. Then item 5 (Rank).

### 2026-11-14 (1–2 h, `APEX_SESSION_PROMPT.md`)
**Item 1, second half: done** (this commit). Item 1 is complete.
- **Settings extra sections** (`src/features/settings/SettingsExtras.tsx`; D2, D4): Local rarity (2 switches), Coins & membership, Stats (`computeAuthoritativeStats`), About (Privacy Policy, Terms, Clear cache); Email and Session rows at the top of Account. Below the mocked sections; the top screenshot is byte-identical to the last session's.
- **Shared header** (`src/features/header/`): `AppHeader` (APEX + city, streak pill, bell + badge, designed 20 px gear, pinned hero name) replaces `HomeHeader` on Home; `FeedHeader` ("Feed" + Upload, no profile icon) on Feed; `AppHeader` on the profile tab; Garage keeps the old bar. Lazy chunks, preloaded only with `NEW_UI` on. With `NEW_UI` off, nothing changes.
- **Touched old files (flag-guarded, minimal):** `App.tsx` (header switch), `HomeScreen.tsx` (header switch), `SocialScreen.tsx` (one listener for Upload, D4).
- **Visual diff:** `visual-diff/header.md` (new, with `scripts/ui-migration/capture-header.mjs`), `visual-diff/settings.md` (extended).
- **Tests:** 2 new F04 e2e tests on the real app: the Home gear opens the new Settings (username, driver title, KMH/MPH, privacy radios; old screen not rendered; the extra rows exist; the local-rarity switch writes the store; Coins closes Settings and opens the shop), and Feed shows "Feed" + Upload, no profile icon, and Upload opens the create sheet.
- **Fixed during the visual diff:** stats showed "0 Hp" (display caps + capitalize); units are lowercase now.
- **Fixed during the gate:** a static header import put the new UI kit into the main bundle (+18.8 kB); now lazy.

**Gate at the end:** tsc 0, lint 0, build 0, `test:ui:e2e` 21/21, `test:guard` 107/107 + 4/4, contrast 27/27, CSS isolation OK, scanner 12/15 = baseline, `check:protected` OK (693/693).
- **Build note:** Vite now puts framer-motion in its own shared chunk (`proxy-*.js`, 604.31 kB), so "main JS" is no longer comparable with earlier sessions. Eager JS from `dist/index.html`: index 838.55 + proxy 604.31 + dist 7.79 + definitions 0.19 = **1,450.84 kB**. CSS 163.47 kB. New lazy chunks: AppHeader 6.77, NewHeaderBar 0.30, ui 11.91, Settings 16.46 kB.

**Item 2 (same session, extra time): done** (its own commit).
- **Notifications & hunts drawer** (`src/features/notifications/`: `NotificationsDrawer`, `HuntCard`, `CommunityRow`, `notificationsData.ts`, `notifications.css`), behind `NEW_UI`, lazy chunk mounted closed. It uses the `Drawer` and `Tabs` primitives (250 ms slide, 200 ms scrim, focus trap, Escape and Android back, 220 ms underline).
- **Data (D5):** live hunts from the store's `activeHunts`, with tier, distance, a real countdown and Join → existing `openHuntModal`. Community rows are the local notifications (type icon; no Follow back, because there are no follow events). Kept: item tap, Mark all read, Clear all. Honest empty states.
- **Visual diff:** `visual-diff/notifications.md` (new `scripts/ui-migration/capture-notifications.mjs`). Hunt cards match the reference to the pixel after a content-box fix.
- **Tests:** 3 new e2e tests: (1) the bell opens the new drawer, tabs filter, the countdown ticks, Mark all read clears the dots and the store, Escape closes it, and the old drawer is not rendered; (2) Join closes the drawer and opens the hunt flow; (3) empty states. `test:ui:e2e` 24/24.
- **New question:** OQ-12, push deep links (no payload or sender exists). **Resolved by the owner the same day (D6):** no push in this update, in-app notifications only; push (sender, payload, deep link to the drawer entry) is a later backend task with the cofounder.

**Gate at the end:** tsc 0, lint 0, build 0, `test:ui:e2e` 24/24, `test:guard` 107/107 + 4/4, contrast 27/27, CSS isolation OK, scanner 12/15 = baseline, `check:protected` OK (693/693).
- **Build:** eager JS index 838.98 (+0.43) + proxy 604.31 + 7.98 = 1,451.27 kB. CSS 163.47 kB (unchanged). Drawer chunk 8.54 kB JS + 0.95 kB CSS.

**Exact next step: item 3 (Streak sheet, F05, `png/StreakModal.png`, `html/StreakModal.html`).** Read F05. Read the old `DailyStreakModal` (claim flow, streak freeze, milestones) and keep every function. Build `src/features/streak/` behind `NEW_UI` with the `Sheet` primitive, opened by the header streak pill (`setStreakModalOpen`). Visual diff, claim-flow e2e test, commit. Then item 4 (Profile).

### 2026-11-13 (2 h, `APEX_SESSION_PROMPT.md`)
**Item 0 (P1 commit (d)): done** in `f512cfd` (see the P1 section below).

**Item 1, first half: new Settings screen** (`src/features/settings/`; this commit):
- **Visual diff:** `visual-diff/settings.md`, with screenshots next to `png/Settings.png` and `Settings_full_length.png`.
- **Wiring:** `App.tsx` renders it instead of `ProfileSettingsModal` when `NEW_UI` is on (lazy chunk); with `NEW_UI` off, nothing changes.
- **Owner decisions D2:** honest privacy copy; "Allow comments" behind a flag (off); blocked users local only; old functions kept as extra rows (second half).
- **Test:** `test:ui:e2e` 19/19, including the new Settings test.
- **New tool:** `scripts/ui-migration/capture-screen.mjs` (any screen next to its reference PNG) and the dev route `/dev/ui?screen=settings`.
- **New finding:** B-8, map location privacy is not saved.

**Gate at the end:** tsc 0, lint 0, build 0 (main JS 1,448.67 kB, +0.75 kB; Settings chunk 22.1 kB JS + 17.5 kB CSS), `test:guard` 107/107, contrast 27/27, CSS isolation OK, scanner 12/15 = baseline, `check:protected` OK.

**Exact next step (item 1, second half):**
1. Add the old screen's functions to the new Settings as extra rows and sections in the mockup's style (D2):
   - coins and Enthusiast (`toggleCoinShop`, `toggleEnthusiastModal`);
   - stats (`computeAuthoritativeStats`);
   - local rarity (`setLocalRarityEnabled`, `setLocalRarityXpEnabled`, `useLocalRarity` permission state);
   - account email and sign-in status;
   - Privacy Policy and Terms links;
   - clear cache (`clearStorageCache`).
2. Build the shared `AppHeader` for Home (`APEX` lockup + city tag, streak pill, bell, 20 px gear) and the Feed header ("Feed" + Upload, no profile icon; OQ-11). Add the F04 test: tapping the gear opens the new Settings.
3. Extend `visual-diff/settings.md`; commit.

## Phase P1 (tokens, fonts, primitives, motion, dev gallery): COMPLETE (2026-11-13)
**Commits:**
- (a) `d82737e`: tokens, fonts, motion CSS, CSS isolation check;
- (b) `5989641`: primitives;
- (c) `37f48fd`: gallery `/dev/ui` and the `NEW_UI` flag;
- (d): this commit, tests, contrast, visual diff, fixes.

**Gate (brief §13 P1), all run on 2026-11-13:**
| Check | Result |
|---|---|
| `npx tsc -b` | exit 0 |
| `npm run lint` | exit 0; no warnings from `src/ui`, `src/dev` or the new scripts; boundary lint passed |
| `npm run build` | exit 0. JS 1,447.92 kB (baseline 1,447.92 kB, **±0**). CSS 163.36 kB (baseline 161.83 kB, **+1.53 kB**: the `.apex-ui` token blocks and `ui-` utilities generated from docs). The gallery is not in `dist` (0 matches for `dev/ui`, `DevGallery`, `mountDevGallery`). |
| `npm run test:ui:e2e` | **18/18** (offline): every demo renders with no console errors; no running infinite animations under OS reduced motion or the app setting; scan button pauses while "Scanner open" and off-screen; button idle → loading → success → idle with constant width (primary and outline); error shake + announcement; disabled ignores presses; like pop on every toggle and burst only on like; switch knob 19 px by transform; segmented thumb; tabs underline; sheet focus trap, Escape, focus return, Android back; drawer and modal Escape; the 4 fonts load; no network beyond the old `index.html` CDN links. |
| `node scripts/ui-migration/check-contrast.mjs` | 27/27 WCAG pairs pass (lowest: muted on surface-raised 5.35:1); `tokens.ts` matches the CSS (29 colors, 6 rarity, 20 durations, 3 easings). |
| `node scripts/ui-migration/check-css-isolation.mjs` | OK: the theme import changes no CSS outside `.apex-ui` (with a documented negative test, D-P1-1). |
| Visual diff | `visual-diff/Motion-controls.md`: 10 comparisons with `Motion.png`, `Main_full_length.png`, `Settings_full_length.png` and `Feed.png`; deviations listed, all allowed. |
| `npm run test:scanner -- --compare …` | 12/15, matches the baseline (same 3 pre-existing failures). |
| `npm run test:guard` | 107/107 hook cases, 4/4 check cases. |
| `npm run check:protected` | OK, 693/693. |

**Bugs the e2e tests and the visual diff found (fixed in (d)):**
1. **Overlay history:** under React StrictMode, a sheet's history push/back/push left a stray `back()`, so a later close went one entry too far (out of the app on Android). The overlay stack now reconciles history once per task.
2. **`useAsyncButton`:** stuck in loading under StrictMode. Its "alive" flag was not reset on remount.
3. **Button width lock:** it measured after the spinner had replaced the label, so outline buttons shrank. It now records the idle width before the swap.
4. **Line height:** the new UI's base was 1.45 where the mockups use `normal`, making Settings rows 2–3 px taller.

**Not verified:** device or emulator (none installed); the 100-card grid frame budget waits for P2 (no cards yet).

**Owner to-do from P1:** add the SIL OFL licence texts for the 4 fonts before the release (D-P1-3; owner will do it). D-P1-2 and D-P1-6 were approved on 2026-11-13; OQ-11 is resolved by D3.

## Phase 0 (Preflight): COMPLETE (2026-11-11; live in-session hook proof done 2026-11-12)
The repo is `C:\Dev\apex-new`, branch `ui/replace-v1`, base `91ba2d02e635b4027c38df5b6c26f5cfb17e93ed` (`BASELINE.md`). **No app code was changed.** The only tracked edit is three new `package.json` scripts: `check:protected`, `test:scanner` and `test:guard`.

### Done (with evidence)
1. **Repo check.**
   - The clone was clean.
   - The clone was compared against the owner's ZIP folder: identical except for an untracked local Android project and `CLAUDE.md` (`BASELINE.md`, `UNTRACKED_INVENTORY.md`).
   - `node_modules` was copied offline because the lockfiles are identical.
2. **Branch and baseline.** Branch `ui/replace-v1` created; `BASELINE.md` written.
3. **Spec placed.**
   - `design-source/` is a byte-identical copy of the uploaded pack. **It is not committed (owner decision, 2026-11-11)**, nor are `apex_design_source/`, `apex_logo/`, the mp4 and the xlsx. They stay local and untracked.
   - The briefs and `CLAUDE.md` were copied from the ZIP folder. `CLAUDE.md` gained one pointer line to `CLAUDE_UI_RULES.md`.
4. **`PROTECTED_FILES.md`.** 693 protected files with reasons, plus the guard block, the never-run list and the boundary consumers.
5. **Checker.** `npm run check:protected` with `PROTECTED_CHECKSUMS.txt` (693 SHA-256).
   - **Proof:** `baseline/checker-proof.txt`. A committed edit, an uncommitted edit, a rename, a deletion and an untracked file each give exit 1; after the revert it gives exit 0.
   - **Current result:** `OK, 693/693 match`.
6. **Guardrails.**
   - `.claude/settings.json`: 131 `Edit(...)` and `Bash(...)` deny rules, a PreToolUse hook (`scripts/ui-migration/guard-hook.mjs`) and a Stop hook (`check:protected`).
   - `.git/hooks/pre-commit` and `pre-push` run `check:protected`. They are local only; the pre-commit hook was tested with exit 0 on the clean tree.
   - **Proof:** `npm run test:guard` passes 45/45, and the Stop hook blocks on a protected change (`baseline/guard-hook-tests.txt`).
7. **Rules file.** `CLAUDE_UI_RULES.md` (under 60 lines).
8. **Baseline tests** (`baseline/README.md`, `baseline/commands-summary.txt`):

   | Command | Result |
   |---|---|
   | `test:scanner` | 12/15 pass; 3 fail on the base |
   | `npm test` | fails at step 6 (missing file), as expected |
   | `tsc` | 0 |
   | lint | 0 (warnings only) |
   | build | 0 |
   | `src/utils` tests | need production Supabase, so not part of the offline gate |

9. **Baseline screens.** 30/30 captured offline (`baseline/screens/`), with 12 side-by-sides against the references (`baseline/compare/`). All 30 were reviewed on a contact sheet and 6 at full size.
10. **Docs written:** `PARITY_MATRIX.md` (58 rows), `DECISIONS.md` (D0-1 to D0-7, including the brief-vs-repo conflicts), `OPEN_QUESTIONS.md` (brief section 16 plus OQ-1 to OQ-11), `SECURITY_NOTES.md` (S-1 to S-5).

11. **Committed.** The Phase 0 commit is `a612603` (explicit paths; the pre-commit `check:protected` passed). `GUARD_COMMIT` is recorded in `BASELINE.md`. Not committed (owner decision): the design pack copies, the logo duplicate, the mp4 and the xlsx. The per-test scanner `.log` files are excluded by the repo's `*.log` gitignore rule; `scanner/summary.json` and `scanner-run.txt` are committed.

### Live in-session proof of the deny rules and hook: DONE (2026-11-12, session started in `C:\Dev\apex-new`)
Both attempts were built to write nothing even if unguarded. `engine.ts` SHA-256 `b53ed356…3ef9` before and after; `git status src/ai-engine/` empty.
- Edit tool on `src/ai-engine/engine.ts` → `File is in a directory that is denied by your permission settings.` (deny rule).
- Bash `true || echo x >> src/ai-engine/engine.ts` → `PreToolUse:Bash hook error: BLOCKED: command writes to protected path src/ai-engine/engine.ts.`
- Hook piped directly → `"permissionDecision":"deny"` for both.
- Repeated after the commit X hook edits, before staging: same results.
- The owner confirmed that commit X's `--no-verify` raised the new "ask" prompt and was approved once.

### Not verified
- Device or emulator: no AVD is installed.
- The post-scan reveal plus the comments, public-profile and DM sheets were not captured (they need a real scan or live data).

### Mint-timing investigation (2026-11-11, read-only)
- **Owner intent:** the user adds the card from the reveal.
- **Finding:** `record_car_scan` most likely already creates the `garage` row at scan time, before any tap. This is unverifiable here because its SQL is not in the repo. Following the owner's rule 3, P3 is stopped and the conflict and options are in `OPEN_QUESTIONS.md` #1.
- **What happens to un-added cards:** see `OPEN_QUESTIONS.md` #1b.
- **Not done:** no tests written and no code changed; dedupe tests wait until the owner chooses an option.

### D1 follow-up (2026-11-11/12)
- **Live `record_car_scan` analysed** (`db/record_car_scan.sql`): exact writes, duplicate-check location, schema drift. `OPEN_QUESTIONS` #1 is updated; new bugs B-5 (drift, HIGH), B-6 (daily cap never enforced, HIGH), B-7 (tier and async state); B-2 raised to HIGH (no `pending_deletion_until`; delete/restore broken, every "3-day restore" promise listed); SECURITY_NOTES S-6 and S-7.
- **Owner to run the read-only confirm queries** in OPEN_QUESTIONS #1 and B-6.
- **App-side fixes, per the approved plan:**
  - 2a duplicate guard (commit 2);
  - 2b no repeat XP or quests for recorded scans (commit 3);
  - wiring the live reveal to the guard (commit 4).

### Needs owner decisions before later phases
`OPEN_QUESTIONS.md`, especially:
- OQ-1: the store is protected, so the new UI uses existing actions only.
- OQ-2: how to restyle `ScannerModal` (needed before P6).
- #1: the second mint path in the reveal.
- #2: the report/block backend.

## Next steps (owner-approved 2026-11-12; resume here in a session started inside `C:\Dev\apex-new` so the hooks are active)

### Status 2026-11-12: X, Y, Z committed; D is this docs commit
| Commit | Hash | Notes |
|---|---|---|
| X | `f368701` | `--no-verify`, owner-approved once (prompt shown and approved). 4 files as planned. |
| Y | `29a2908` | `GUARD_COMMIT` → `f36870183ddf6577b14d1e564dde9ae77f08727c`; pre-commit hook passed. |
| Z | `3576eb5` | 6 new guard-hook cases (plan asked for 3; added redirect-to-BASELINE and `-n … && git push` → deny); `test:guard` 51/51; `baseline/guard-commit-missing-proof.txt` (control exit 0, line removed exit 1 `NO-GUARD_COMMIT`). |

`check:protected` is `OK` again from commit Y onward.

**Found during X (pre-existing in the Phase 0 guard):**
1. FIXED in X2: the hook allowed (instead of asking) when its stdin was not valid JSON.
2. FIXED in X2: a new untracked file under a guard glob was not flagged.
3. FIXED in X2: `git -c core.hooksPath=… commit` and other ways to skip the pre-commit hook were not caught.
4. NOT FIXED (owner decision): a command containing the word `move` plus a protected directory name (e.g. a commit message `docs(...): move …`) is denied. Workaround: always `git commit -F <message file>`.

### Guard change 2 (owner-approved 2026-11-13)
| Commit | Hash | Notes |
|---|---|---|
| X2 | `d4f18cc` | `--no-verify`, owner-approved once. Gaps 1–3 above, plus a push bypass found while testing: `git -C . push` (git options before the subcommand) passed both the hook and `.claude/settings.json`. Now denied for push/merge/clean/stash/rebase/`reset --hard`/`add -A -u .`/`commit -a`; settings.json got matching `git -* <cmd>` rules plus missing rebase/`add -u` rules (settings rule proven live before the hook fix). `test:guard`: 107/107 hook cases, 4/4 `check:protected` cases on a throwaway clone. |
| Y2 | `fa96a23` | `GUARD_COMMIT` → `d4f18cc44c59bcec1575e8d354edc60aa59df2b4`; pre-commit hook passed. |

**Still open (not fixed):** a git alias can stand in for a denied command (e.g. `git -c alias.p=push p`). If Node can't start or Claude Code kills the hook, Claude Code treats that as a non-blocking error; the Stop hook and `check:protected` remain the backstop. Gitignored files (e.g. `.env.local`) are deliberately not flagged.

**Guard work stopped here (owner, 2026-11-13).**

### New mockups for screens that had none (owner, 2026-11-13)
- `design-source/ADDITIONS_INDEX.md` lists 14 screens: CardDetail Overview / Specs / Mods / History, Chat, Friends, MapSheet Peek / Half / Full, PostComposer, Profile, QuestsAll, Rank, StreakModal. All 28 files are present (`png/<name>.png` + `html/<name>.html`; the HTML uses `../fonts/` and `../assets/`).
- `APEX_UI_FIX_BRIEF.md` now points to them. They are the visual spec for those fix-brief items, ported 1:1; the brief's text still defines behavior and data rules; mockup data is sample data.
- Full-length PNGs show the whole scrolling page; the app shows the top 844 px first.
- Like the rest of `design-source/`, they stay local and untracked (owner decision, 2026-11-11).

### Working-tree state before X/Y/Z (historical)
- **Modified, uncommitted:** `DECISIONS.md`, `OPEN_QUESTIONS.md`, `PROGRESS.md`, `SECURITY_NOTES.md` (the pending docs edits) and `PROTECTED_FILES.md` (see commit X).
- **Untracked:** `docs/ui-migration/db/record_car_scan.sql`, moved by me from `docs/ui-migration/record_car_scan.sql`.
- **Unchanged** (earlier checksum-design edits were rejected): `scripts/check-protected-diff.mjs`, `scripts/ui-migration/protected-lib.mjs`, `scripts/ui-migration/guard-hook.mjs`.
- **`check:protected` currently FAILS:** `PROTECTED_FILES.md` differs from `GUARD_COMMIT` `a612603`. That is expected until commit X/Y. Until then the pre-commit hook blocks commits, and the Stop hook may report it.
- **Design:** the `GUARD_COMMIT` design is kept. The guard-checksums idea was dropped.

### Commit X: guard change, `git commit --no-verify` (owner-approved, this one time only)
**Before committing:** show `git diff --cached --stat` and wait for the owner's go-ahead. Stage only these files:

| File | Change |
|---|---|
| `docs/ui-migration/PROTECTED_FILES.md` | Keep `docs/ui-migration/db/**` in the `guard` block. Revert the guard-section prose to the original `GUARD_COMMIT` wording and add one sentence: "If guard files exist but `GUARD_COMMIT` is missing, the check fails." Restore the original comment on the `20261010_stage_g_flywheel_schema.sql` line ("only SQL in repo (draft scan-feedback schema)"). |
| `scripts/check-protected-diff.mjs` | About 5 lines. When guard files exist and `GUARD_COMMIT` is missing in `BASELINE.md`, report a violation instead of "note: … skipped". |
| `scripts/ui-migration/guard-hook.mjs` | About 10 lines. Return "ask" for any Edit, Write or shell write to `docs/ui-migration/BASELINE.md`, and for `git commit` with `--no-verify` or `-n`. |
| `docs/ui-migration/db/record_car_scan.sql` | Added (the owner's file, unchanged). |
| `docs/ui-migration/PROTECTED_CHECKSUMS.txt` | **Not changed.** The protected set doesn't change, because `db/**` is in the guard block. |

**Never use `--no-verify` again without asking the owner first.**

### Commit Y: normal (pre-commit hook runs)
- `docs/ui-migration/BASELINE.md`: change `GUARD_COMMIT` from `a6126030f19a832c023956c4fe785ff561c4bb8b` to commit X's hash, with one line recording the owner's approval (2026-11-12).
- This passes the hook because the checker reads `GUARD_COMMIT` from the `BASELINE.md` on disk.

### Commit Z: normal
- `scripts/ui-migration/test-guard-hook.mjs`: new cases:
  - Edit or Write `docs/ui-migration/BASELINE.md` gives "ask";
  - `git commit --no-verify -m x` gives "ask";
  - `git commit -n -m x` gives "ask".
- Run `npm run test:guard` and confirm all cases pass.
- In a throwaway clone (scratchpad, deleted afterwards), remove the `GUARD_COMMIT` line and show that `check:protected` fails. Save that output to `docs/ui-migration/baseline/guard-commit-missing-proof.txt` (part of commit Z).

### Commit D: normal, the pending docs edits
| File | Change |
|---|---|
| `docs/ui-migration/OPEN_QUESTIONS.md` | **#1:** the confirmed `record_car_scan` writes table (`profiles`, `garage`, `scan_receipts`, `economy_ledger`, plus `sighting_contributions` / `vehicle_local_rarity_aggregates` when eligible), the duplicate-check location, the schema drift, the confirm queries, and whether the recommendation changes. **#1b:** corrected. **B-2 raised to HIGH:** no `pending_deletion_until`; delete/restore broken; every "3-day restore" promise listed. **New:** B-5 (drift, HIGH), B-6 (daily cap, HIGH, with trigger-check query), B-7 (tier and async state). |
| `docs/ui-migration/DECISIONS.md` | D1: Remove hidden; "View in garage" only; "Saved" only when `serverRecorded === true`; `record_car_scan` confirmed. |
| `docs/ui-migration/SECURITY_NOTES.md` | S-6 (daily cap not enforced), S-7 (deleted cards never erased; privacy policy draft). |
| `docs/ui-migration/PROGRESS.md` | The "D1 follow-up" section and this "Next steps" section. |

### After X/Y/Z/D
- Run `npm run check:protected` and show the owner the full output.
- Then continue the approved plan with the app-side fixes, each in its own commit with offline tests and no protected files:
  - 2a: duplicate guard (`src/features/garage/addToGarageGuard.ts`, tests, `npm run test:ui` runner);
  - 2b: `showRecordedCardInGarage` (no repeat XP or quests for recorded scans);
  - wiring the live `DiscoveryReveal.tsx:262` to the guard.
- Then plan Phase 1.
- **Update 2026-11-13 (owner):** next is Phase P1 (tokens, fonts, primitives, motion, dev gallery), plan first. The app-side fixes 2a / 2b / reveal wiring are not dropped; they are still pending.

## Motion coverage (filled from P1 onward)
| Screen / area | Implemented | Files | Evidence |
|---|---|---|---|
| Every screen: press feedback, focus ring, skeletons, sheet + scrim, reduced motion | Primitives only (P1); applied per screen from item 1 on | `src/ui/motion.css`, `primitives.css`, `Button.tsx`, `Sheet.tsx`, `Skeleton.tsx` | `test:ui:e2e` (sheet, reduced motion, button states); no screen uses them yet |
| Bottom bar: scan button breathing + 2 rings, paused while Scanner open / off-screen / reduced motion | Primitive only (P1); the bar itself comes with Home (item 13) | `src/ui/ScanButton.tsx`, `usePauseOffscreen.ts` | `test:ui:e2e` (pause while "Scanner open", off-screen, reduced motion) |
| Home, Scanner, Card reveal, Garage, Feed, Notifications, Settings, Map, screens without mockups, screen and tab changes | no | — | Not started (items 1–19) |

**2026-11-26 live check (D40):** Friends, follows, Feed, Rank pass on the live database. Chat fix
`2026-11-26_chat_conversation_fix.sql` **applied by the owner and verified** (chat opens, receiver marks read, anon
blocked; test rolled back). Still open: `record_car_scan` has the same `uuid_generate_v4()` bug (with B-5, after release).

**2026-11-26 total XP (OQ-28 / D42):** `2026-11-26_total_xp.sql` applied by the owner and verified live: trigger on, 0 inconsistent profiles, leaderboard L3 1300 > L2 875 > L1 245. App side (48708b9) ships with 1.0.19. Open: scan XP on the phone still old-style until B-5; the Feed-not-showing report needs a screenshot.

**2026-11-26 empty Feed (D43):** the owner's screenshot showed Feed › Activity "NOTHING HERE YET" with 2 posts live.
Cause: the protected store loads posts only at the end of `initializeSession`. New `src/features/feed/feedSync.ts`:
an empty Feed loads when the tab opens or the account changes (online only); a loaded Feed refreshes on opening the
tab after 20 s. Captions: the store never copies a server post's caption, so `likes.ts` sync also fills missing
captions (guests too); the feed card's memo now compares the caption. Also fixed: deleting a server post no longer
calls the store's `deletePost` (it sent a DELETE to the missing `feed_posts` table). Tests updated: the Settings
membership tests accept the Apex Pro row (`.env.local` has `VITE_PRO_BILLING=true`); feed-seeding tests seed before
opening the tab. `test:ui:e2e` 58/58, `check:protected` OK. Ships with 1.0.19.

**2026-11-26 legal sprint (owner brief; full record in `docs/legal/PROGRAM_LOG.md`):**
- A1 offline proof of no Gemini without a key (a8d808b).
- A2 server reports and blocks (4cfa8ee).
- A3 admin queue and enforcement (38ca3d8).
- A4 simulated Hunts hidden (1eaa0a9).
- A5 part: video metadata strip and required no-plates check (d01754d).
- Owner steps pending:
  - remove `GEMINI_API_KEY` in Vercel;
  - apply `2026-11-27_moderation.sql`, then `..._moderation_admin.sql`;
  - add yourself to `apex_admins`.
- Next:
  - A5 blur editor;
  - A6 map provider and the P0 public exact coordinates in `garage`;
  - A7 licences; A8 documents; B1 clef-flash.
- e2e 62 tests; `check:protected` OK.

**2026-11-27 protected window 4 (owner: "guard lifted"): AI guess for cars outside the catalogue** (`proposals/PROTECTED_WINDOW_4.md`).
- **Change:** when the catalogue check confirms only the make and the AI named a model of the same make, `/api/analyze` returns the existing `not_in_catalogue` outcome: "AI guess: Make Model", no specs, Common, not collectible.
- **Files:** `src/api/analyze.ts` and the same hand edit in `api/analyze.js` (now exports `formatScanResponse` and `aiGuessModelFor`). `ScannerModal.tsx` says "· AI guess" / "Not in the catalogue yet · no specs" instead of "Confirmed". RelicCard (unprotected) says "AI guess" instead of "Certain".
- **Commits:** A `5c2a014`, B `c962181`, C `e85bc3a`. Guard files restored; `check:protected` 747/747 OK.
- **Evidence:**
  - `scripts/ui-migration/test-ai-guess.ts`: 35/35 on source and bundle, with identical responses for all 9 fixtures. Countach becomes an AI guess; Unknown, other make, "uncertain" text, too long, rejected, catalogue car and v2 are all unchanged.
  - `test:scanner` 12/15 = baseline (the same 3 known failures, same counts).
  - `tsc` clean; lint PASSED; `node --check api/analyze.js` OK.
  - The full `test:ui:e2e` was still running at the end of the window; result below when done.
- **Live after:** a Vercel redeploy (server) and the next app build (screen texts).

**2026-11-27 open-vocabulary accuracy test (owner: "yes, run live"; 21 owner photos; `scripts/scan-verify/benchmark-open.mjs`).**
- **Model right** (strict: correct model family):
  - Llama 3.2 11B (today's scanner model): **16/21**.
  - Llama 4 Scout: **13/21**.
- **Make right:** 19/21 for each.
- **Llama 3.2** missed Roma (said 812), Apollo IE (said Valhalla), Revuelto (said Sián), Valkyrie (no answer) and SF90 (said F8). It got every hard hypercar: LaFerrari, P1, Chiron, 918, Agera RS.
- **Scout** missed LaFerrari, P1, 918, Chiron (said La Voiture Noire), Agera (said Pagani), Apollo, Revuelto, and the AMG GT Black Series (said a 4-door GT 63).
- **Guessed horsepower** is unreliable: 0–8 % off on famous cars, but up to 116 % off (Agera RS). Do not show AI-guessed specs.
- **Cost:** about 32 neurons per call for Llama 3.2 (the image is about 6,500 input tokens) and 38–53 for Scout. That is one short prompt per call; the production scanner pipeline was measured at about 165 per scan (V1_HEALTH).
- Total used: about 2,300 neurons.
- First run: a script bug read Llama 3.2's already-parsed JSON as "[object Object]". Fixed and rerun for Llama 3.2 only.
- Reports: `docs/ui-migration/test-runs/accuracy-2026-11-27T03-52-48-248Z/` (Scout) and `…T03-56-43-962Z/` (Llama 3.2).

**2026-11-27 rare-car accuracy test** (20 Wikimedia Commons photos, free licences, downloaded with the owner's OK; answer key and sources in `scripts/scan-verify/labels-rare-2026-11-27.json`).
- **Model right (strict):**
  - **Llama 3.2: 13/20**. Right: 21C, MC20, T.50, 57SC Atlantic, F1, LFA, Veneno, Regera, One-77, Sesto Elemento, Lykan, Monza (said SP1), Divo.
  - **Llama 4 Scout: 5/20**.
- **Llama 3.2 wrong:**
  - Nevera (said Venom F5);
  - Venom F5 (said "Vredestein Vencer Sarthe");
  - Egoista (said Sesto Elemento);
  - Amphicar (unknown);
  - CCXR (said "Cobra Cobrastyle");
  - XJ13 (said XKSS);
  - Utopia (said Zonda C12 S).
- **Both test sets together:** Llama 3.2 **29/41 (71 %)**, Scout **18/41 (44 %)**.
- **When both models named the same car, it was right in 14 of 15 cases** (the miss was the Revuelto, which both called a Sián). Agreement between two calls is a strong confidence signal for "AI guess".
- Text hints in frame: the #16 plate "ONE 77V" and a "CZINGER" sign in #01.
- About 1,170 neurons (about 3,480 for the day including the first test).
- Report: `docs/ui-migration/test-runs/accuracy-2026-11-27T10-53-14-365Z/`.

**2026-11-27 protected window 5 (owner: "guard lifted"): the AI guess needs two models to agree** (`proposals/PROTECTED_WINDOW_5.md`, D44). Start commit `adb4815`.
- **Change:** on the AI-guess path only, `/api/analyze` asks Llama 4 Scout separately (no hint of Llama 3.2's answer).
  - The guess is shown only when both name the same make and model.
  - A disagreement, an error, a timeout (10 s at most, within a 30 s request budget) or missing credentials gives the make-only result (owner's choices).
  - Kill switch `AI_GUESS_ENABLED=false`.
  - Files: `src/api/analyze.ts` + the same hand edit in `api/analyze.js`. `ScannerModal.tsx` was lifted but not changed.
- **Commits:** A `3a5da61`, B `51fbb42` (both `--no-verify`, as in window 4), C `2b6360c`. Guard files restored before A; `check:protected` 747/747 OK.
- **Evidence** (outputs in `docs/ui-migration/test-runs/window5/`):
  - `test-ai-guess.ts` 130 PASS / 0 FAIL on source and bundle (agreement table from the benchmark pairs; Scout call with a stub fetch: replies, 500, bad JSON, timeout, no credentials, nothing secret logged);
  - the rule replayed on the 41 benchmark pairs: 15 guesses, 14 right (the miss: Revuelto called a Sián by both);
  - `test:scanner` 12/15 = baseline; tsc 0; lint 0 (no warnings in the changed files); build 0; `node --check api/analyze.js` OK.
  - e2e: part 1 30/33, part 2 30/32 on the first run. The 5 failures were notifications, hunts hidden, streak, rank and chat: `getState` undefined or timeouts. I had run `npm run build` while part 1 was running, which rewrote the served files. Rerun one at a time, all 5 pass (`e2e-rerun-5.txt`). No client file changed in this window.
- **Cost:** only guess-path scans make the extra call, about 40–50 neurons each, about 5.5 s at the median.
- **Not tested:** a live Scout call through the endpoint (no live calls in this window). The request shape is the one the benchmark used live.
- **Live after:** a Vercel redeploy. No app build needed.

**2026-11-27 recognition phase 1: measurement infrastructure (owner: "approved in principle"; D45).** No live call, no download, no protected file changed.
- **Baseline:** `7b43ea1`, `check:protected` OK 747/747, `test:scanner` 12/15. `public/google296317389459e1cb.html` untouched.
- **Audit:** `docs/ui-migration/recognition/AUDIT.md`, line references checked by hand. Suspected main cause of misses: the classifier turns a right raw answer into make-only when no hand-coded keyword evidence separates it from the same-make catalogue peers, all seeded at 0.50 (`hierarchicalClassifier.ts:1059-1072`). Also suspected:
  - keyword make locks (taxi = Toyota, round tail lamps = Nissan) and the "coach"/"bus" reject rule;
  - Verify A overwriting the main answer;
  - the pairwise call's uncontrolled random order and 384-token cut-off;
  - an uncalibrated confidence formula (the model's own confidence is never read).
  All stay "suspected" until the e2e harness measures them.
- **Harnesses** in `scripts/scan-verify/bench/` (README has the commands and approval rules):
  - provider-only `run-provider.mjs`: Llama 3.2, Scout, Gemma 4, Qwen 3.8, Moondream; Mistral and the 2 embedders only after a format check;
  - end-to-end `run-e2e.mjs`: the unmodified handler, a Supabase stub, network limited to Cloudflare, every call recorded;
  - `analyze-results.mjs`: Wilson intervals, McNemar + Holm, bootstrap, agreement given agree / disagree, vote, segments, downgrade table, test-retest, policy fitted on dev and checked on held-out;
  - `prepare-dataset.mjs`: dHash duplicates and a seeded identity split;
  - manifests with prompt, model, image and settings hashes.
- **Offline tests:** `test-libs.mjs` 95/95; `test-e2e-offline.mjs` 17/17. In the e2e test the real handler, given a fake Llama answer "Lamborghini Countach", returned make-only, then window 5's second opinion made it `not_in_catalogue`. Outputs are in `docs/ui-migration/recognition/test-output/`. Lint 0 warnings in the bench code; scanner 12/15 = baseline; `check:protected` OK.
- **Existing runs re-analysed** (`recognition/baseline-2026-11-27.md`, no calls):
  - Llama 3.2: 29/41 = 70.7 % [55.5–82.4]; Scout 19/41 = 46.3 % [32.1–61.3]. Paired McNemar p = 0.021.
  - Agreement: 15/41 shown, 14 right (93.3 % [70.2–98.8]).
  - Scout is 19/41 here against 18/41 before: the new scorer accepts aliases and accents.
- **Waiting for the owner:**
  1. the photo list `recognition/DATASET_CANDIDATES.md`: 84 car + 29 open-set from Commons, metadata only. Commons could not meet the night / far / modified minimums, so the owner's street photos would help.
  2. the format-check live run (about 10 requests, at most about 1,150 neurons; up to about 2,300 if every first request shape is rejected);
  3. the Vercel values of `AI_PIPELINE` / `VISION_PROVIDER`, to confirm the e2e environment matches production.
- **Changes from the plan:**
  - Documents went to `docs/ui-migration/recognition/` because `test-runs/` is untracked.
  - The "never run" note for `run-e2e.mjs` is in the bench README, not `PROTECTED_FILES.md` (guard tooling).
  - `qwen3-vl-embedding-2b`'s model page returns 404, so it is checked by one request, not assumed.
- **Environment:** one Bash call failed with "fork: Permission denied" (seen before); the retry worked.

**2026-11-28 card photos disappeared from the garage (owner report; branch `fix/card-photos`, protected-change, owner: "guard lifted, fix photos"; D47).**
- **Not lost:** all 19 server cards still hold their photo (`garage.image_url`, `data:` JPEG; checked read-only), and the phone keeps each photo in IndexedDB.
- **Cause (reproduced in Chromium, the same engine as the Android WebView):**
  1. On start, `getSavedGarage` restores photos from IndexedDB as `blob:` addresses that die when the app closes.
  2. `persistLightweightGarage` saved those addresses as if they were permanent; it only converted `data:`.
  3. On the next start the restore skipped `blob:` entries, so the card showed the outline.
  4. Also, the delayed restore (`rehydrateCardImages`) replaced the whole garage with the phone's list, dropping the server photos loaded meanwhile. Only the newest card (still saved as `indexeddb://`) kept its photo: "all but one".
  5. Two more save paths (`equipCardSkin`, `updateCardInGarage`) wrote raw JSON, including `blob:` addresses and full photos, to localStorage.
- **Fix (`src/store/useApexStore.ts` only):**
  - save `blob:` as `indexeddb://<card id>` (a card `blob:` only comes from IndexedDB);
  - restore `blob:` entries too, building new objects (no in-place edits);
  - `rehydrateCardImages` fills photos card by card, keeps durable photos (`data:` / `https:`) and never adds cards;
  - the background sync uploads only durable photos;
  - the two raw saves use the safe save.
  - Affected phones heal on the next start of the next app build.
- **Test:** new e2e `card photos (fix/card-photos)`:
  - an affected phone (dead `blob:` + `indexeddb://`), 3 restarts, a real save, then a restart;
  - the merge keeps a server photo and adds no stray card.
- **Gate:** tsc 0, lint 0 (store warnings 37 → 35), build 0, scanner 12/15 = baseline, e2e: see the commit.

**2026-11-28 "Wrong car?" card corrections (owner plan + 9 additions; branch `feature/card-corrections`; D48).** Nothing applied live, nothing pushed, no protected file changed.
- **What it does:**
  - every minted card (reveal and garage detail) offers "Wrong car?": a search picker from the canonical registry (36 makes, 111 models, 150 generations, sourced specs) or "Other" (40 characters, word list incl. Cantonese / Chinese);
  - the card then shows the user's pick with an "Owner-identified" tag and "Est." specs (or "Specs unavailable");
  - rarity, XP, coins, value and the stored AI identity never change, so badges, quests, leaderboards and hunts keep counting the AI identity (owner's choice);
  - revert ("Use the AI's answer"); limits: 3 per card, 30 per user per UTC day (server);
  - flags: `CARD_CORRECTIONS` (Vercel) and `VITE_CARD_CORRECTIONS` (app); app on + server off → "Not available right now".
- **Files:**
  - migration + rollback `2026-11-28_card_corrections*.sql`;
  - `src/api/cards/correct.ts` + `api/cards/correct.js`;
  - `src/features/corrections/*`;
  - `scripts/build-correction-index.mjs`;
  - edits to `RelicCard.tsx`, `DiscoveryReveal.tsx`, `Card3DDetail.tsx`, `api/account/delete.js` + `src/api/account/delete.ts` (also clears the photo bucket);
  - `src/dev/ui/mountReveal.tsx` (dev only);
  - the privacy draft (P7);
  - owner steps: `db/APPLY_card_corrections.md`.
- **Card reward lock: every path that writes garage make / model / rarity / xp_earned / xp_awarded,** found by searching `src`, `api`, `scripts` and `docs/ui-migration/db`, and the PGlite result under the lock (`test-card-corrections-sql.mjs`):

  | # | Path | Who writes | Under the lock | Test |
  |---|---|---|---|---|
  | 1 | Sync upsert of unrecorded cards, `useApexStore.ts:2033` | app (authenticated) | same values pass; other columns save | PASS |
  | 2 | Post-mint upsert, `useApexStore.ts:2676` | app | row saves; different make / rarity / XP do not stick (server values kept) | PASS |
  | 3 | Direct update of make / rarity / XP (the security gap) | app or PostgREST | does not stick | PASS |
  | 4 | `updateCardUserMetadata` notes / specs, `:1721` | app | works | PASS |
  | 5 | Soft delete `pending_deletion_until`, `:2790` | app | works | PASS |
  | 6 | Restore from soft delete, `:2825` | app | works | PASS |
  | 7 | Delete own card (`purgeExpiredDeletedCards`) | app | works (delete, not update) | PASS |
  | 8 | New card insert (sync) | app | values kept (inserts not locked) | PASS |
  | 9 | `record_car_scan` (real RPC), mint | security definer | works | PASS |
  | 10 | `set_location_sharing` (real migration, rewrites the user's cards) | security definer | works, rewards untouched | PASS |
  | 11 | Moderation hide / restore (`submit_report` auto-hide, `admin_act`) | definer / service | works | PASS |
  | 12 | Admin / maintenance change of rarity | service role | works | PASS |
  | 13 | `apex_garage_xp_compat` trigger (fills empty xp_earned) | trigger | works | PASS |
  | 14 | `delete_user_account` (cascade) | definer | rows deleted with the user | PASS |

  Not database writers:
  - dev reset (`resetDevelopmentState`: phone only);
  - re-scan (`purchaseReScan`: buys a token);
  - mission rewards (`claim_mission_reward`: profiles only).

  One-off legacy migrations run as the SQL editor role, which the lock does not limit.
- **Tests:**
  - SQL 81/81 (rewards and leaderboard order unchanged, limits, RLS, hidden-card visibility, revert, 12-month purge, account deletion, word-list parity, rollback / re-apply, the 14 paths above);
  - endpoint 29/29;
  - account delete 26/26;
  - e2e: 5 new tests pass, including the real reveal: queued, sent after Add to Garage, persisted across a restart, retried, a final refusal kept and shown;
  - tsc 0, lint 0 (no warnings in new or edited files), build 0; full e2e and scanner: see the commit.
- **Found and fixed by the tests:**
  - Supabase query builders have no `.catch()` (the endpoint would have crashed on its first call);
  - the queue was keyed by user but loaded once (a correction could wait under the wrong key);
  - "Scunthorpe" (allow list added to the word list).
- **Open (logged in OPEN_QUESTIONS):**
  - the old `updateCardUserMetadata` probably overwrites `garage.specs` (protected store; no longer called by the new UI when the flag is on);
  - `scheduleCardDeletion` / `cancelCardDeletion` save raw JSON (full photos) to localStorage (quota risk; photos are now restored either way);
  - the photo opt-in stays hidden until there is age data (OQ-22).

- **Full e2e after the corrections commit (`f2fe624`):** part 1 35/35, part 2 35/35. The first part-2 run was cut off mid-run when the session ended and was rerun to completion. Scanner 12/15 = baseline; `check:protected` 747/747 OK.

## Update 1 — database foundations (2026-12-06; branch `update1/db-foundations` from `8646214`; DECISIONS D50)
- **State:** migrations written and tested offline. **Nothing applied to production.** Not merged.
- **Protected window (owner, 2026-12-06): `consume_scan_quota` ONLY, limit logic only** (Free 5 / day, Pro 20 / day +
  300 / calendar month via `is_pro()`; same signature, grants and codes; `/api/analyze`, `useApexStore.ts` and
  `record_car_scan` unchanged; no device id). Closed with this entry. `check:protected` OK (740/740 checksums).
- **New files** (`docs/ui-migration/db/`), apply in this order, each with `_rollback.sql` and an `APPLY_*.md`:
  1. `2026-12-06_entitlement_status.sql`: status columns on `apex_entitlements`, `is_pro()`, RevenueCat mapping;
  2. `2026-12-06_scan_tiers.sql`: tier caps in `consume_scan_quota`, `get_my_scan_quota()` ("X scans left today");
  3. `2026-12-06_ranks.sql`: `rank_seasons` (Season 1), `rank_definitions` (placeholders, TODO-tune), profile rank columns;
  3b. `2026-12-06_rank_points.sql` (owner approved the constraint change after the stop): `rank_points` currency,
     `economy_ledger.idempotency_key`, `award_rank_points()` (server only). Rollback deletes Rank Points entries;
  4. `2026-12-06_profile_settings.sql`: `profile_visibility`, `hide_collection_value`, `profile_private`,
     `complete_onboarding()`, `save_profile_settings()`, `get_public_profile()`, private-collection garage policy;
  5. `2026-12-06_block_gaps.sql`: profiles / follows / friend requests / conversations hidden across a block, cleanup trigger;
  6. `2026-12-06_feed_preferences.sql`: owner-only table.
- **Rank Points:** stopped on the live `economy_ledger_currency_type_check` (xp / coins only), then approved by the owner
  and written as its own migration (3b). Nothing calls `award_rank_points` yet. Season reset: TODO.
- **Changed from the owner's wording, to confirm:** visibility is a new column, not `default_privacy_level` (that column
  is per-card photo privacy and becomes `no_hunt_private` when hunts are off).
- **Live facts found (read-only catalog queries, 2026-12-06):** `profile_columns.sql` NOT applied (anon / authenticated
  still have table-level SELECT on profiles); B-5 (`record_car_scan_columns.sql`) NOT applied (garage has no
  `image_hash` / `xp_awarded` / `caption`, so `record_car_scan` still fails live); cost_guards, apex_pro, moderation
  applied; live function bodies equal the repo copies (CRLF only).
- **Tests:** `node scripts/ui-migration/test-update1-foundations-sql.mjs` 179/179 (156 before Rank Points) (PGlite; real cost_guards sections,
  apex_pro and moderation underneath). Mutation runs: without `block_gaps` 7 checks fail; without `scan_tiers` the tier
  checks fail; without the Rank Points same-key guard and index 6 fail. Existing SQL suites still pass: apex-pro 49/49, moderation 218/218, cost-guards 145/145,
  profile-columns 28/28. Scanner 12/15 = baseline (same 3 as 2026-12-02). Types: `src/types/dbUpdate1.ts`, tsc OK.
- **TODOs carried:** do not count failed / uncertain scans (scanner phase); feed filter value lists; Play purchase
  token / offer id are not in RevenueCat's webhook. (First batch committed as `610db2f`.)

### Update 1, second batch (2026-12-06, owner's second message)
- **B-5 checked live (read-only):** `record_car_scan` fails on every call (81 calls in 24 h, all HTTP 400,
  `column "image_hash" does not exist`); 49 garage cards in 48 h, 0 scan receipts and 0 `car_scan` ledger rows ever.
  Production plan for B-5, L6 `profile_columns` and Update 1: `docs/ui-migration/db/APPLY_PLAN_production_2026-12.md`.
- **L6 order fixed:** `ranks.sql` / `profile_settings.sql` grant SELECT on their new public columns explicitly, so they
  stay readable if `profile_columns` (column-level SELECT) goes in first. Tested both orders.
- **Monthly cap code:** `scan_tiers` refuses the 301st Pro scan of the month with `USER_MONTHLY_LIMIT_EXCEEDED`
  (`scope: month`, `cap` 300, `resets_at` 1st of next month).
- **Protected window 7 (owner, 2026-12-06): `/api/analyze` ONLY for the `USER_MONTHLY_LIMIT_EXCEEDED` error-code /
  message mapping** ("You have reached your monthly scan limit of N scans. Limit resets on the 1st."). No other scanner
  changes. Exact diff and steps: `proposals/PROTECTED_WINDOW_7.md`. This build must be on Vercel before `scan_tiers`
  is applied.
  **Done 2026-12-06** (owner: "guard lifted"; start commit `404074c`): one line added to `limitText` in
  `src/api/analyze.ts` and the same hand edit in `api/analyze.js`; nothing else in either file (diff: 2 files, +2 lines).
  Guard lines restored in `.claude/settings.json` and `PROTECTED_FILES.md` right after. Tests:
  `test-scan-quota.mjs` 39/39 against the bundle (new: monthly refusal is 429 `USER_MONTHLY_LIMIT_EXCEEDED`, exact
  text, cap 300, isPro, resetsAt, no AI call); `test-ai-guess.ts` ALL PASSED; `test:scanner` 12/15 = baseline (same 3).
  Not deployed.
- **Apply timing (owner):** everything except `scan_tiers` whenever approved; `scan_tiers` with the Update 1 app release
  (Free drops to 5 / day). Written into every Update 1 APPLY guide. The test re-applies in that production order
  (scan_tiers last) and checks the old quota function still sees Pro before it.
- **Reports:** no reason mapping; the report sheet shows the 11 reasons directly (`REPORT_REASONS` in
  `moderationData.ts`). `REPORT_REASON_FROM_UI` removed from `src/types/dbUpdate1.ts`. **Note for the report UI task.**
- **TODO, Profile tab task:** switch the app to `get_public_profile()` for other users, then a column-privilege migration
  to lock level / XP / spots / rarest find. Not now.
- **Accepted:** the Rank Points rollback deletes `rank_points` ledger rows.
- **Tests (second batch):** `test-update1-foundations-sql.mjs` 192/192; `check:protected` and `test:scanner` below.

### B-5 applied; `record_car_scan` uuid fix (2026-12-06)
- **B-5 applied live by the owner** (08:41 UTC; columns, trigger, index checked read-only). Builds with windows 1 + 3:
  versionCode >= 24, plus 8 and 12 (`db/APPLY_PLAN_production_2026-12.md`); the owner reports most installs on 1.0.24 (32).
- The owner's self-test then said "scan RPC fails on its own, before the location step (B-5): function
  uuid_generate_v4() does not exist" (the bug noted 2026-11-26 above, missed in the apply plan). Read-only checks:
  `uuid_generate_v4()` only in `extensions`; the RPC has `search_path = public, pg_temp`; one call in its body
  (`v_card_id := uuid_generate_v4()`); the live body equals `db/record_car_scan.sql` (md5 `d298d6eb…`, LF). No user
  scan since B-5; the app's fallback (direct garage write) is unchanged.
- **Protected window (owner, 2026-12-06: "Yes, option 1"): `record_car_scan` ONLY, the one `uuid_generate_v4()` call ->
  `gen_random_uuid()`.** New `migrations/2026-12-06_record_car_scan_uuid_fix.sql` + `_rollback.sql` +
  `APPLY_record_car_scan_uuid_fix.md`; the protected copy `db/record_car_scan.sql` is not edited (it stays the live
  text before the fix). The migration stops with "nothing changed" unless the live body is that copy. **Not applied**:
  the owner applies it.
- Tests: `test-location-sql.mjs` 85/85 (new section 10, Supabase-like `extensions` schema: reproduces the owner's
  message, then the RPC works; grants / owner / search_path unchanged; rollback and re-apply).

### 2026-12-10: production state re-checked; privacy fix merged in; Update 1 tests on the live L6
- **Production (read-only catalog, 2026-12-10):**
  - B-5 applied.
  - uuid fix **applied** (`record_car_scan` uses `gen_random_uuid()`; 78 scan receipts / 78 `car_scan` ledger rows,
    21 in 48 h = 21 new cards).
  - L6 **allow-list** `2026-12-08_profiles_public_columns.sql` **applied** (12 public columns, `get_my_profile`
    `search_path=""`).
  - `profiles_clear_coordinates` **not applied**: 137 / 137 rows are `0, 0`, the column default; nothing reads them.
    Safe to apply at any time.
  - Update 1: nothing applied.
  - Details: `db/APPLY_PLAN_production_2026-12.md`, "Live state 2026-12-10".
- **Live build 1.0.24 = `51a28a6`** (AAB `Apex-main/android/app/release/app-release.aab`, 2 Dec 17:02, manifest
  1.0.24 / 32; 84 of 85 web files byte-identical, `icons.svg` line endings only). It has windows 1 and 3.
  Known gap after the allow-list: its Settings → Location sharing read is refused (shows the phone's copy); fixed in
  the app here, ships with the next build.
- **Commits on `update1/db-foundations`:**
  - `aecae2e` CarNET attribution link + apexcars.app legal links (were uncommitted). `.gitignore` gains `/labels.csv`
    and `scripts/carnet-*.mjs`. `ios/App/CapApp-SPM/Package.swift` restored (the Windows `cap sync` had written
    backslash paths); the 4 `visual-diff/pro/*.png` stay uncommitted.
  - `292d487` = `fix/profiles-column-privacy` `71d9856`, cherry-picked on the owner's request to bring the branch in
    (`git merge` is denied by the guard hook; cherry-pick goes through its approval prompt). `9fb4f1f` (guard baseline rebased to `51a28a6`) was **not** brought over:
    this branch already has a later baseline (`d73408d`). It brings the allow-list migration, its rollback, the
    coordinate clean-up, `APPLY_profiles_public_columns.md`, the SUPERSEDED guard in `2026-11-22_profile_columns.sql`
    + its APPLY guide, and `locationSharing.ts` reading through `get_my_profile()`.
  - `14a66a0` `test-update1-foundations-sql.mjs` applies the allow-list in its base build, before Update 1 (production
    order), and replaces the old deny-list section.
- **Tests (2026-12-10):**
  - `test-update1-foundations-sql` 198/198; `test-profiles-public-columns-sql` 70/70; `test-profile-columns-sql` 2/2.
  - `test-location-sql` 85/85; `test-apex-pro-sql` 49/49.
  - `check:protected` OK (740/740).
  - `test:scanner` 12/15 = baseline (`test-runs/scanner-2026-12-10T02-39-00-875Z`).
- **Push:** not done from here: the guard hook denies `git push`. Owner pushes.
- **RevenueCat entitlement `apex_pro` (DECISIONS D51):** the live `apex_apply_revenuecat_event` only grants Pro for
  `pro`, so real purchases would be `not_pro`. Fix:
  - `PRO_ENTITLEMENT_ID` (`src/features/pro/proEntitlement.ts`); `billing.ts` uses it; `PRO_PRODUCTS` removed.
  - New migration `2026-12-10_revenuecat_entitlement_id.sql` + rollback + `APPLY_revenuecat_entitlement_id.md`
    (**not applied**; apply before purchases are switched on and before `entitlement_status`).
  - `entitlement_status.sql` + rollback use `apex_pro`.
  - Tests: new `test-revenuecat-entitlement-sql` 19/19; `test-revenuecat-webhook` 35/35 (an `apex_pro` event sets
    `is_pro = true`, `pro` / other do not); `test-update1-foundations-sql` 200/200 (fix in the base build; real ids
    `apex_pro_annual:annual`; a `pro`-only event is `not_pro`).

### 2026-12-10: UI refresh audit and Profile + rank badge directions (docs only, no app code)
- **Screens:** 375×812 @2x, light, offline with fixture data, photos from `carnet-test/`: `visual-diff/refresh-audit/`
  (home, home-full, garage, card-detail, settings, profile, profile-full). The capture script was a scratch file built
  on `offline-browser.mjs`; the scanner was never opened.
- **Review page:** `redesign/refresh/index.html` (screens, causes, Directions A rank plate / B showcase / C earned
  colour, rank-vs-rarity colour rules). Published privately as the "Apex UI refresh" artifact.
- **Found (not fixed):** D49 leftovers. The Profile avatar still has a yellow glow (`profile.css` `.pf-glow`). There are
  three rarity palettes at once: the D49 dots, `src/ui/tokens.ts` `rarity` (Profile rarest cards, violet Epic) and
  `RARITY_CONFIG` (Garage filter chips). Home shows Daily Spotlight twice. The card view has three ways to close it.
- **Scope:** levels 1–3 added to the Update 1 plan doc ("UI refresh scope", under Build order). Level 1 rides with
  Update 1, level 2 only if ahead, level 3 = Update 2. Direction C needs a D49 amendment plus a single rarity palette first.
- **Owner decision (same day, DECISIONS D52):** Profile = A's rank plate + B's rarest-card cover. C's colours go to
  Update 2 (D49 amendment + one rarity palette). Four small fixes added to Update 1: avatar glow, Daily Spotlight once,
  one close action on the card view, Garage chips on D49 dots. Photos in shipped screens: own, partner or CC0 only.

## Update 1 onboarding + trial paywall (branch `update1/onboarding` from `af9ca6d`, 2026-12-10)
Plan approved by the owner (trial-first onboarding, plans, two questions, existing-user offer, "Please update" gate,
local trial reminder; behind `VITE_MONETIZATION_ENABLED`). Parts, each committed:
1. Pure logic + tests: `src/features/onboarding/flow.ts`, `onboardingAnswers.ts`, `src/features/update/appConfig.ts`,
   `src/features/pro/proPerks.ts`, `trialOffer.ts`; `npm run test:onboarding`.
2. Trial, plans and question screens in `OnboardingModal`.
3. Existing-user trial offer host.
4. `2026-12-10_app_config.sql` (`get_app_config()`: `min_supported_version_code`, `scan_tiers_live`) + update gate.
5. Trial reminder (`@capacitor/local-notifications`).
Done 2026-12-10, commits `0f230a8` `43f6f82` `6ab4538` `58662be` `686c0c9` + verification commit. Checks:
`npm run test:onboarding` 83/83; `test-app-config-sql.mjs` 21/21; build + bundle audit pass; lint clean on the changed
files; check:protected OK (740/740); test:scanner 12/15 (= baseline); test:ui:e2e 75/76 (the one failure, "location
sharing (A2, B-8)", fails the same way on the base `af9ca6d`; "discovery (guest…)" flaked once, passed on rerun).
Screenshots: `docs/ui-migration/visual-diff/onboarding/` (`node scripts/ui-migration/shots-onboarding-pro.mjs`).
Device steps: `docs/ui-migration/test-runs/2026-12-10_trial-device-test.md`.
Open: the Android side of `@capacitor/local-notifications` is added by the release script's Capacitor sync (rewrites
protected generated files, not run here). Existing paywall / Home copy still says 30 / 10 scans (scans-left task).

Follow-ups (owner, 2026-12-11):
1. "Please update Apex" gate runs in every Android build, not only with `VITE_MONETIZATION_ENABLED`; still fail-open
   (`updateGateActive()` in `appConfig.ts`; `npm run test:onboarding` 86/86).
2. e2e "location sharing (A2, B-8)": the app was already fixed in `292d487` (reads its own `location_sharing` through
   `get_my_profile()`), but the test still stubbed and asserted the old direct `profiles?select=location_sharing` read,
   so it failed on `af9ca6d` too. Test now stubs `rpc/get_my_profile` and also asserts there is no direct `profiles`
   read of `location_sharing`. Live 1.0.24 still uses the direct read (refused since the allow-list): it shows the
   phone's saved copy; the server keeps enforcing the saved value. 5 of 142 profiles are `hidden` (read-only, 2026-12-11).
   `test:ui:e2e` 76/76 (UI_E2E_PART 1: 38/38, 2: 38/38).
3. Release checklist in `docs/ui-migration/test-runs/2026-12-10_trial-device-test.md`: Capacitor sync through the
   release script, check `@capacitor/local-notifications` is in the three generated Android files before building
   (not there yet), reminder scheduled on the device after a test trial.

## Update 1 scans left (branch `update1/scans-left` from `f7dbf26`, 2026-12-11)
Plan approved by the owner: "X scans left today" from `get_my_scan_quota()`, the out-of-scans screen with the Pro
upsell (the onboarding plans screen), the 30 / 10 copy fixed, all of it only with `scan_tiers_live` on. With it off,
today's behaviour is unchanged. The server stays the real limit.
Commits:
- `7f7a63e` pure logic + tests: `scanQuota.ts` (`quotaView`, copy, `scanCopy`), caps in `get_app_config()`.
- `223ede2` **migration, not applied:** `db/migrations/2026-12-11_scan_caps_single_source.sql`. The caps live only
  in `apex_settings` (`scan_cap_free_daily` / `scan_cap_pro_daily` / `scan_cap_pro_monthly`). `consume_scan_quota`,
  `get_my_scan_quota` and `get_app_config()` read them, with no 5 / 20 / 300 in SQL. A missing key → the env cap, no
  monthly cap, and `RAISE WARNING`. The migration refuses unless all three keys are numbers. Rollback, guide
  `db/APPLY_scan_caps_single_source.md`, row 4b in `APPLY_PLAN_production_2026-12.md`; `test-scan-caps-sql.mjs` 41/41.
  **Owner to apply.**
- `ebc3b61` UI: Home line, out-of-scans layer, `ScanLimitPaywall` routing, copy through `scanCopy()`,
  `onboarding-pro.css` now uses `var(--font-body)`. Plain "Manrope" had fallen back to the system font.
- `48b81c5` `scanLimitInputs()`. The app-config store now starts from the cached copy.
  `proposals/PROTECTED_WINDOW_8.md`.
- **Protected window 8 (owner, 2026-12-11): `src/utils/scanLimit.ts` ONLY.**
  - Same exports and signatures. New `setServerScanQuota()` / `setLocalFreeCap()` (plain module values).
  - While tiers are live and this session has a server answer, the scanner's count and shutter gate follow the server,
    for free and Pro (Pro at 20 a day / 300 a month gets the out-of-scans screen).
  - Tiers live with no answer (offline, RPC failed): local count against the cached free cap (5).
  - Tiers off or no config ever loaded: the legacy 10.
  - `ScannerModal.tsx`, `useApexStore.ts` and `aiVisionService.ts` are untouched.

  **Done 2026-12-11** (owner: "guard lifted"; start commit `48b81c5`). The edit was parked once as a patch, because the
  stop hook refuses to end a session with a protected file changed. It was then landed on the owner's OK:
  - `3c5eedc` window 8 (`--no-verify`, owner-approved);
  - `559d2ff` re-protect: new checksum for `scanLimit.ts` only, BASE_COMMIT → `3c5eedc` (`--no-verify`,
    owner-approved);
  - `d18c8c3` GUARD_COMMIT → `559d2ff` (normal commit).

  Guard lines restored in `.claude/settings.json` and `PROTECTED_FILES.md` before `559d2ff`.
  Tests:
  - `test-scan-limit.ts` 20/20 (in `npm run test:scans`);
  - `test:scans` 42/42;
  - `test:scanner` 12/15 = baseline (the same 3, same line counts).
- **Note for the scanner-rebuild phase:** on a server quota refusal, open ScanLimitPaywall instead of the message
  (aiVisionService.ts + ScannerModal.tsx).
- **Scanner-rebuild phase backlog (owner, 2026-12-11):** save on reveal (auto-mint every identified car), so a used
  scan always ends in a card. Until then the D54 reveal asks "Save this card to your Garage?" (Save / Discard) when a
  new card is left unsaved (DiscoveryReveal.tsx only; ScannerModal unchanged).

Checks:
- `npm run test:onboarding` 89/89; `test-app-config-sql` 21/21; `test-update1-foundations-sql` 200/200;
  `test-scan-quota` 39/39.
- `test:ui:e2e` 77/77 (part 1 39/39, part 2 38/38). New test "scans left (2026-12-11)": Home line, 0 → out-of-scans
  with plans (free), without them (Pro day / month), the scanner gate at the server's 0, the server's cap change
  followed, tiers off unchanged (local 10), guests get no count.
- Build passes; lint clean.

Screenshots at 375 px: `docs/ui-migration/visual-diff/scans/`. The onboarding shots in `visual-diff/onboarding/`
were re-taken after the font fix (`shots-onboarding-pro.mjs`, 10 screens). Since then they also have
`.ob button { font-family: inherit }`, because buttons don't inherit the font and links like "See all plans" were in
the system font. That CSS line came after the e2e halves; the scans e2e test and the onboarding shot script passed
again after it.

## Update 1 Profile + ranks (branch `update1/profile-ranks` from `d5a4429`, 2026-12-11; DECISIONS D53)
Plan approved by the owner with three changes (pre-B-5 cards 10 RP flat up to 50; same model same day: 3 score, then
0; thresholds kept, reviewed after ~3 weeks). Order: migration → rank client → tab bar variants (screenshots to the
owner) → Profile + badge + ladder → Rank board / public profiles / privacy → D52 fixes → cleanup after the nav pick.

Commits:
- (1) **migration, not applied:** `db/migrations/2026-12-12_rank_points_sync.sql` + rollback, guide
  `db/APPLY_rank_points_sync.md` (with the read-only rank-points report), row 4c in
  `APPLY_PLAN_production_2026-12.md`. `test-rank-points-sql.mjs` 47/47 on `rank-base.mjs` (production shape in apply
  order); foundations 200/200, scan-caps 41/41, app-config 21/21 unchanged. **Owner to apply.** `6e806c1`
- (2) `ecb069e` rank client (`rankClient.ts`: sync on account change / after a scan / on resume, per-account cache,
  profile-column fallback), `rankMath.ts` (pure, `test:rank`), the "+RP" toast (held while the scanner is open).
- (3) `418f329` three Profile tab-bar variants behind `localStorage['apex.navVariant']` (default bar unchanged);
  screenshots `visual-diff/profile/nav-*` sent to the owner. **Waiting for the owner's pick (1 / 2 / 3).**
- (4) `ce84573` Profile rebuilt (D52 A + B): rarest-card cover (empty state + Scan), avatar without glow (D52 fix 1),
  rank plate → ladder screen (`RankLadderScreen.tsx`, "How to earn" from `rank_point_rules`), box-less stats
  ("Cards"), one big + two small rarest tiles, share (text + Play Store link). The XP "Rank" button is gone.
- (5) `391da8e` Rank board on rank points (public rank columns only); other users through `get_public_profile()`
  (old direct read only if the RPC is missing), same cover + read-only plate, private collection line + pill;
  Settings › Privacy "Who can see your profile" + "Hide collection value" via `save_profile_settings()`.
- (6) `85bfcbd` D52 fixes 2–4: Daily spotlight once, one close action on the card view, one `rarityDot()` for Garage
  chips / list rows, Home carousel and RelicCard. Shots `visual-diff/profile/d52/`.
- (7a) `1f6db5f` e2e updated for the new Profile / public profile / board, plus new tests: rank toast, privacy.
  Gate on this commit + the fix after it (2026-12-11): `test:ui:e2e` part 1 40/40, part 2 39/39 (79/79);
  `test:scanner` 12/15 (baseline, unchanged); `test:rank` 30 + 47/47; `build` OK (bundle audit passed);
  `check:protected` 740/740.
- (7b) superseded by the owner's navigation map (D54): the variants and their switch were removed in D54 P1.

Known, not in this task: Garage list view shows a broken-image icon for a card without a photo (seen in the D52
shots; was already so).

### Backlog
- **Season 1 reset. REMINDER: start by 10 Feb 2027; must be live before ~10 Mar 2027** (Season 1 ends 3 months after
  `ranks.sql` was applied on 2026-12-10; exact `rank_seasons.ends_at` in the database). Nothing resets points today.
  Plan: a server job (or owner-run function) that, at the season's end, writes a negative `season_reset:<season id>`
  entry per user through `award_rank_points()`, opens Season 2 in `rank_seasons`, and keeps a final-standings snapshot.
  Decide first: full reset or soft reset (e.g. keep a share), and whether legacy / first-model keys pay again.
- Column lock on `profiles.level / xp / total_spots / rarest_find` once nothing reads them from other users. The
  Rank board no longer does (D53). Still reading other users' `level`: `friendsData.ts` (Friends board + search),
  `CommentsModal.tsx`, `MediaPostComposerModal.tsx`, and the feed load in `useApexStore.ts` (**protected**: needs an
  owner window). `get_public_profile()` returns level / XP / spots itself, so it is not a blocker.

## Update 1 navigation map (same branch `update1/profile-ranks`, after `ec5e6b3`, 2026-12-11/12; DECISIONS D54)
Owner's map: tabs Home · Map · [Scan] · Garage · Profile; feed-first Home; ranks / friends under Profile; Settings
regrouped; back top left, actions top right, details as sheets, tabs keep scroll, re-tap to top, old jumps redirect.
Plan approved 2026-12-11 (order P1, P2, P3, P4, P7, then P5, P6; screenshots before each commit; no push / merge).
No protected file edited (check:protected 740/740 before every commit).

Commits (screenshots `docs/ui-migration/visual-diff/nav-map/<phase>/`, `node scripts/ui-migration/shots-nav-map.mjs <phase>`):
- P1 `4fb30b3` tab bar Home · Map · Scan · Garage · Profile (variants removed), tab scroll memory + re-tap to top,
  social layers (profile, chat, inbox, board, friends, post, search, ladder, stats, edit profile), old jumps redirect.
- P2 `1a01613` feed-first Home: header logo + search / bell / inbox; Today strip (streak, scans left, spotlight,
  quests, rank this week, Apex Pro last and only while buying is on) with sheets; For you · Friends feed with paging
  and "You're all caught up"; post detail + comments sheet; inbox; spotter search.
- P3 `c22e566` Profile: "n Friends" → Friends · Requests, Edit profile screen, All stats (Verified / All, badges),
  rank plate → ladder → Leaderboard (Friends / City / Country / Global), posts → post detail.
- P4 `438cf59` Settings: Apex Pro · Privacy · Notifications · App · Help & legal · Account · Admin;
  `openSettings(section)`; Help centre `LEGAL_LINKS.help` = https://apexcars.app/help (**owner confirms the path
  before release**).
- P7 `352db5e` reveal: Add to Garage first and largest; Post to feed, Share story, Wrong car?, Scan again;
  scans-left line; "Save this card to your Garage?" Save / Discard on an unsaved close / back; story image 1080×1920
  (`src/features/share/storyImage.ts`); `@capacitor/filesystem` 8.1.6 added.
- P5 `255e217` Map: "My map" + city, city search top right, pin → bottom sheet, "Hunts nearby" only with the Hunts
  flag (Hunts chip hidden otherwise).
- P6 `14583fa` Garage: sliders → "Sort and filter" sheet (Newest / Oldest / Rarity / A–Z kept on the phone, Grid / List,
  "Recently deleted (n)" restore bin; bin cards are out of the grid); card detail Post (composer with the car and
  its photo) · Share (story image) · Favourite (per account on the phone) · Delete / Restore.

Gates (each phase, offline): `test:ui:e2e` both halves (P5: 44/44 + 44/44; P6: 44/45 + 42/45, the 4 were
timeouts while the PC slept overnight and each passes alone, switch and discovery 3/3), `test:scanner` 12/15 (baseline, the
same 3), `check:protected` 740/740, `build` + bundle audit, `tsc`, oxlint on the changed folders. Known flake: the
rank "+RP" toast test failed once under full load (P7 gate) and passes alone (3/3); seen before.

Owner steps before release:
1. Apply migrations 4b `2026-12-11_scan_caps_single_source.sql` and 4c `2026-12-12_rank_points_sync.sql`.
2. Release build: the Capacitor sync must add `@capacitor/local-notifications` and `@capacitor/filesystem` to
   `android/`; check both (commands in `test-runs/2026-12-10_trial-device-test.md`, release checklist step 3). On
   2026-12-12 neither is in `android/` yet.
3. On a device: Share story opens in Instagram Stories and WhatsApp (image: photo, card, name, rarity, @handle, APEX,
   "Get Apex on Google Play" + apexcars.app, no location).
4. Confirm the Help centre URL.

## Update 1 polish (branch `update1/polish` from `update1/profile-ranks` @ `42ff6a5`, 2026-12-13; DECISIONS D55)
Owner's task: the get link, motion on four moments (D49 look, Framer Motion / CSS, reduced motion, smooth at 4× CPU),
then the release plan. Plan approved 2026-12-13 with notes (rank share uses the get link; LevelUpModal retired in the
new UI; internal testing then staged production; compare with Apex-main's Android shell). Strips before each commit.
No protected file edited (`check:protected` before every commit).

Commits (strips + mp4s `docs/ui-migration/visual-diff/polish/<moment>/`, `node scripts/ui-migration/record-polish.mjs <moment>`):
- 1 `6651640` `GET_APP_URL` = https://apexcars.app/get on the story image, its share text and the Profile rank share.
- 2a `83cfdad` reveal: make 100 / model 260 / rarity 420 ms, card lands at 640 ms (spring) under the leaving text,
  buttons at 760 / 800 ms; card pre-mounted (no 90 px jump); tap to skip; sound + haptic once on landing.
- 2b `1f71ec5` `RankMoment`: "+N RP" compact card (count-up, bar, 2.6 s) and the rank-up sheet (badge, "You're now
  …", See ladder / Done); LevelUpModal legacy-only, a level-up is a line in the same moment.
- 2c `a62eeba` `ProWelcome`: circle → tick, "Your free trial has started" / "Welcome to Apex Pro", fine print, perks,
  Start scanning; trial offer + out-of-scans plans (full screen), paywall sheet success, onboarding tick line; not
  after restore or pending.
- 2d `7f8dd75` Home first entry once per app session: Today cards 0/40/75/105/130 ms, posts 1–3 90/140/180 ms.

Frame rate (Chromium, 4× CPU, frames over 20 ms / longest): reveal 2–3 of ~90 (29–38 ms; before: 1–2, 30–40 ms);
"+RP" 3/55; rank-up 1/57; welcome 1/56 (the mount frame, ~62 ms); Home 1–2/44, the long one is Home's own mount
(101–168 ms with the entrance off, 109–137 ms with it). A real mid-range phone check is in the device test.

Gate (2026-12-13, at `7f8dd75`, offline): `test:ui:e2e` part 1 46/47 (friends: a page reload mid-test, 3/3 alone),
part 2 46/46; `test:scanner` 12/15 (baseline, the same 3); `test:rank` 30 + 47; `build` + bundle audit passed;
`check:protected` OK; `tsc` and oxlint clean on the changed folders. New e2e: reveal motion, rank moment, pro
welcome, home entry (each 3/3 alone).

### Release plan (proposal, 2026-12-13; nothing done by Claude: no merge, push, sync or release)
- **Branch:** the Update 1 branches are one line (db-foundations ⊂ onboarding ⊂ scans-left ⊂ profile-ranks ⊂ polish),
  so `release/update1` is a new branch at the polish tip; no merge needed. `main` can fast-forward to it later.
- **Android shell (owner note 4, compared read-only):** release builds come from
  `Downloads\Apex-main\Apex-main\android` (D33/D35: it reads this repo's plugin list and copies this repo's synced web
  build). The version is set there: 32 / 1.0.24 → **33 / "1.1.0"** (by hand; the prepare script only adds 1). This
  repo's protected `android/app/build.gradle` (6 / 1.0.5) is not used for releases: no protected window needed.
  Differences: Java 17 (here) vs 21 (shell); the shell alone has the manifest, icons, splash, MainActivity,
  variables.gradle (min 24 / target 36 / compile 36) and signing with env variables **plus hardcoded fallback
  passwords in its uncommitted working copy** (never committed or pushed; keystore untracked): remove the fallbacks.
  Same applicationId, Capacitor config, plugin JSON, camera plugin (line endings only). No google-services.json in
  either (Google sign-in uses the Web client ID).
- **Checklist, in order:**
  1. Apply migrations 4b `2026-12-11_scan_caps_single_source.sql` and 4c `2026-12-12_rank_points_sync.sql`.
  2. `apexcars.app/get` (Android → Play, iOS → waitlist) and `apexcars.app/help` live.
  3. Create `release/update1` at the polish tip; full offline gate on it.
  4. In this repo: build, then the Capacitor sync (adds local-notifications + filesystem); re-protect (guard baseline).
  5. Check both plugins in the three files (`test-runs/2026-12-10_trial-device-test.md`, checklist step 3). No match = stop.
     Optional: drop `SCHEDULE_EXACT_ALARM` in the shell's manifest (`tools:node="remove"`); a 2-days-before reminder
     does not need an exact alarm.
  6. In the shell: versionCode 33 / "1.1.0"; build the signed AAB (the release guard copies this repo's build).
  7. Device test (mid-range Android): trial reminder scheduled + cancelled, Share story into Instagram / WhatsApp,
     the four motion moments, Hunts hidden, an old link opens Home.
  8. Play Console: internal testing, then production staged rollout 20% → 50% → 100% (no closed testing).
  9. Later: raise `min_supported_version_code` once most users have 33.

### Update 1 build 1.1.0 / 33 (2026-12-13, owner's request)
- Web build from `b86096b` with `VITE_MONETIZATION_ENABLED=true` (this build only; `.env.local` unchanged) and
  `VITE_ENABLE_ADMIN=false`; bundle audit passed. Owner ran the Android sync (adds filesystem + local-notifications).
- Committed: `7e7bebe` sync (`--no-verify`, owner's OK), `602d77b` checksums + `BASE_COMMIT` (`--no-verify`, owner's
  OK), `f5dc557` `GUARD_COMMIT`. `check:protected` OK, 781/781.
- Shell (`Downloads\Apex-main\Apex-main\android`, outside git use here): versionCode 33 / "1.1.0"; the signing lines
  had a dangling `?:` left after the hardcoded fallbacks were removed (build failed) — removed; passwords come from
  env or the user `~/.gradle/gradle.properties`. Built with jbr-21: `assembleRelease bundleRelease` OK.
- Checked: APK `org.juliankaiser.apex` 33 / 1.1.0, target 36; same signing certificate as the live 1.0.24 AAB;
  128/128 web files identical to this repo's synced build; 12 plugins incl. filesystem + local-notifications (in
  `capacitor.plugins.json` and the dex); POST_NOTIFICATIONS present, no SCHEDULE_EXACT_ALARM.
- Outputs: `app/build/outputs/apk/release/app-release.apk` (copy: Desktop `Apex-1.1.0-33.apk`, SHA-256
  `dd1a7ad3…36bf`) and `app/build/outputs/bundle/release/app-release.aab`. Nothing uploaded, pushed or merged.

### Security audit + pre-release migrations (2026-12-13)
- Read-only audit (location privacy, RLS / definer functions / client writes, API routes, secrets, CarNET): findings
  and ratings in the session report; decisions in DECISIONS D56.
- Written, NOT applied (owner applies): `2026-12-13_location_grid.sql`, `2026-12-13_garage_insert_guard.sql`,
  `2026-12-13_function_grants.sql` (+ rollbacks), guide `db/APPLY_prerelease_security.md`.
  `node scripts/ui-migration/test-prerelease-security-sql.mjs` → 65 passed, 0 failed.
- Open: the grid needs new location copy (app + privacy.html) and a rebuild of 1.1.0 before it ships.

### 1.1.0 / 33 rebuild with the grid location copy (2026-12-13, owner: "update and rebuild")
- `af6e2bc` copy: "Approx. · ~1.5 km area, after 5 min", privacy.html describes the cell centre, map ring 1.06 km.
  tsc / oxlint clean; e2e "settings (D54)", "map sheet follow-ups", "location sharing (A2" 3/3.
- Web build from `af6e2bc` (monetization on, admin off), bundle audit passed. Owner ran the Android sync.
  `b56af59` sync and `bf3d4f0` checksums + BASE_COMMIT (both `--no-verify`, owner's OK), `1d8cade` GUARD_COMMIT;
  `check:protected` OK 781/781.
- Gradle (jbr-21) OK. APK `org.juliankaiser.apex` 33 / 1.1.0, target 36, same signer as live (`acdb12c2…d037a`);
  128/128 web files identical to the synced build; 12 plugins; new copy present, "0.8–2.5 km" absent.
  Desktop `Apex-1.1.0-33-grid.apk` (SHA-256 `b7bc18c3…c0c4`); AAB in the shell's `bundle/release`. Replaces the
  earlier 1.1.0 build (`Apex-1.1.0-33.apk`), which was not uploaded.
- The DB migrations (D56) are still NOT applied; the grid should be applied when this build is released.

### D56 migrations applied by the owner (2026-12-13), verified read-only
- Live bodies of `apex_grid_point`, `apex_ring_point`, `apex_garage_insert_guard`, `apex_garage_reward_lock` match the
  committed files by md5; `apex_garage_location_guard` unchanged (`c6b05…`); publish cron active every minute.
- Grid: 12/12 stored public points and 12/12 shown cards at their cell centre (0 off grid), 6 distinct points,
  nothing shown for hidden or waiting spots.
- Guard: trigger `aa_apex_garage_insert_guard` enabled (BEFORE INSERT); `apex_garage_xp_compat` runs after it but only
  fills a null `xp_earned`. 7 cards in the last 2 h, all with receipts.
- Grants exactly as planned (4 signed-in only, 4 service role only, 4 with `search_path=""`; anon keeps
  get_app_config / get_public_profile / apex_blocked_with_me / apex_is_admin). Advisors: anon-callable definer
  functions 23 → 15, mutable search_path 11 → 7 (the 7 left are scan-path helpers, protected). Leaked-password
  protection still off (owner, Auth settings).

### Part 0 + CarNET-first, window 9 (2026-12-13/14; plan approved; nothing pushed, applied or deployed)
- **0c local-rarity privacy** `a6efbbe`: migration + rollback; `test-local-rarity-private-sql.mjs` 13/13; owner applies
  (`db/APPLY_local_rarity_private.md`).
- **CarNET server modules** `429f854` (`src/api/carnet/*`, not wired): config (off by default), client, budget RPCs,
  years-based mapping table (37 single / 30 multi-variant of the 140 cached answers; the rest fall back), decision and
  merge. Migration `2026-12-14_carnet_budget.sql` + weekly "Wrong car?" query (`db/APPLY_carnet_budget.md`).
  `test-carnet.ts` 63/63, `test-carnet-budget-sql.mjs` 27/27.
- **0b pieces + credit line** `d44349b`: `native/play-integrity` plugin package (not installed), `scanRequestHeaders.ts`,
  `playIntegrityMonitor.ts`, `integrity_events` migration (`db/APPLY_integrity_events.md`); `test-integrity-monitor.ts`
  32/32. DiscoveryReveal "Powered by CarNET" link; e2e "CarNET credit (D57)" 1/1, reveal e2e 3/3.
- **0a** test `test-admin-key.mjs`: 6/10 on today's route (fails as expected until the fix).
- **Waiting:** guard lift for the 5 protected files listed in `proposals/PROTECTED_WINDOW_9.md` (admin route, analyze
  source + bundle, aiVisionService, ScannerModal), and the owner's `--no-verify` answer for 0a/0b.
- Found: the card's `image_hash` equals the server's photo hash only for camera scans (sent unchanged); resized
  gallery photos don't join in the "Wrong car?" review. The app maps `identified_model` to `uncertain` (shows "Try
  Another Angle for Exact Trim"), as for today's pipeline.

### Window 9 landed (2026-12-13; owner: "guard lifted", --no-verify for window 9 with 0a + 0b)
- `d6a77f0` window commit (`--no-verify`): admin key (0a), analyze source + esbuild bundle (CarNET-first behind
  `CARNET_ENABLED=false`, Play Integrity monitor behind `INTEGRITY_MODE`, off unless "monitor"), aiVisionService
  (build + integrity headers, `recognition_source`), ScannerModal (passes the source to the reveal). Unprotected fix:
  `carnetClient.ts` enforces the timeout with a race. D57.
- `4409411` re-protect (`--no-verify`): guard restored for the 5 files, checksums, BASE_COMMIT `d6a77f0`.
- `826b4b8` GUARD_COMMIT `4409411` (normal commit). `check:protected` OK, 781/781 checksums.
- Tests: `test-analyze-carnet.ts` 29/29 (new handler test), `test-admin-key` 10/10, `test-carnet` 63/63,
  `test-carnet-budget-sql` 27/27, `test-integrity-monitor` 32/32, `test-local-rarity-private-sql` 13/13,
  `test-ai-guess` all passed, `test-scan-quota` 39/39, `test:scans` 42/42 + 20/20, `test:scanner` 12/15 (baseline,
  same 3), `tsc` 0, build + bundle audit passed (no CarNET key or SA JSON in the client). UI e2e part 2 47/47;
  part 1 44/47 with 3 profile tests losing their page to a dev-server reload while the guard files were rewritten
  mid-run; `UI_E2E_ONLY=profile` rerun 12/12.
- Still off in production: nothing is deployed. Owner to-dos: apply the 3 migrations (local_rarity_private,
  carnet_budget, integrity_events), service account in Cloud project `911926116096` (number built into the plugin, 2026-12-14), Vercel env
  (`CARNET_API_KEY`, `CARNET_ENABLED=false`, `ADMIN_API_KEY` 32+ chars, `INTEGRITY_MODE=monitor`,
  `PLAY_INTEGRITY_SA_JSON`), then the accuracy test before CarNET goes on.

### Production deploy of release/update1 (2026-12-14, owner: "Go: promote … to production")
- Promoted Vercel deployment `BpSYJEqFS…` (`release/update1` @ `5834bd0`) to production; the new build is
  `NgVTaDcc3UogENU545phEDQ2MVuH`, live on `apex-spotter.vercel.app` at 19:24 UTC (00:54 IST).
- Rollback target (previous production): `77Ke2p3tZcWcoSe7H487NdhDhe4s`
  (`apex-hp9us1mgi-pg8089981-6826s-projects.vercel.app`, `ui/replace-v1` @ `0f30ffe`).
- Production env names present: `CARNET_ENABLED`, `INTEGRITY_MODE`, `ADMIN_API_KEY`, `CARNET_API_KEY`,
  `PLAY_INTEGRITY_SA_JSON` (values not read; Vercel asks the owner's code to reveal them).
- Smoke, before → after: analyze CORS 200 (now allows `x-apex-app-build`, `x-apex-integrity`), empty request
  400 → 400, unsigned RevenueCat webhook 401 → 401, admin without key 401 → 401 (so `ADMIN_API_KEY` is 32+ chars).
- Function logs 19:24–19:34 UTC: no errors; no traffic besides the smoke checks. Owner's real scan with 1.0.24 next.

### 1.1.0 / 33 AAB with window 9 + Play Integrity (2026-12-14, owner's request)
- Local plugin package `native/play-integrity` added to package.json + lock. Web build of `update1/polish` (app
  code identical to `5834bd0`) with billing on and admin off; bundle audit passed. Owner ran the Android sync.
- `1d05016` sync and `c84ec1d` checksums + BASE_COMMIT (both `--no-verify`, owner's OK), `255352d` GUARD_COMMIT;
  `check:protected` OK 781/781. `release/update1` fast-forwarded locally to `255352d` (includes `4605561`).
- Shell `settings.gradle`: the plugin-folder rule now maps any `../<path>` in apex-new, not only `node_modules`, so
  `:apex-play-integrity` (`native/play-integrity/android`) resolves. Backup `settings.gradle.bak-2026-12-14`.
- Gradle (jbr-21.0.11) `bundleRelease` OK. AAB: `org.juliankaiser.apex` 33 / 1.1.0, target 36; signer SHA-256
  `acdb12c2…1c9d037a` (same as the live app); 13 plugins incl. filesystem, local-notifications, apex-play-integrity
  (classes in the dex, Cloud project 911926116096 compiled in, 487589193595 absent); POST_NOTIFICATIONS present, no
  SCHEDULE_EXACT_ALARM; 126/126 web files identical to the synced copy (124 = dist + 2 cordova files).
  Output: the shell's `app/build/outputs/bundle/release/app-release.aab`, SHA-256 `1ee341a1…f005bdce`. Nothing
  uploaded or pushed.

### 1.1.0 / 33 device test diagnosis, then release blockers (2026-12-14, D58)
Diagnosis (read-only):
- The phone was on **1.0.21 / 29** (Play install, `adb dumpsys`), not 33. That explains both the old navigation (no
  Profile tab before `4fb30b3`) and the purchase.
- The 33 AAB itself has the new UI forced on and the Profile tab. Play's 33 was uploaded 01:26 IST from the 01:16
  build.
- Billing:
  - key `goog_`;
  - real Play offering;
  - webhook OK;
  - `apex_pro` checked.
- All 19 events (purchases at 10:43 and 11:58 UTC, account `4d8ec738`) are `ignored_sandbox`, because
  `revenuecat_sandbox_grants_pro = false`.

A1, release flags from committed files:
- `src/ui/flags.ts`: new UI on by default.
- `config/release-android.json`, `scripts/build-release.mjs` (`npm run build:release`),
  `scripts/check-release-config.mjs` (`npm run check:release`).
- Shell `apex-release-guard.gradle` step 1c runs the check for release tasks. Backup
  `apex-release-guard.gradle.bak-2026-12-14`. A Gradle run of `:app:apexReleaseGuard` printed the check's OK line.
- `build:release` passed tsc, vite, the bundle audit and the release check. The web build is byte-identical to 33's
  (`index-C-1ZACEk.js`, 0 differences against the synced copy).
- `test-release-config.mjs` 4/4: release passes; these fail:
  - `VITE_NEW_UI=false`;
  - a `test_` key;
  - a plain build with `.env.local` only, which misses monetization.

A2, sandbox Pro for named testers:
- `2026-12-14_revenuecat_tester_sandbox.sql` + rollback + `APPLY_revenuecat_tester_sandbox.md`.
- The live body matches the saved copy (md5 `c3a4a2e9`); one line changes (→ `5ec04cf8`).
- `test-revenuecat-tester-sql.mjs` 21/21. Not applied (owner).

Checks:
- `check:protected` OK 781/781.
- lint OK.
- `test:scanner` 12/15 (baseline, the same 3).
- `test:onboarding` 89/89, `test:scans` 20/20, `test:rank` 47/47.
- `test:ui:e2e`: 93/94 with the new-UI default. The one failure, moderation (A2), was "Execution context was
  destroyed" (a reload mid-test); it passed 1/1 when rerun alone.

### 1.1.0 / 34 AAB (2026-12-14, owner: "Rebuild as 1.1.0 / 34 with both fixes")
- Commit `412ab2f` (D58). `release/update1` fast-forwarded locally to it; nothing pushed. `check:protected` OK 781/781.
- `npm run build:release` from the committed state: release check OK. The web build is byte-identical to 33's
  (`index-C-1ZACEk.js`, 0 differences against the synced copy), so no new Android sync was needed.
- Shell: `versionCode 34` (backup `app/build.gradle.bak-33`). `bundleRelease`: the guard's release check printed OK.
- AAB: `org.juliankaiser.apex` 34 / 1.1.0, target 36. Signer SHA-256 `AC:DB:12:C2…1C:9D:03:7A` (same as the live app).
  13 plugins incl. RevenueCat and apex-play-integrity. 126/126 web files identical to the synced copy; release check
  on the extracted AAB OK.
- Output: the shell's `app/build/outputs/bundle/release/app-release.aab`, SHA-256 `1c88eb61…e70624d3e`. Nothing
  uploaded.
- The billing fix is server-side: the owner applies `2026-12-14_revenuecat_tester_sandbox.sql` before the purchase
  test.

### 1.1.0 / 34 device test: Pro and sign-in diagnosis, D60 fixes (2026-12-15)
- Pro didn't activate: the purchase was made on a new account (`d168e77d`, 19:33 IST) that isn't on the sandbox
  tester list.
  - The tester migration is applied (function md5 `5ec04cf8…`); the list holds only `4d8ec738`.
  - The webhook stored all three events as `ignored_sandbox`.
  - RevenueCat used the real account ID, not an anonymous one.
  - Owner: add `d168e77d` to `revenuecat_sandbox_tester_ids`, or test on `4d8ec738`.
- Slow sign-in, and Home before onboarding: see D60.
  - Landed in a protected-change window (owner: "Guard lifted, go"; both guard entries lifted, then restored):
    - `38a462b` (`--no-verify`): the 7-line store edit (`proposals/PROTECTED_D60_session.md`),
      `src/features/auth/sessionRules.ts`, `loadSessionOnce` in `OnboardingModal.tsx`, the `registerOrUpdateUser`
      phone-only option, and `test-session-rules.ts` (now in `test:onboarding`);
    - `c865311` (`--no-verify`): re-protect, with checksums and BASE_COMMIT moved to `38a462b`;
    - `7457d51`: GUARD_COMMIT moved to `c865311`.
  - Checks:
    - type check and lint pass;
    - session rules 31/31, onboarding 89/89, scans 20/20, rank 47/47, other suite 42/42;
    - scanner 12/15 (the baseline 3);
    - e2e 94/94;
    - `check:protected` OK, 781/781.
  - Not in a build yet. The next AAB (35) carries it. Device test: sign up with a brand-new Google account, check that
    onboarding comes straight after sign-in, and time it.
- Also seen: every feed request (`posts` with `profiles(…)` and `garage(*)`) returns HTTP 300, PostgREST's
  ambiguous-join answer. The feed probably never loads. Not looked into yet.

### 1.1.0 / 35 AAB with D60 + feed fix (2026-12-15, owner: "push the update so that i can upload it to google play")
- Feed fix `7436f75`: production answered every Home feed query with HTTP 300 (PGRST201: posts reach profiles directly
  and through `post_likes` / `post_comments`), so no posts showed. The author join now names `posts_user_id_fkey`.
  Checked read-only against production: the old query 300, the fixed one 200 with authors. `test:feed` OK, feed e2e 6/6.
  The old UI's `fetchFeedPosts` in the protected store still uses the unnamed join; the new UI doesn't call it.
- Owner's Capacitor Android sync: identical to `dist/` (plus Capacitor's `cordova*.js`).
  - `50d9093` sync and `0ef7e2a` re-protect (BASE_COMMIT -> `50d9093`), both `--no-verify` on the owner's OK.
  - `8fc9435` GUARD_COMMIT, normal commit. `check:protected` OK, 781/781.
- `release/update1` fast-forwarded to `8fc9435` locally. Nothing pushed.
- Shell: `versionCode 35` (backup `app/build.gradle.bak-34`). `bundleRelease`: the guard's release check OK.
- AAB: `org.juliankaiser.apex` 35 / 1.1.0, target 36, signer `AC:DB:12:C2…1C:9D:03:7A`.
  - 13 plugins; 126 web files identical to `dist/`; the release check on the extracted AAB OK.
  - Both fixes present in the bundle.
  - SHA-256 `9b5324bf…0459f6a2`, built 23:44 IST.
  - Output: the shell's `app/build/outputs/bundle/release/app-release.aab`. Not uploaded.

### 1.1.0 / 36 AAB with D61 Pro confirmation (2026-12-16, owner: "Fix and build 36")
- Diagnosis (read-only): tonight's test purchases (00:02 `174710a8` annual, 00:06 `d168e77d` monthly) and the 00:07
  Restore TRANSFER were stored as `ignored_sandbox`. At 00:06 the tester list was set to `4d8ec738` only. The chain
  works: while `d168e77d` was listed, renewals applied within seconds. Owner: put all three test accounts on the list.
- Fix D61 `eabc4e4`: a shared ~2-minute background check after a purchase or restore (`src/features/pro/proConfirm.ts`).
  - The paywall shows "Confirming your plan…" for the whole check; Restore screens answer after 15 s.
  - Pro and the scan count update on their own when the server confirms.
  - Tests: `test-pro-confirm.ts` 20/20 (fake clock), onboarding 89 + 31, scans 42 + 20, e2e 94/94. The monetisation
    test failed once (Windows refused to write `paywall-free.png`) and passed alone.
- Owner's Capacitor Android sync: identical to `dist/`.
  - `7cc5c5e` sync and `ce8f5be` re-protect (BASE_COMMIT -> `7cc5c5e`), both `--no-verify` on the owner's OK.
  - `d8787ec` GUARD_COMMIT, normal commit. `check:protected` OK, 781/781.
  - `release/update1` at `d8787ec` locally. Nothing pushed.
- Shell: `versionCode 36` (backup `app/build.gradle.bak-35`). `bundleRelease`: the guard's release check OK.
- AAB: `org.juliankaiser.apex` 36 / 1.1.0, target 36, signer `AC:DB:12:C2…1C:9D:03:7A`.
  - 13 plugins; 126 web files identical to `dist/`; the release check on the extracted AAB OK.
  - D60, the feed fix and D61 all present in the bundle.
  - SHA-256 `2e245921…18b9f26a`, built 00:40 IST.
  - Output: the shell's `app/build/outputs/bundle/release/app-release.aab`. Not uploaded.

### Update 1.1.1: state for the owner (2026-12-17, evening)
Branch `update/1.1.1` from `e37fdc4`. Plan: `C:\Users\DELL\.claude\plans\fuzzy-crafting-axolotl-of-d6aa1b2e-b974-4358-bff7-3f9b234de428.md`.
Owner's order: 3 → 2 → 1 → 4 (4 may slip to 1.1.2). Nothing pushed, applied or deployed.

**Release candidate 1.1.1 / 37 (owner, 2026-12-17):**
- Contents: items 3, 2 (the timeline) and 4 (app side).
- **Window 10 (D59) moves to 1.1.2 / 38.** `CARNET_OUTSIDE_MIN_APP_BUILD` defaults to 38 and `CARNET_OUTSIDE_ENABLED`
  to false (`carnetConfig.ts`, `aa9f3b8`).
- `sharp` is now a production dependency (`cab66f9`).
- The Google photo call stays silent while the endpoint isn't deployed (`8475425`).
- Checks on `8475425`:
  - test:onboarding, scans, rank, feed and avatar all pass;
  - type check, lint and `check:protected` OK;
  - scanner 12/15 (the same 3 baseline failures);
  - e2e 93/94, with the map sheet passing alone.
- `npm run build:release` OK: the bundle check and the release config check pass; 71 JS files; every 1.1.1 string is
  present.
- Done the same day:
  - the owner's Capacitor Android sync, committed `1d73e4c` with `--no-verify`;
  - re-protect `cc9f7cd` (`--no-verify`, owner OK; BASE_COMMIT → `1d73e4c`);
  - GUARD_COMMIT `47226ae` (normal commit);
  - the shell's `app/build.gradle` set to `versionCode 37` / `versionName "1.1.1"` (backup `.bak-36`).
- **AAB 1.1.1 / 37**, built 2026-12-17 17:05 IST:
  `C:\Users\DELL\Downloads\Apex-main\Apex-main\android\app\build\outputs\bundle\release\app-release.aab`,
  SHA-256 `e4d7608ac465844f5bfb86f0581183fc8a493da974edfca2da43276cf6731115`.
  - Package and version: `org.juliankaiser.apex` 37 / 1.1.1, target 36.
  - Signer: the Play upload key `AC:DB:12:C2…1C:9D:03:7A`.
  - 13 plugins.
  - Web files: 126 in the AAB = `dist` + `cordova*.js`, all identical.
  - The release config check passes on the extracted copy.
  - 1.1.1 strings present: the billing guard, import-avatar with its timeout, the timeline, and the feed join.
- Owner next:
  - upload to **Internal testing** first and do the sign-in timing run (`proposals/SIGNIN_TIMING_RUN.md`);
  - then production;
  - item 4 goes live only after its migration and an endpoint deploy, and the app call is harmless until then.

Guard files: the graphify plugin added 3 hooks to `.claude/settings.json` at 15:32. On the owner's choice they were
moved to `.claude/settings.local.json` (git-ignored, this PC only) and `.claude/settings.json` was restored to the
committed version. `check:protected` OK.

- **Item 3, purchase safety: DONE**, commit `248deb1`. `billingUser.ts` + `billing.ts`; `test-billing-user.ts` 11/11.
- **Item 4, Google photo: code DONE, not deployed.**
  - Committed: `d7e4e0f` (endpoint `api/account/import-avatar.js`, migration `2026-12-17_avatar_imports.sql` +
    rollback, NOT applied).
  - Committed `27b6488`:
    - app side `src/features/profile/importGoogleAvatar.ts` + `.rules.ts`, started in `App.tsx`; Google accounts
      without a photo only, after onboarding, once per account per phone;
    - `scripts/ui-migration/test-import-avatar.ts` (`npm run test:avatar`) 42/42;
    - one privacy sentence in `public/privacy.html` and `docs/store/PRIVACY_POLICY_DRAFT.md`.
  - The PostgREST "photo still empty" filter was checked read-only on production: 200 (broken control 400).
    174 of 178 profiles have no photo.
  - Owner, in order:
    1. apply the migration;
    2. a preview deploy;
    3. check that `sharp` loads there (it is a devDependency; move it to dependencies if the function can't find it).
    The endpoint fails (retry_later) until the table exists, so deploy only after the migration.
- **Item 2, faster sign-in: READY FOR THE PHONE RUN**, commit `91cf3e5`. Checked in the dev preview: hidden until 5 taps; a request logged as
  path only; a 1 s busy loop logged as "frozen 947 ms". Full e2e 91/94; the 3 failures pass alone.
  - Finding: release builds never wrote `[AuthDiag]` to logcat (Capacitor `loggingBehavior` default "debug"), so the
    old plan (adb logcat on 36) could not work.
  - New `src/features/auth/authTimeline.ts` (+ `authTimelineLabel.ts`):
    - steps, every request to our servers (paths only) and main-thread freezes, for 3 min after the Google tap;
    - stored on the phone only;
    - shown by tapping "Apex · Beta" 5× at the bottom of Settings.
  - Marks in `googleAuthService.ts`, `App.tsx` (auth listener), `OnboardingModal.tsx`.
  - Test `test-auth-timeline.ts` 14/14, in `test:onboarding`.
  - Owner steps: `docs/ui-migration/proposals/SIGNIN_TIMING_RUN.md`.
- **Item 1, window 10: STOPPED FOR REVIEW.** `docs/ui-migration/proposals/PROTECTED_WINDOW_10.md`:
  - the make table (113 makes);
  - the worked examples from the cached 140-photo CarNET answers: 20 would become outside cards, 2 were caught by the
    make check;
  - questions R1–R6 and the exact protected edits.
  - No guard lifted. D59 is still to be written into DECISIONS after review.
- **RevenueCat check:** `docs/ui-migration/queries/revenuecat_vs_entitlements.sql` (read-only; both parts run).
  - As of 15:50 IST every stored webhook event is SANDBOX and nobody has Pro, so no production purchase has reached
    the server.
  - If RevenueCat lists a real active subscriber, part 2 shows where it broke.

## Looks: animated banners and avatar decorations (branch `looks/cosmetics` from `e78bf44`, 2026-12-18/19; DECISIONS D62)
**State: built and tested offline; switched off (`isLooksEnabled()`); migration NOT applied; nothing pushed.**
- Commits: `fd9dbc7` art (phase 1), `9e5bbe4` server migration (phase 2), and the client + tests commit (phase 3/4).
- **Owner steps to turn it on:**
  1. apply `docs/ui-migration/db/migrations/2026-12-18_looks.sql` as `db/APPLY_looks.md` says (after cost_guards,
     moderation, ranks, profile_settings; with or after 4c `rank_points_sync`, or the rank goals never unlock);
  2. run the verify SQL there;
  3. build with `VITE_LOOKS=true` (a dev build can use localStorage `apex.looks=1`).
- **What the user gets:** a "Profile looks" layer (sparkle icon on the Profile cover, and Edit profile → Profile looks)
  with Cover / Banner / Avatar tabs and a live preview; the chosen cover car; a banner that flips with the photo
  when the cover is tapped; decorations on the Profile, public profiles, feed post headers, rank and friends rows
  (still outside profiles).
- **Files:**
  - `src/features/looks/`: `catalog.ts`, `LookArt.tsx`, `art/` (generated + `backdrop.ts`), `looks.css`,
    `looksClient.ts`, `LookAvatar.tsx`, `LooksScreen.tsx`, `looks-screen.css`;
  - `src/features/profile/profileLooks.ts`, `RareTiles.tsx` (cover flip), `ProfileScreen.tsx`,
    `PublicProfileScreen.tsx`, `EditProfileScreen.tsx`, `publicProfileData.ts`, `profile.css`;
  - `src/features/social/socialLayers.ts`, `SocialLayerHost.tsx` (the `looks` layer);
  - `FeedScrollList.tsx`, `RankBoard.tsx`, `FriendsBoard.tsx` (still decorations);
  - `src/ui/flags.ts` (`isLooksEnabled`), `proPerks.ts` + `ProScreens.tsx` + `ProWelcome.tsx` (the Pro perk shows
    only with the switch on);
  - generator `scripts/looks/` (`node scripts/looks/build-looks.mjs`).
- **Not touched:** `App.tsx`, every protected file.
- **Tests (all offline):**
  - `npm run test:looks`: `test-looks.ts` 28/28 (catalogue = server seed, goal maths, art ids/keyframes, banner
    backdrop, rebuild identical) + `test-looks-sql.mjs` 55/55 (PGlite);
  - 5 e2e tests `looks (D62)` in `test-ui-e2e.mjs` (RPCs stubbed on the page): flag off makes no Looks call; own
    profile banner + decoration, cover flip, picker (goal line, Pro button, take off, put on, choose cover);
    monetisation OFF hides Pro looks but keeps the one worn; public profile animates, feed row still (dark theme);
    reduced motion 0 running animations, banner fits the width. 5/5 three runs in a row.
    Two earlier runs failed on a full page reload while `npm run build` ran at the same time (the dev server
    reloaded); not a Looks fault, gone when run alone.
  - `test:onboarding` 89/31/20/11/14 all pass (perk hidden by default).
- **Screens:** `docs/ui-migration/visual-diff/looks/` (light and dark, 390 px): own profile banner / photo side / Pro
  banner / reduced motion, picker banner / avatar / cover, public profile dark, feed still dark
  (`LOOKS_SHOTS=1 UI_E2E_ONLY="looks (D62)" npm run test:ui:e2e`).
- **Banner fit:** at 390 px the 390×265 cover used to cut Digital Dash (TURBO, gear) and Night Drive (deck); the art
  now fits the width at the bottom with its top colour above (`data-fit="width"`).
- **Bundle:** art is lazy (`art-*.js` 226 kB / 27 kB gzip, `art-*.css` 15 kB); the picker is its own chunk (9 kB).
- **Gate (2026-12-19):**
  - `npm run build` OK (bundle audit passed); `npm run lint`: no warnings in the changed files, boundaries passed;
  - `check:protected` OK, 781/781; `test:scanner` 12/15 = baseline;
  - full e2e: part 2 49/49; part 1 45/50 on the first run, where 5 profile/friends tests lost the page to a dev-server
    reload during start-up (blank page, "Execution context was destroyed"). All 5 passed alone, then part 1 passed
    50/50 on a full rerun.
- **Open before release:** OQ-31 car shapes. `graphify update` could not run (binary: permission denied).

## Empty feed fix (D63, 2026-12-20, branch looks/cosmetics)
- **Cause:** since post_likes (2026-11-26) the server API sees two links from posts to profiles; the protected
  store's feed query reads `profiles ( … )` without naming one and is refused (PGRST201), so the feed stayed empty
  in every app version. The paging already named its link but only ran at the end of a non-empty list.
- **Server:** `db/migrations/2026-12-20_post_likes_author_link.sql` (+ rollback): `post_likes.user_id` points at
  `auth.users` instead of `profiles`. Not applied (owner). Offline test
  `node scripts/ui-migration/test-post-likes-link-sql.mjs`: 19/19 (the second link is gone, likes, rules, count
  trigger, cascade, rerun, rollback).
- **App:** `src/features/feed/feedSync.ts` reads the first page through the paging query when the list is still
  empty after the store load. New e2e `feed (D63)` (server answers 300 PGRST201 to the unnamed query): passes with
  the fix, fails on the old code ("no post"); feed tests 4/4 (D43, D54 x2, D63).
- **Gate:** `npm run build` OK (bundle audit passed); tsc clean; lint: no new warnings; `check:protected` OK,
  781/781; `test:scanner` 12/15 = baseline. Full e2e not rerun for this change (feed tests only).
- **After applying:** the console line "Error fetching feed posts: Could not embed…" must be gone and the feed shows
  posts on the 1.1.1 app without an update.

## Looks on for release (D62, 2026-12-20, owner: "generate the aab")
- `config/release-android.json`: `VITE_LOOKS: "true"`. `check-release-config.mjs` now refuses a release bundle
  without it; `test-release-config.mjs` has a case for that: 5/5.
- `npm run build:release` on this commit: tsc, vite, bundle audit and release check OK (78 JS files, looks on).
- Full e2e on the merged state (`update/1.1.1` = `looks/cosmetics` at `d1932d7` + this change): part 2 50/50;
  part 1 48/50, the 2 failures (gallery page.goto timeout as the first test of the run; button error shake) both
  passed alone. Screenshots the run rewrote were restored.
- Not done by Claude (auto-mode rule and the shell is outside this session): `npx cap sync android`, the shell's
  versionCode, the signed `bundleRelease`. Steps handed to the owner: 1.1.2 / 38.

## Window 10 + funnel logging for 1.1.3 / 39 (2026-12-21, branch `claude/window10-funnel-6adfd3` from `fad7af5`; D64, D65)
Started by the release session for the owner. Nothing pushed, merged, applied or deployed; no Android sync, no AAB.
- **Window 10, unprotected part (D64):** `0bceb49` migration `2026-12-21_carnet_outside.sql` + rollback + APPLY notes
  (PGlite test 88/88); `94fa092` server code in `src/api/carnet/*` (`outside` candidate in `tryCarnet`, min
  probability 0.85, make must match; `mergeOutside`; `CARNET_OUTSIDE_MIN_APP_BUILD` default 39; switch still off),
  `test-carnet` 101/101, `test-analyze-carnet` 29/29; `7debd6c` card back "CarNET · Not a catalogue card" and the
  reveal's "generation · years" / "<Make> · model not in Apex yet" lines, e2e test PASS; `2011785` lint fix.
- **Funnel (D65):** `fd16556` migration `2026-12-21_funnel_events.sql` (funnel_events, app_versions, views, purge) +
  rollback + APPLY notes, PGlite test 74/74. Then the app hooks: `src/features/funnel/funnelLog.ts` (fire-and-forget,
  once an hour per event, never throws), `loadOffering(source)` / `purchase(pkg, source)` in billing.ts, trial and
  plans screens, paywall sheet, out-of-scans screens, onboarding's skip on a failed offering, app version after
  sign-in (`proStatus.ts`). `test-funnel.ts` 41/41; e2e "funnel log (D65)" PASS with stubbed RPCs.
- **Gate:** Build, tsc, lint (no new warnings on the changed files) and the client-bundle audit OK; `check:protected` OK 781/781; `test:scanner` 12/15 = baseline; `test:carnet` 101 + 29 + 88, `test:funnel` 41 + 74, `test:onboarding` all pass; full e2e 99/102, the 3 failures (two Profile 4b tests and the new-user rank test, "execution context destroyed") passed 1/1 each when run alone. Screenshots the run rewrote were restored. The worktree has no node_modules: the scanner runner was run with a temporary tsx junction to the parent checkout, removed afterwards.
- **Waiting on the owner:** the guard lift for the 3 protected code edits (analyze.ts, aiVisionService.ts,
  ScannerModal.tsx), then `npm run build:api`; applying both migrations; OQ-32 (the "GT-R" spelling row).
  Hand-over note for the release session: side-session notes `WINDOW10_FUNNEL_HANDOVER.md`.

### Window 10 protected part + saved recognition source (2026-12-22; owner lifted the guard for the 3 files)
- **Protected edits (3-commit pattern, `--no-verify` on the owner's OK):** `src/api/analyze.ts` calls `mergeOutside`
  after the multi-variant merge; `src/services/aiVisionService.ts` keeps recognition_source, generation,
  year_estimate, colour and rarity for a not_in_catalogue answer; `ScannerModal.tsx` stage label "CarNET" vs
  "AI guess", and a CarNET outside card uses the server's rarity (the phone's spec lookup would fall back to rare).
- **Recognition source saved with the card (owner, before release):** added to the window 10 migration (not yet
  applied): `garage.recognition_source` (carnet / pipeline / ai_guess) + `garage.in_catalogue`, written only by
  `record_car_scan` (new 4c, from the server's own `carnet_answers` row); trigger `ab_apex_garage_source_lock` stops
  the app's own inserts / updates from setting or changing them. Step 7 accepts the first draft's md5 too, so the new
  file is safe over it. Rollback drops both columns and the lock. App: `src/features/cards/cardSource.ts` (started in
  App.tsx) reads the outside cards once per load and puts the card-back fields back (the protected store drops them).
- **OQ-32:** keep the GT-R row (owner).
- **Tests:** test-carnet-outside-sql 101/101 (was 88: source per kind of card, app cannot set or change it, rollback);
  test-analyze-carnet 36/36 (was 29: the outside branch through the real handler, make mismatch, build 38, switch off,
  no rarity); new test-card-source 12/12; e2e "card source after a restart (D64)" PASS (CarNET / AI guess / Certain
  card backs after a reload, read only, no writes of the columns); test-carnet 101/101, test-ai-guess pass,
  test-funnel 41/41, test-funnel-sql 74/74; tsc, lint, boundary lint, build + bundle audit OK; test:scanner 12/15 =
  baseline (same 3); full e2e 103/103 (screenshots it rewrote restored).
- **Not done by Claude:** `npm run build:api` (blocked for Claude by the auto-mode rule): `api/analyze.js` is still
  the window 9 bundle, without the outside merge. The owner runs it; then `api/analyze.js` gets its own guarded
  commit before the merge into `update/1.1.1`.
- **Done (2026-12-22):** the owner rebuilt the bundle; `94bc971` keeps only `api/analyze.js` (the same build rewrote
  the hand-kept `api/account/delete.js`, `api/missions/claim.js` and the line endings of `api/verifyIntegrity.js`;
  put back, not committed), re-protect `8ce88ca`, GUARD_COMMIT `f3fec9f`; check:protected 781/781.
- **Window 10 migration applied by the owner (2026-12-22).** Check output: 113 makes, 14 overrides, f308 epic,
  countach legendary, nsx_2016 **epic**, rpc_branch and rpc_source true, 2 garage columns, 1 lock. The guide expected
  common for the 2016 NSX: that came from the offline stand-in; the live server rule rates the NSX epic, and the
  approved rule sends a car outside its override window through that rule. APPLY guide corrected. Still off for
  players until `CARNET_OUTSIDE_ENABLED=true` and app 1.1.3 / 39. The funnel migration is not reported applied.
- **NSX → common (owner, 2026-12-22):** follow-up migration `2026-12-22_carnet_nsx_common.sql` (+ rollback), not
  applied: override Honda NSX 2006 onwards → common; self-check before commit. test-carnet-outside-sql 108/108 (7 new,
  with a stand-in server rule that rates the NSX epic as the live one does).

## Haiku scanner with estimated specs (2026-12-22, branch `scan/haiku-specs` from `6c47efe`; D66)
- **Built, switched off, nothing spent.** Haiku 5.5 names the car; a catalogue car keeps its catalogue specs; for any
  other car Haiku writes the specs too, once, saved for everyone and labelled as estimates.
- **New:** `src/api/claude/` (settings, spending limit, client, identify, specs, catalogue match, path),
  `src/features/cards/cardSpecs.ts`, migration `2026-12-22_claude_scan.sql` + rollback + `db/APPLY_claude_scan.md`,
  `@anthropic-ai/sdk` 1.24.0. "Est." on the card front and the engine version on its back (RelicCard, useDisplayCard).
- **Tests (`npm run test:claude`):** handler 44/44 with the proposed protected edits in memory, SQL 32/32;
  `test:carnet` 101 + 37 + 12 + 108; tsc clean; check:protected 791/791; `test:scanner` 12/15, the same 3 as the baseline.
- **Protected edits made (2026-12-22, owner: "guard lifted" for the 3 files):** `analyze.ts`,
  `aiVisionService.ts`, `ScannerModal.tsx`, exactly as in `haiku-protected-edits.mjs`. check:protected lists only these
  3 and the 2 guard files the owner changed.
- **Scanner screen test (`test-claude-screen.mjs`, 6/6):** pretend camera, shutter, reveal, garage. It found that the
  app shows the raw text "couldnt_tell" for the code PHOTO_UNCLEAR; the server now sends an 'uncertain' answer instead.
- **Waiting on the owner:** the migration (`db/APPLY_claude_scan.md`, includes
  `record_car_scan`); the API bundle rebuild; then the paid steps in `proposals/PROTECTED_WINDOW_11.md`.
- **Real-car question (2026-12-23):** Haiku also answers real, screen, toy, poster or unsure; screens, toys and posters get
  no card. Offline tests only: how well Haiku tells them apart is unknown until the paid photo test, which now also counts
  real cars wrongly refused. Gemini comparison dropped (owner).
- **Found:** 67 registry records carry filler specs (OQ-33).
- **Free model test set up (2026-12-23, not run):** `scan-model-test/test-gemma.mjs` + `common.mjs`: Gemma 4 (open model,
  run by Cloudflare) on the same 156 photos, question and scoring as the Haiku test. Dry run by default; `--live` needs the
  owner's Cloudflare keys, stops at 6,000 of the 10,000 free daily neurons. Tried offline only, with fake answers (wrong key,
  unusable answer, allowance used up, busy server, daily limit, second run). To beat: Haiku's 121/140. The app is unchanged.
- **Gemma 4 test run by the owner (2026-12-23):** thinking off; make 124/140, model 108/140 (Haiku's earlier blind test: 121/140);
  26 of 133 "high" answers had the wrong model; no real car refused; all 12 answered toys, screens and posters caught (1 of 13
  unanswered). Czinger 21C -> SSC Tuatara, LaFerrari -> Enzo, Countach -> Aventador. About 1,335 free neurons for 155 answers, median 4.2 s.
- **Thinking option added (2026-12-23, not run):** `test-gemma.mjs --live --think`; answers in `results/gemma-think`, one daily
  counter with the first test (6,000 together), so it may need two days. Tried offline only.
- **Gemma 4 with thinking, run by the owner (2026-12-23):** 97 of the 140 labelled photos before the daily stop; model 78/97 against
  74/97 without thinking on the same photos (11 fixed, 7 newly wrong). Best possible total is 121/140, a tie with Haiku. 18 of 95 "high"
  answers wrong; median 22.6 s against 4.2 s. LaFerrari right; Czinger 21C -> Agera, Countach -> Aventador. Haiku stays the pick.
- **Paid Haiku photo test run (2026-12-25, owner: "key is in"):** 156 photos, about $0.039 by the script. Make 133/140, model 121/140;
  1 of 54 "high" answers wrong; no real car refused; all 13 toys, screens and posters caught. Median 3.2 s, 90% within 5.9 s; 2 of 140 took
  longer than the 10 s scan limit (10.5 s and 22.7 s). With the app rules: 119 right cards (2 of them over the time limit), 16 wrong, 5 asked to retake (low confidence).
  LaFerrari right; Czinger 21C -> Devel Sixteen (medium). One make came back as "Nipponese" for a GT-R. The app is unchanged, still off.
- **Migration confirmed live (2026-12-25, read-only query on the Apex project):** `2026-12-22_claude_scan.sql` is applied: 3 tables, 7 functions, the
  rarity branch, and anon cannot read `claude_usage`.
- **Privacy text drafted (2026-12-25), not published:** `docs/legal/drafts/TERMS_PRIVACY_v2.1.md` P8-P10. **Blocker:** Hong Kong is not on Anthropic's
  supported list (users there, or a company based there); needs an owner decision before `CLAUDE_SCAN_ENABLED=true`.
- **Country check dropped (owner, 2026-12-25):** tried, tested, and the line taken out of `analyze.ts` (`proposals/PROTECTED_WINDOW_12.md`).
  `regions.ts` and the check in `tryClaude()` stay: after a rebuild Haiku answers nobody. **The committed `api/analyze.js` is older and has
  no country check:** with it, `CLAUDE_SCAN_ENABLED=true` would send photos from Hong Kong too. Keep it off until that is settled.
- **Catalogue from scans (owner's idea):** plan in `proposals/CATALOGUE_FROM_SCANS.md`: scans suggest, the owner approves. Nothing built.
- **Email confirmation link froze the website (2026-12-27, owner: "Fix it"), not deployed:** an account made in the app has its
  sign-in code in the app, so the link in a browser waited for good on the loading screen. `App.tsx` now shows `EmailLinkNotice.tsx` ("Now
  sign in", or "This link didn't work"). `test-email-link.mjs` 7/7 (5 of 7 failed before), tsc 0, `test:onboarding` OK, `check:protected` OK.
  Scanner regression, lint and a production build not run for this change.
- **Country check back in (2026-12-27, owner lifted the guard and ran `build:api`; replaces the 2026-12-25 note above):** `78b56a1` (`analyze.ts`,
  `api/analyze.js`) and re-protect `b4d4f5d`, both `--no-verify` on the owner's OK; `c9a2f2f` normal. check:protected 791/791 OK. Haiku 61/61, SQL
  32/32, screen 7/7, CarNET all passed, scanner 12/15 (known baseline). The Haiku handler tests run on the source, not the built file.
- **Left before Haiku is live (owner):** privacy text published, branch pushed and deployed, then `CLAUDE_SCAN_ENABLED=true` and one real scan.
- **Play Integrity records outlive a deleted account (2026-12-27, owner: "Write the change"), written, NOT applied:**
  `db/migrations/2026-12-27_integrity_delete_with_account.sql` (+ rollback, `db/APPLY_integrity_delete.md`): a delete trigger on `profiles`.
  `test-integrity-delete-sql.mjs` 13/13, `check:protected` OK. Once applied, change draft C in the lawyer brief ("App and device checks").
- **Haiku is live (2026-12-28, owner). Make-only "Audi" cards and a Lexus saved as "GR Supra":** the bare Audi cards cannot come from Haiku (offline
  replay), so today's scanner answered, most likely after a Haiku timeout. GR Supra cards came from that route before Haiku was live too. Not proven: needs
  the `[api/analyze] haiku` lines in Vercel. Change, not built or deployed: effort low -> medium, max tokens 3000 -> 6000, time limit 10 -> 15 s.
  `test-haiku.mjs --medium` compares medium with low (paid, owner runs it).
- **Cause found (2026-12-28):** the friend was in Macao, where Haiku is blocked (`claude/regions.ts`), so the old scanner answered; not a timeout.
  **Gemma 4 for blocked places (owner: "Guard lifted"), written and tested offline, not built, committed or deployed:** `src/api/gemma/gemmaPath.ts`,
  one block in protected `src/api/analyze.ts`, shared card rules split out in `claudePath.ts` / `identify.ts`. Off unless `GEMMA_SCAN_ENABLED=true`
  (needs `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AUTH_TOKEN`; optional `GEMMA_DAILY_LIMIT` 500, `GEMMA_TIMEOUT_MS` 15000). On: the old scanner no
  longer runs there; make only or unsure asks for another photo, a failure is 503 "try again later". Counted in `carnet_usage`; its
  outside answers are saved in `claude_answers` with confidence `medium`. Before switching on: Cloudflare in the privacy policy.
- **Haiku put back to low effort, 3000 tokens, 10 s (2026-12-28, owner: "Put it back to low"):** medium stays only as the `--medium` option of `test-haiku.mjs`.
- **Privacy policy 2.1 (2026-12-28, owner: "Add it to the page"):** `public/privacy.html` names Anthropic, Cloudflare and Gemini separately, and the 180-day saved answers (draft P11, replaces P8). Not reviewed by a lawyer. Not live until the owner pushes and promotes. Players still need the in-app notice that §9 promises.
- **Claude every time (2026-12-29, owner: "use Claude every time rather than shifting to other"), branch `scan/claude-always`, not built or deployed:**
  `src/api/claude/claudePath.ts` only (not protected). Where Haiku is on and offered, a failure no longer goes to the old scanner: a passing
  failure (timeout, network, 429/5xx/529, bad JSON, cut-off answer) gets one more try if there is time, then every failure (also the daily or total
  limit, no key, a photo type Claude can't read) is a 503 SCANNER_BUSY "try again". Off, or a country Anthropic does not serve: unchanged (old
  scanner, or Gemma when `GEMMA_SCAN_ENABLED=true`). `test-claude.ts` 85/85, `test:carnet` all passed, tsc 0, check:protected 791/791.
  Needs `npm run build:api` (protected `api/analyze.js`) by the owner, then deploy.

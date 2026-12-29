# Decisions log: UI migration

Each entry records what was decided, why, and whether the owner needs to confirm it.

## Phase 0 (2026-11-11)

### D0-1 Repository and base
The owner's working folder was a GitHub ZIP with no `.git`. At the owner's choice, the real repo was cloned to `C:\Dev\apex-new`. The base is `91ba2d0` on `main` and the work branch is `ui/replace-v1`. The ZIP folder is a read-only reference only.

### D0-2 Design pack location
The brief and `CLAUDE.md` expect `docs/ui-migration/design-source/`. The pack arrived as `apex_design_source/apex_design_source/`, so it was copied byte-identically to `design-source/` and the original was left in place.
The logo set in `apex_logo/` has the same vector paths as `design-source/logo/`, but the design-source SVGs and PNGs carry an embedded C2PA provenance block. **Owner to confirm in P11** which set ships. Proposed: the metadata-free `apex_logo/` files, because the artwork is identical.

### D0-3 Protected set is wider than the brief's minimum
`PROTECTED_FILES.md` also protects these files (rule: if unsure, protect):
- `src/store/useApexStore.ts`: the only caller of `record_car_scan`, plus dedupe and the scan cap. It was already frozen in `scripts/frozen-paths.U.txt`.
- `src/components/scanner/ScannerModal.tsx`: capture, preprocessing, inference and minting logic live in this component.
- `src/types/apex.ts`: `CarCard` is the resolved scan result.
- `vite.config.ts`: it contains the `/api/analyze` Gemini dev proxy.
- `src/lib/supabase.ts` and `cardImageStorage.ts`.
- `src/utils/{vehicleSpecs,marketValuation,scanLimit,privacyPipeline,localRarityEngine,localRarityCache,mastery}.ts`.
- `src/hooks/useLocalRarity.ts`.
- The native camera plugins and generated Android assets.
- `docs/ai/**`, `OWNER_DECISIONS.md`, `POSTPONED_ISSUES.md`.
- 77 scanner scripts.

Consequence: the new UI reads the store through selectors and changes state only through **existing store actions**. New UI state lives in new stores (see OQ-1).

### D0-4 Brief vs. repo conflicts (not resolved silently)
| Brief says | Repo actually has | Handling |
|---|---|---|
| State machine `SEARCHING → TARGET_LOCKED → CAPTURING → ANALYZING → RESOLVED / FAILED` | `ScannerPhase` in `src/hooks/useScannerStateMachine.ts` has 17 states: `IDLE, SEARCHING, CAR_DETECTED, POTENTIAL_DISCOVERY, TRACKING, TARGET_LOST, LOCKING, LOCKED, CAPTURING, CAPTURED, ANALYZING, IDENTIFYING, VERIFYING, REVEALING, DISCOVERED, ALREADY_COLLECTED, ERROR` | P6 maps every real state to the chip/panel. The mapping table is written in P6 and approved by the owner. |
| Preprocessing "up to 1600 px, JPEG 0.90" or "768 px / 82%" | Client and native: 1280 px / JPEG 0.85. Server downscale: 1280 px / 600 KB. 1600/0.90 and 768/82 appear only in scripts. | Documentation only; nothing changes. |
| Paper-throw 120 fps feed physics, LRU preload | The feed is a plain scroll list (`FeedScrollList.tsx`) | P7 restyles what exists. Building physics is new scope; raised as OQ-6. |
| Synthesised soundboard | `utils/audio.ts` synthesised SFX plus an on/off toggle | Reuse as-is. |
| 7 selectable accent themes | 6 live `THEME_COLORS` in `ProfileCustomizationModal`; 7 unused `THEME_ACCENT_PALETTES` in `utils/theme.ts`, where "Apex Red" has the same hex as Apex Gold | OQ-7 |
| 11-phase unboxing reveal is live | `UnboxingReveal.tsx` exists but is never rendered; the live reveal is `DiscoveryReveal.tsx` | P3 layers the reveal pop on the live path. Whether to resurrect the 11 phases is OQ-8. |
| `index.html` boot splash with a 7 s watchdog | `index.html` has no splash or watchdog; the splash is React (`App.tsx`) | P11 restyles the React splash only. |
| "AUTH: GUEST" chip over the bottom bar | It is `AuthDiagnosticPanel`, which renders only in DEV builds | Guest information moves to Settings in the new UI. The DEV diagnostic stays DEV-only. |
| Avatar cropper, AI Control Center entry | Both components are orphans (never rendered) | Parity matrix rows 47–48. Not reintroduced without owner approval. |
| `APEX_HANDOFF.md`, `APEX_SCAN_STATE_MACHINE.md`, `APEX_SCANNER_UI_STATE.md`, `APEX_MOTION_SYSTEM.md`, `APEX_VEHICLE_DATA_SCHEMA.md`, `README.md` | None exist in the repo | The brief's text and the code are the spec. |
| An earlier "Track U" redesign (`docs/ui-redesign/`) describes `src/styles/tokens.css`, `QuestsScreen`, `Slab`, `REVEAL_TIER_TIMINGS` | None of these exist in `src/` | That log is historical; ignored. |
| `npm test` is the regression suite | It calls 3 scripts that don't exist, so it fails at step 6 | A new `npm run test:scanner` runs 15 offline scanner tests (D0-5). `npm test` is recorded as-is. |
| `check:protected` should run in CI | There is no CI (`.github/` absent; `.gitignore` lists `ci.yml`) | Local git hooks only; OQ-9. |

### D0-5 Offline scanner regression definition
`npm run test:scanner` (`scripts/ui-migration/run-scanner-tests.mjs`) runs 15 scanner tests that need no network:
- It strips provider and Supabase credentials and preloads a stub that makes any non-local network call throw.
- It does not stop at the first failure.
- **Baseline:** 12 of 15 pass. 3 fail on the untouched base: `test_m4_csl_collapse_prevention`, `test_registry_and_prompt_invariants` and `test_fine_grained_regression`. These are pre-existing scanner issues and out of scope; the UI work must not change this set.
- `engineIntegration` (`runTests`) always exits 0, so its PASS/FAIL line counts are compared too.

### D0-6 Baseline screenshots are offline
`capture-baseline.mjs` aborts every non-localhost request. Production Supabase, map tiles, Google Fonts, the GSI script and geocoding are therefore unavailable in the baseline shots, so old-UI fonts that load from Google Fonts show fallbacks. A tiny labelled fixture garage (F40, Jesko Absolut, using the design pack's matched photos) is seeded through localStorage. No app file was changed for this.

### D1 Mint timing: Option B now, Option A later (owner decision, 2026-11-11; resolves OPEN_QUESTIONS #1)
- **Reveal, scan recorded** (signed in, online; `card.serverRecorded === true` after `onScanCompleted`):
  - show "Saved to your garage";
  - only a primary **"View in garage"** button.
  - The reveal must **not** call `addCardToGarage` for a recorded scan.
  - **"Remove" is hidden** (owner, 2026-11-11): `garage.pending_deletion_until` doesn't exist, so the 3-day soft delete never persists (OPEN_QUESTIONS B-2, HIGH). No device-only workaround will be built. It returns after the server fix (column, migration, loader mapping) done with the cofounder.
  - "Saved" may only be shown once `card.serverRecorded === true`; that value is set asynchronously (B-7).
- **`record_car_scan` confirmed from the live definition** (`docs/ui-migration/db/record_car_scan.sql`): it mints the `garage` row at scan time and writes `profiles`, `scan_receipts` and `economy_ledger` (plus the local-rarity tables when eligible). Its duplicate check is a per-user, 24-hour `garage.image_hash` count. It probably fails on every call because of schema drift (B-5), so in practice most scans take the "Add to garage" path.
- **Reveal, scan not recorded** (guest, offline, or RPC failure): keep the existing `addCardToGarage` path with an honest label. The behaviour found (read-only, 2026-11-11):
  - `addCardToGarage` calls `record_car_scan` again; it fails for guests.
  - The card is then added on the device only (localStorage), with client-calculated XP and quest progress.
  - For signed-in users, it also directly upserts the `garage` row.
  - A guest's cards are uploaded to their account on the next sign-in by a direct `garage` upsert (`useApexStore.ts:1972-2050`). That upload bypasses `record_car_scan`, so it skips the server dedupe and daily count.
  - Proposed label for guests: **"Add to garage"** plus the note "Saved on this device. Sign in to keep it in your account." For a signed-in user whose recording failed: **"Add to garage"** (retries the RPC).
- **App-side fixes:** planned first, separate commits, offline tests, no protected files.
  - (a) duplicate guard on card id / image hash;
  - (b) no repeated XP or quests on add for recorded scans.
  - **Confirmed (read-only):** the double XP and quests are **device-only**. The client never writes `xp/level/coins` to `profiles` (`useApexStore.ts:1844`: protected by `protect_profile_stats_trigger`). Quests are local only. Missions are verified server-side by counting `garage` rows (`src/api/missions/claim.ts`), and a re-add upserts the same row id, so no second row is created.
  - **One server write does occur:** a re-add of a recorded card upserts its `garage` row and overwrites the server's `xp_earned` with the client value (`useApexStore.ts:2642`). This is reported, not a count.
- **Fake defaults:** the loader is not changed now. The new card adapter shows "Unavailable" for every missing or defaulted value. The defaults are listed as bugs in OPEN_QUESTIONS (B-1).
- **Option A:** split `record_car_scan` so the garage row is created only on tap. This is a later, separate scanner-side task; it needs `supabase/schema.sql` committed and the cofounder's review. **Not started.**

### D0-7 Line endings
The clone uses `core.autocrlf=true`. Checksums hash text files with CRLF→LF normalisation, so a checkout cannot cause false alarms. Binary files are hashed raw.

## Phase P1 (2026-11-13)

### D-P1-1 Tokens are scoped to `.apex-ui`; Tailwind utilities are prefixed `ui-`
- The brief's variables (`--bg`, `--accent`, …) live on `.apex-ui`, the new UI's root element, not on `:root`. The old UI already uses `bg-accent` / `text-accent` / `border-accent`, so the Tailwind theme keys are prefixed (`--color-ui-accent` → `bg-ui-accent`).
- `src/ui/theme.css` is imported from `src/index.css` (one line) because `@theme` must be part of the Tailwind compilation. This is a second existing file touched in P1, besides `src/main.tsx`.
- **Evidence the old UI's CSS is unchanged:** `node scripts/ui-migration/check-css-isolation.mjs` compiles `src/index.css` with and without the import line (same class candidates) and fails if the import adds or changes anything except `.apex-ui` blocks, `ui-` utilities and `--*-ui-*` aliases (Tailwind also scans the docs, so a doc that mentions `bg-ui-accent` generates that utility). Negative test: a theme defining an unprefixed `--color-accent` is reported (old `bg-accent`, `text-accent`, `border-accent`, `border-t-accent` would change) with exit 1. The first build, before any doc mentioned a `ui-` class, was 161,834 bytes without the two `.apex-ui` blocks, equal to the baseline's 161.83 kB; the JS chunk stays 1,447.92 kB.
- A theme key must never have the same name as the variable it points to: `--font-card-display: var(--font-card-display)` was emitted on `:root` as a self-referencing variable. Found and fixed before commit (keys are now `--font-ui-card-*`).

### D-P1-2 Error state of the primary button (proposed in brief 4A.3; not mocked) — APPROVED by the owner, 2026-11-13
Background cross-fades to `--danger` and holds 400 ms, with a 3-cycle horizontal shake of ±4 px over 300 ms (`@keyframes shake` in `src/ui/motion.css`); the error text is announced through `aria-live="assertive"`.

### D-P1-3 Fonts: the design pack's files, self-hosted, under "Apex …" family names
- The 10 WOFF2 files in `src/ui/fonts/` are byte-identical copies of `design-source/fonts/` (Latin subsets, Fontsource builds of Barlow, Barlow Condensed, Cormorant Garamond and Manrope). No npm install and no CDN.
- These fonts are under the SIL Open Font License 1.1, which allows bundling them in the app; the licence text should ship with the app. The pack doesn't include it and there is no network access here. **Owner to add the OFL texts** (or approve installing the `@fontsource/*` packages, which include them).
- The family names are `Apex Barlow`, `Apex Barlow Condensed`, `Apex Cormorant Garamond` and `Apex Manrope`. The old UI declares its own `Barlow Condensed` (Google CDN in `index.html`) and `Cormorant Garamond` (`public/fonts/`) faces; reusing those names would let the new faces replace the old UI's fonts while both UIs coexist.

### D-P1-4 Reduced motion is scoped to the new UI until cutover
The brief's global `*` reduced-motion rule (4A.7) is applied as `.apex-ui *`, plus `.apex-ui[data-reduce-motion='true']` for the app's own setting. Applying it to `*` now would change the old UI's motion. It becomes global at the P12 cutover.

### D-P1-5 Keyframe names
The 13 keyframes use the brief's names. Tailwind already defines `spin` with the same body (`to { transform: rotate(360deg) }`); no other name collides with the old CSS. The Motion board's A/B copies (`popA`/`popB`, …) are a replay trick of the design canvas; the gallery replays by remounting instead.

### D-P1-6 Motion for primitives the mockups don't specify (Modal, Toast) — APPROVED by the owner, 2026-11-13
Conservative shared set: scrim and dialog fade over 200 ms (ease-out in, ease-in out); toasts fade over 200 ms. No scale or slide.

### D-P1-7 Where two mockups disagree, or the board breaks a 4A rule
- **Segmented control:** layout from the screens (Settings "Speed units": 36 px items, 16 px padding, 4 px gap; Home "Quests & missions": full width, 44 px items, glass background) and the sliding 220 ms thumb from the Motion board (the screens show a static per-item fill).
- **Switch knob:** the board animates `left: 3px ↔ 22px`. 4A.2 forbids animating `left`, so the knob moves with `translateX(19px)`: the same positions and timing (240 ms, spring ease).
- **Hover:** the board's `.btn` class lifts every button on hover. The brief's text gives the lift and brightness to the primary button only, a brighter border to outline buttons, and "no hover lift" to icon buttons. Following the brief's text; hover only exists on pointer devices.
- **Avatar background:** Feed uses `#1d1d21`; the brief's token for avatars is `--surface-raised` `#1b1d21`. Using the token (a 2/255 difference); noted in the visual diff.
- **Dial and Pips:** the brief lists them under `src/ui/`, but no mockup shows them outside the card faces. They move to P2 and are built from the card mockups.

### D-P1-8 Dev gallery entry and the NEW_UI flag
- `/dev/ui` is mounted from `src/main.tsx` through a dynamic import guarded by `import.meta.env.DEV`. The existing boot gains one guard, `if (!devGallery) preloadAuthStorage()…`, so the app (store session, Supabase) does not start on the gallery page. On every other path the boot runs as before.
- **Evidence:** the production build contains no gallery code (0 matches for `dev/ui`, `mountDevGallery`, `DevGallery`, `UI gallery`), and its main chunk is byte-identical to the build before the change (`index-BP19dqMf.js`, 1,447.92 kB).
- **Boot watchdog:** the brief's 7 s watchdog does not exist in the repo (see D0-4); nothing was changed or removed.
- `src/ui/flags.ts`: `NEW_UI` is off by default; on with `VITE_NEW_UI=true` or `localStorage["apex.newUi"]="1"`. Nothing reads it before P3.

## Work queue item 1: Settings (2026-11-13)

### D2 New Settings screen: what it shows where the mockup and the app differ (owner decisions, 2026-11-13)
- **Privacy:** the mockup's three radio rows and layout, bound to the existing `locationDisplayMode` (`exact` / `radius` / `hidden`), with honest descriptions. The setting only changes how the user's own live position shows on the map, and no delay exists, so the mockup's "shown after a 15-minute / 5-minute delay" is not shown until a backend implements it.
- **Old functions the mockup doesn't show** (coins and Enthusiast, stats, local-rarity toggles, account email and sign-in status, Privacy Policy / Terms, clear cache): kept as extra rows and sections in the mockup's row style. Built in item 1's second half.
- **"Allow comments":** hidden behind `featureFlags.commentSettings` (off) until a backend stores it. **"Blocked users":** shown, with the local list and Unblock; the sheet says blocking applies on this device.
- **Driver titles:** the app's real 8 titles (same list as `ProfileCustomizationModal`); the mockup's level requirements are sample data and are not shown.
- **Wiring:** `App.tsx` renders the new screen (lazy chunk) instead of `ProfileSettingsModal` only when `NEW_UI` is on; with it off, the old modal is unchanged. Both gears (Home header and `HeaderBar`) already open it through `setSettingsModalOpen`; deleting the old route waits for the cutover (the old screen is the fallback while `NEW_UI` is off).

### D3 Where Profile opens from (owner, 2026-11-13; resolves OQ-11)
- **Your own Profile** opens from the profile card at the top of Settings (avatar and username) and from the level card on Home.
- **Another user's profile** opens when you tap their avatar (Feed posts, comments, friends, rank, etc.).
- Feed has no profile icon (fix brief F04). The Settings profile card and the Home level card get this action when Profile (item 4) and Home (item 13) are built; until then they keep their current behaviour.

### D4 Item 1, second half: routine choices (2026-11-14; no owner decision needed)
- **Extra Settings sections placement:** below the mocked Profile / Preferences / Privacy sections, Account last (as in the mockup), so the top 844 px still matches `png/Settings.png`. Order: Local rarity, Coins & membership, Stats, About, Account (Email, Session, Sign out, Delete).
- **Honest account rows:** the old screen's "Account provider" (guessed from a gmail address) and "Cloud Sync: Connected & Active" (always shown) are dropped; Email and Session show only what the store knows.
- **Coins and membership rows close Settings first**, then open the old coin shop / Enthusiast modal: those are z-50 overlays inside `#root`, and the new Settings is a z-60 layer portaled to `body`, so they would open underneath it.
- **Feed Upload bridge:** the Feed create sheet is local state in the old `SocialScreen`, and the store is protected (OQ-1), so the new header sends a window event (`src/features/header/feedUpload.ts`); `SocialScreen` got one `useEffect` listener. It never fires with `NEW_UI` off. Removed when Feed is rebuilt (item 14).
- **Which tabs get which header with `NEW_UI` on:** Home = `AppHeader` (inside `HomeScreen`, replaces `HomeHeader`); Feed (`social`) = `FeedHeader`; `profile` tab = `AppHeader`; Garage keeps the old `HeaderBar` (search and filter) until item 12; Map has none.
- **Old Settings route not deleted yet:** F04 says to delete it, but the old screen is the fallback while `NEW_UI` is off (D2). With `NEW_UI` on, every gear opens the new screen, and the e2e test asserts the old one is not rendered. The route is deleted at the switch-over (item 19).
- **Headers are lazy chunks**, preloaded at boot only when `NEW_UI` is on (`src/features/header/lazy.ts`). A static import pulled the new UI kit into the main bundle (+18.8 kB JS) for everyone.
- **Bar background:** transparent at the top, fading to `#0a0b0d` over 60 px of scroll (the mockup's `barBg`; its curve isn't in the source).

## Work queue item 2: Notifications & hunts drawer (2026-11-14)

### D5 What the drawer shows where the mockup and the data differ (routine; no owner decision needed)
- **Live hunts = the store's `activeHunts`** that are `active` and not yet expired (they disappear when the countdown ends). Tier from `rarity` (tier colour), distance from the user's and the hunt's positions, shown only when both are known; photo from `imageUrl`, with the mockup's tier-tinted silhouette when there is none or it fails. Countdown from `expiresAt`, ticking once a second, numbers only (4B).
- **Join** marks the hunt's notifications read, closes the drawer and calls the existing `openHuntModal(hunt)`, the same flow as the hunt alert (`ActiveHuntNotification`). No new hunt logic; the hunt rules stay where they are.
- **Hunt notifications with no live hunt behind them** keep the old drawer's behaviour: shown as a hunt card with the notification's time instead of a countdown; Join does what the old Join did (mark read, close, go to the item's tab).
- **Community = every other notification.** The local store has no actor, avatar or thumbnail (OPEN_QUESTIONS #2), so the avatar circle shows the type icon and the bold lead is the title. **Follow back** is not shown: no follow events exist in the data. It appears when a backend sends them (with the Feed follow pill, item 14).
- **Kept from the old drawer:** tapping an item (mark read, close, then open the streak modal for streak/reward items or switch to `actionTab`), Mark all read, and **Clear all** (muted caps button at the end of the list).
- **Mark all read** is disabled when nothing is unread; the dots fade out over 180 ms (4B).
- **Empty states:** "No notifications yet." / "No live hunts right now." / "Nothing from the community yet." (no fake items).
- **Wiring:** `App.tsx` mounts the new drawer (lazy chunk, mounted closed so it is loaded before the first tap) instead of `NotificationCenterModal` only when `NEW_UI` is on. Both bells open it through `setNotificationModalOpen`.
- **Not done here:** push-notification deep links into drawer entries (main prompt 8.6) need a push payload format that the app doesn't define yet; logged as OQ-12, resolved by D6.

### D6 Push notifications: not in this update (owner decision, 2026-11-14; resolves OQ-12)
- **This update ships in-app notifications only** (the drawer, D5). No push sending, receiving or deep-link handling is built, and the drawer must not pretend that push exists.
- The existing onboarding permission prompt for notifications is left as it is (no change requested).
- **Push is a later backend task** with the cofounder: who sends pushes (server or Supabase function), the payload format, and deep links from a push into the matching drawer entry (tab and item). Listed under the owner's to-dos below. Main prompt 8.6's "push deep-links into the same drawer entries" is deferred until then.

## Work queue item 3: Daily streak sheet (2026-11-15)

### D7 What the streak sheet shows where the mockup and the data differ (routine, except the freeze row: owner, see B-9)
- **Streak number:** the running streak (`getAuthoritativeStreak`): the stored count if it was claimed today or yesterday, otherwise 0. The old modal showed the count the user *would* reach after claiming, and never less than 1.
- **"Best N":** not shown. No best streak is stored anywhere.
- **Week strip:** the current calendar week, Mon–Sun, as in the mockup. A day is "claimed" when the running streak covers it; today is the accent ring until it is claimed; other days are hairline circles. This replaces the old modal's 7-tile reward track (Day 1–7 with each day's XP and coins).
- **Bonus panel:** today's real reward from `STREAK_REWARDS` and a live countdown to local midnight. **After the claim (not mocked):** "Tomorrow's bonus" with tomorrow's real reward and "Available in hh:mm:ss"; the button goes loading → success ("Claimed", 1.4 s) and then stays disabled as "Claimed today". So the upcoming reward is still visible, one day ahead instead of the whole track.
- **"Mythic Crate" (old day-7 label):** dropped. Day 7 pays XP and coins like every other day; no crate exists.
- **Confetti on claim (old modal):** dropped. Brief 4B allows only the shared motion set on this screen; the claim feedback is the button's success state and the day circle filling in.
- **Milestones:** the app's six real streak badges (3, 7, 14, 30, 60, 100 days; `APEX_BADGE_DEFINITIONS`, read-only import) with the badge name on the right. The mockup's "×1.10 XP" multipliers are sample data: the app has no streak XP multiplier (the old modal's sentence "increase your XP streak multiplier" was not true and is gone).
- **Streak freezes:** the row is built but hidden behind `featureFlags.streakFreeze` (off), like "Allow comments" (D2). Reason and the owner's options: OPEN_QUESTIONS B-9.
- **Kept from the old modal:** opened by the streak pill, by streak/reward notifications and by the once-a-day popup (all through `streakModalOpen`); the same `claimDailyStreak` action; close by button, scrim, drag, Escape and Android back.
- **Wiring:** `App.tsx` mounts the new sheet (lazy chunk, mounted closed) instead of `DailyStreakModal` only when `NEW_UI` is on.
- **Known overlap:** a claim that raises a level opens the old Level Up modal over the sheet (existing behaviour). It stays until that modal is rebuilt.

### D8 Streak freezes stay hidden (owner decision, 2026-11-15; resolves OPEN_QUESTIONS B-9)
- The streak sheet's freeze row stays behind `featureFlags.streakFreeze` (off). No store change now.
- It goes live only after a separate, owner-approved task makes freezes real in the protected store (use `hasStreakFreeze` in the claim, consume a freeze, sync the count) and a screen sells them.

## Work queue item 4: Profile (2026-11-16)

### D9 Your own Profile: where it lives and what it shows where the mockup and the data differ (routine; open points are OQ-13)
- **Where:** the app's existing `profile` tab (`setActiveTab('profile')`, an existing store action that nothing called before). With `NEW_UI` on, `App.tsx` renders the new screen there instead of the old `SocialScreen`. As in the mockup it has its own icon row, no back button, and the tab bar below with no tab selected; the global header renders nothing on this tab.
- **Entry (D3):** the avatar in the Settings profile card is now a button ("View your profile"): it closes Settings and opens the tab. The look of Settings is unchanged (re-captured: screenshots byte-identical). The Home level card gets the same action with Home (item 13).
- **Level bar:** `getProgressToNextLevel` (level, XP in level, XP needed); "Max level" at level 100.
- **Stats:** Spots = `computeAuthoritativeStats().totalCarsSpotted`; Garage = cards in the garage; Streak = the running streak (same rule as the streak sheet, D7).
- **Followers:** the store keeps no follower count. For a signed-in account the screen reads a count from the existing `follows` table (count only; a skeleton while loading). For a guest, offline or on an error the tile is not shown and the strip has three tiles (the fix brief's text lists Spots, Garage, Streak). **Not verified against the live database** (offline rule).
- **Edit profile and the gear** open the new Settings (F10).
- **Rank · #N:** N is the user's row in the app's own leaderboard (`leaderboards`, the same list the old Ranks tab shows); "Rank" alone if the list has no such row. The button opens the old Ranks sub-tab of the Feed screen through a small bridge (`src/features/profile/socialNav.ts`; `SocialScreen` reads it for its initial sub-tab: one line, null with `NEW_UI` off). It points to the new Rank screen after item 5.
- **Rarest cards:** the three highest tiers in the garage (ties: rarity score, then newest), as sized placeholders until item 9; a tap opens the existing card detail (`setSelectedCardForDetail`). "Garage →" opens the Garage tab.
- **Badges:** the unlocked badges as chips (first 6, then "+N more"); any chip opens the old badge showcase (`BadgesModal`, lazy), which keeps its function until it is rebuilt.
- **Posts:** the user's own posts (same filter as the old screen), 3 columns, square, lazy images, `content-visibility: auto`; a tap opens the old comments sheet (`CommentsModal`, lazy), as before.
- **Share icon:** hidden behind `featureFlags.profileShare` (off) until the share sheet (item 8); profiles have no link yet.
- **Update (D10, same day):** display name, bio and dream car are now shown when set.
- **Not on the new screen (not mocked):** display name, bio, city, "Dream Machine", the mastery tier pill, the six-tile finds grid (Unique / Rare / Epic / Legendary / Badges; Settings → Stats shows the stats), "Customize Profile" and "Post Media". The old Feed "Profile" sub-tab is unchanged, so all of these are still reachable there. See OQ-13.
- **Second half (next session):** other users' profiles (Follow / Message, friend request, report and block) in the new style; until then avatars open the old `PublicProfileModal`.

### D10 Old profile functions the mockup does not show (owner decisions, 2026-11-16; resolves OQ-13 and OQ-14)
- **(a) "Customize Profile" becomes a "Profile appearance" row in the new Settings** (the D2 pattern). It carries what the old window edits and the new Settings does not: photo, display name, bio, accent colour (the colour list is still OQ-7), favourite car / brand, favourite class, showcase card, featured badge. Username and driver title are already in Settings. **Built 2026-11-16:** a new "Appearance" section with one row, "Profile appearance", below the mocked sections and above Local rarity (D4 placement; the top 844 px of Settings is unchanged). The row closes Settings and opens the old Customize window unchanged, from a host mounted at the app root when `NEW_UI` is on (`src/features/profile/ProfileAppearanceHost.tsx`, open state in `appearanceStore.ts`). The window keeps its old look until it is rebuilt (OQ-15 a).
- **(b) Display name, bio and dream car are shown on the new Profile** (changed from the proposal, which hid them). Owner's reason: users wrote these themselves, and hiding them feels like their information disappeared. They are small, under the handle, and each is shown only when the user has set it; empty ones are not rendered. Editing stays in Edit profile. **Built 2026-11-16:**
  - Placed under the @handle and driver title, above the level bar, so the mocked handle / title pair stays together: display name 13 px, bio 12 px muted, "Dream car" caps label + the car 12 px.
  - With none of them set, nothing is rendered and the screen is pixel-identical to before (the three earlier captures are byte-identical).
  - "Set" means: a display name that is not empty, not the @handle again, and not "Apex Spotter" (the old Customize window stores that when the name field is left empty); a non-empty bio; a favourite car and/or brand. The old window can store the brand inside the car name too ("Ferrari" + "Ferrari F40"); the brand is not repeated.
  - City stays off the Profile (the header and Settings show it; it is not something the user wrote).
- **(c) Badge showcase:** restyled in the style audit (item 18). Until then the Badges row on the new Profile opens the existing showcase. **Already so (D9).**
- **(d) No "Post Media" button on Profile**; the Feed header's Upload does the same. **Already so.**
- **One profile:** once (a)–(c) are in, the old Feed "Profile" sub-tab is removed when `NEW_UI` is on. **Done 2026-11-16:** with `NEW_UI` on, the Feed's sub-tabs are Activity / Ranks / Friends (`SocialScreen.tsx`, both tab lists, flag-guarded); with it off, nothing changes. Owner, same day: the placement of the name / bio / dream-car lines below the title is fine, and the reading at the end of this entry is correct.
- **OQ-14:** a user with no XP or spots shows **"Unranked"**, not "#1". To be handled in item 5 (Rank), on the Rank screen and on the Profile's Rank button. Until then the Profile button still shows the app leaderboard's number.
- **How I read (b) for later screens (my reading, not the owner's words):** when a mockup leaves out something the user wrote themselves, the default is to show it small and only when set, and to ask, not to hide it. Applies next to other users' profiles (item 4, second half).

## Scope change (2026-11-16)

### D11 New work queue; redesigns of Home, Garage, Feed and Scanner dropped for now (owner decision, 2026-11-16)
**The queue, in order** (replaces old items 5–19; the table is in `PROGRESS.md` and section 4 of `APEX_SESSION_PROMPT.md`):
- **4b** other users' profile.
- **5** Rank, including "Unranked" for new users (D10).
- **6** Friends + Chat.
- **7** Post composer.
- **8** Share sheet.
- **8b** Map nearby sheet.
- **8c** Home fixed **in place**: F01 type scale, F02 quests spacing, F06 all-quests screen. No Home redesign.
- **9** New card system (brief §5, F12), swapped into every place cards appear today.
- **10** Card details tabs (F11).
- **11** Fixes 2a / 2b.
- **12** Map lighter: brighten the base, roads and labels; markers stay clear; before / after.
- **13** Scanner: "3 scans left today" overlaps "Live Viewfinder". Layout only. It is a protected file: show the owner the exact change and ask first; the scanner suite must match 12/15.
- **14** Performance on a Samsung Galaxy A54: measure first, then fix lag (card appearing after a scan, flips, sheets, scrolling); tell the owner what to test on the phone.
- **15** Release: `NEW_UI` on for the finished screens, device test checklist, release build.

**Dropped for now:** the new Home, the Garage and Feed redesigns, the Scanner skin, any Map restyle beyond item 12, the logo, and the full cutover.

**What this changes in earlier decisions (my reading of the consequences; the owner's words are the list above):**
- **Mixed UI at release.** Home, Garage, Feed, Scanner and Map keep the old UI, with the fixes above. The new header, Settings, notifications drawer, streak sheet, Profile, Rank, Friends / Chat, composer, share sheet, map sheet, cards and card details are the new UI. The old tab bar stays (the new bottom bar was part of the new Home).
- **Old code is not deleted.** The old Settings route (D4), the old streak / notification modals and the Feed Upload bridge (D4) were to go at the cutover; they stay as the `NEW_UI`-off fallback. The reduced-motion rule stays scoped to the new UI (D-P1-4).
- **Garage** keeps the old bar with search and filter (D4); its cards change with item 9.
- **Feed:** "Follow back" in the notifications drawer was tied to the Feed rebuild (D5); it stays off.
- **Scanner:** OQ-2 (how to restyle `ScannerModal`) is not needed now. Item 13 is a single approved layout change to a protected file; it also needs the protected checksum updated with the owner's approval, like the guard commits.
- **Logo:** D0-2 (which logo set ships) and OQ-10 (trademark) are parked.
- **Item 11** is the two app-side fixes only (duplicate guard on add; no repeat XP or quests for a recorded scan), including the call from the existing reveal's "Add to Garage" button, without which 2a has no effect.
- **Item 12:** the before / after needs real map tiles, which the offline capture cannot load (D0-6). See OQ-15 (d).
- **Item 14:** no phone or emulator is installed on this PC. Measuring here means the desktop browser with CPU throttling; the real numbers come from the owner's phone with a checklist.
- **Item 15:** the release build is prepared here; the owner publishes it (no push, merge or release from Claude Code).
- **D10 (c)** named "the style audit (item 18)" for the badge showcase; that item no longer exists. See OQ-15 (a).
- **Open points this leaves:** OQ-15 (a)–(d).

### D12 Open points after the new queue, and B-10 (owner decisions, 2026-11-17; resolves OQ-15 and B-10)
- **(a) New item 14b, before the release (S):** restyle the badge showcase (`BadgesModal`) and the Customize window (`ProfileCustomizationModal`) in the new style. Owner's reason: both open from the new Profile, so the old look would stand out. Replaces "style audit (item 18)" in D10 (c).
- **(b) Honest labels after a scan are part of item 11** (with the duplicate guard and the no-repeat-XP fix): "Saved to your garage" (+ "View in garage") only for a recorded scan, "Add to garage" otherwise (D1). Owner: the app must never claim "saved" when it is not.
- **(c) Item 8c includes D3's Home action:** with `NEW_UI` on, the old Home level card opens your Profile (one tap handler; no Home redesign).
- **(d) Item 12 only:** its before / after capture may load map tiles from the tile host the app already uses. No other host, and everything else (tests, other captures) stays offline.
- **B-10: fix as proposed.** Built 2026-11-17 (`ProfileCustomizationModal.tsx`, 2 lines): a save keeps the stored favourite car / brand; a showcase card picked in the window still sets them. Then item 4b.

## Work queue item 4b: other users' Profile (2026-11-19)

### D13 Other users' Profile: what it shows where the mockup and the data differ (routine; no owner decision needed)
- **Where:** a full-screen layer over the Feed (`src/features/profile/PublicProfileScreen.tsx`, lazy), opened from every place the old `PublicProfileModal` opened: Feed avatars and names, Ranks rows, friend requests, friends, comments and DM headers (all go through `SocialScreen`'s `selectedUserForProfile`). With `NEW_UI` on the old modal is not rendered; with it off nothing changes (`SocialScreen.tsx`: one lazy import, one flag-guarded block, `isOpen` of the old modal). Escape and Android back close it (overlay stack), focus stays inside. Same look as your own Profile (same classes); a back chevron and "Report or block" (⋯) take the share and gear places.
- **Data** (`publicProfileData.ts`, the old modal's tables and actions): `profiles` by uuid or by username; the user's latest 60 `garage` rows (rarest three from those; the Garage tile is the exact total); their own `posts` (60, same media-column fallback as the store's feed); Followers from `follows` (same helper as your own Profile, shown only when it could be read).
- **Removed invented values (B-1 rule):** the "not found" fallback profile (level 8, 2,800 XP, 14 spots, "Porsche 911 GT3 RS", Yokohama, stock photo) → "Profile not found"; a failed read → "Could not load this profile" + Retry; the stock avatar → initial; "Local Area" / "Global" and the "Rarest find" text (not shown); card defaults (year 2024, rarity score 75, AI confidence 0.99, "Coupe", `#APX-0000`) → empty values.
- **Not shown for other users (not readable):** driver title, bio and dream car (their account metadata), streak (the server count has no last-claimed date), badges (device-only). Display name and "Joined Mon YYYY" are shown small under the handle when known (D10 rule). Visual diff deviations 11–14.
- **Actions** (same writes as before): Follow / Following (optimistic, put back if the write fails), Message (closes the layer, opens the existing DM window), friend request as one row under them (send / cancel / accept; removing a friend asks first with the browser's confirm, as before), report / block opens the existing moderation window, card tap opens the Feed's card detail, post tap the existing comments sheet. Offered only when both accounts have real ids; a guest sees "Sign in to follow and message spotters." The realtime updates for follow and friend rows are kept.
- **Dropped:** follow / friend state kept in localStorage for sample users without an account (they now open "Profile not found"; the old modal invented their profile). Own profile opened from your own post: no actions, no report (as before).
- **Test harness:** `offline-browser.mjs` now also closes every non-localhost WebSocket (Playwright's `route` does not see them). The public-profile capture (signed-in fixture id) shows the app trying to open a realtime socket to the production Supabase host; it is blocked by this change and recorded as `ws:<host>`. Whether earlier runs opened one is not known: before this change sockets were neither blocked nor recorded.

## Work queue item 5: Rank (2026-11-19)

### D14 Rank board: where it lives and where its numbers come from (routine; no owner decision needed)
- **What the old Ranks tab showed (found, read-only):** `computeLeaderboard` (protected store) ranks only the accounts saved on this phone (`apex_registered_users`, `userService.ts`), sorted by `xp`, which is the XP inside the current level. So on a fresh phone you are "#1 Global", and a level-30 spotter can rank below a level-2 one. The Profile's "Rank · #N" used the same list.
- **New source** (`src/features/rank/rankData.ts`): the `profiles` table (the same table the public profile reads), ranked spotters only (any level above 1, XP or spots), ordered by level, then XP in that level, then spots; top 200 per scope. Your position = 1 + the count of spotters ahead of you in that scope (head count, no rows). Score = total XP from the app's level table (`getXPRequired`). **Not verified against the live database** (offline rule): whether row-level security lets a user read other profiles in a list, and whether `profiles.city` / `country` exist (the store's own loader has a fallback without them). If either read fails, the board says so with Retry; it never falls back to the phone's list.
- **Scopes:** Global; Country / City by your `country` / `city` (case-insensitive); Friends = you + your accepted friends (`friends` ids). No place set → "Your city is not set …", no read.
- **Not shown (no data):** weekly score and "resets Monday" (caption says "all-time XP"), ▲ / ▼ rank change, other users' titles (sub line "L41 · 140 spots").
- **Unranked (D10):** no XP and no spots → the pinned row shows "—" and "Unranked", the Profile button "Rank · Unranked". A guest's position is not known: pinned "—" with "Sign in to appear in the rankings", Profile button "Rank".
- **Where:** with `NEW_UI` on, the Feed's "Ranks" sub-tab renders the board (`SocialScreen.tsx`, lazy, flag-guarded; old list unchanged with it off). The Profile's Rank button keeps opening it there through `socialNav.ts`, so that bridge stays (it was to be dropped with a standalone Rank screen). Rows open the new public profile (D13); your own row opens your Profile. No title row: the Feed header and sub-tabs stand there (visual diff deviation 1).

### D15 Friends and Chat: where the data comes from and what is not shown (routine; no owner decision needed)
- **What the old Friends tab did (found, read-only):** friends and friend requests lived on this phone only (`userService.ts` over localStorage, used by the protected store). A request "sent" to @someone was written to this phone, so the other person never saw it; "accepting" wrote both friend lists on this phone. Other users' profiles (old modal and the new screen, D13) already used the server's `friend_requests` table, so the app had two friend systems that did not see each other.
- **New source** (`src/features/friends/friendsData.ts`): the server, as on profiles. Friends = `friend_requests` rows with status `accepted` where you are the sender or the receiver; requests = `pending` rows (to you: Accept → status `accepted`, Decline → delete; from you: Cancel → delete); Follow / Following = your `follows` rows; search = `profiles` by username (`ilike`, top 20, without you; only handle characters reach the filter). Changes show at once and are put back if the write fails; requests to or from you arrive live (realtime). The Feed's Friends tab badge counts your pending requests on the server. **Not verified against the live database** (offline rule): row-level security for reading your request rows and other users' `profiles` rows, and updating a request you received.
- **Friends added only on a phone by the old tab do not appear** in the new list (they never reached the other person). Rank's Friends scope now uses the same server friends (it used the phone list in item 5).
- **Removing a friend** is on the friend's profile (the friend button, D13); the list rows carry Message and Follow as in the mockup.
- **Not shown (no data):** online dot, "Online" / "Last seen …" (the app stores no presence; F10 says "only if the user allows"); the sub line is "L33 · London" (level and city when set). In Chat the header sub line is "Level 33".
- **Chat** (`src/features/chat/`): the same server calls as the old window (`get_or_create_direct_conversation`, `messages`, realtime). Changes: history = the latest 100 messages (the old window loaded the first 50, so long chats never showed the newest); opening a chat marks their messages read (`read_at`; a refused write changes nothing on screen) and read receipts arrive live, so "Seen 19:12" can show under your last message ("Sent" until then); a guest, or a sample spotter without an account, gets an honest line instead of a phone-only chat. Not shown: the shared-card bubble and the "+" button (messages carry text only), the online dot. A user without a photo shows their initial (B-11).
- **Where:** with `NEW_UI` on, the Feed's Friends sub-tab renders the board and every "Message" (Friends rows, other users' profiles) opens the new Chat (`SocialScreen.tsx`, lazy, flag-guarded; the old tab and the old DM window are unchanged with it off). No title row: the Feed header and sub-tabs stand there (visual diff deviation 1). The Feed column under `NEW_UI` is now full width (`w-full`): with `mx-auto` alone it shrank to its content, so a short board was narrow and centred (Rank only looked right because its content is wide). The two boards no longer paint their own background over the Feed's.

### D16 Post composer: what it saves, COMPOSER_EXTRAS, and what stays hidden (owner decision 2026-11-19, item 7)
- **Owner decision (2026-11-19, in chat):** write an additive SQL migration (new columns with safe defaults, a new table for several photos, RLS for anything new, existing posts policies unchanged, plus a rollback, an apply guide and read-only checks), do not apply it; build every control, with the ones that need the new columns behind a `COMPOSER_EXTRAS` flag until the owner confirms the migration is applied; keep "Start a hunt" hidden and list what the server would need.
- **Migration:** `docs/ui-migration/db/migrations/2026-11-19_posts_composer.sql` (+ `_rollback.sql`, guide `db/APPLY_posts_composer.md`), written against `db/posts_columns.txt`. `posts` gets `visibility` ('public'), `comment_policy` ('everyone'), `allow_sharing` (true), `show_location` (false), `location_label`, `location_precision`, `location_visible_at`; new table `post_media` (`post_id`, `item_index` 0–9, `media_type`, `media_url`, `thumbnail_url`, `alt_text` ≤ 300, `aspect`) with read = whoever can read the post, write = the author. Two new RESTRICTIVE policies enforce "Friends" visibility (posts SELECT) and "Who can comment" (post_comments INSERT); existing rows have the defaults, so nothing changes for them. **The app writes to `public.posts` and, with the flag on, `public.post_media`;** files to the `social-media` bucket under `<user id>/…` (as before).
- **COMPOSER_EXTRAS** (`isComposerExtrasEnabled()` in `src/ui/flags.ts`): **on since 2026-11-19** — the owner confirmed in chat that the migration is applied ("the 7 new posts columns and post_media exist"; OQ-16). Switch it off with build env `VITE_COMPOSER_EXTRAS=false` (for example before running the rollback) or, on one device for testing, localStorage `apex.composerExtras` = "0". Off = one photo or video, caption, tag a car, draft, Post, writing only today's columns. On = up to 10 items (drag to reorder), crop 1:1 / 4:5 / 16:9 / Original per item, alt text per item, Show location, Allow sharing, Who can comment, Visibility. If `post_media` cannot be written the post row is deleted again and the error is shown (no half post).
- **Always:** caption 500 with counter and inline over-limit message; @mention suggestions (server `profiles`, prefix) and #tag suggestions (your garage's makes and models), highlighted in the accent; "Tag a car" fills `posts.car_id` (the old composer always sent null; cards not saved to your account cannot be linked and say so); upload starts when you pick a file, with Retry per failed item; Post is unavailable until every upload is done (the reason is shown inline); a failed write keeps the composer open with your text (the old one "posted" on the phone only); drafts keep text and choices, not files (they say so); closing with changes asks Save draft / Discard / Keep editing; a guest cannot add media ("Sign in to post.").
- **Location** follows Settings › Location (`locationDisplayMode`): Approximate → "Shown as: London, approx. · visible after 5 minutes", Exact → "visible after 15 minutes", Hidden → the switch is disabled and says why; no city → disabled with the reason. Only the city label is stored (no coordinates). Nothing in the app shows post locations yet (the Feed redesign was dropped, D11), so the delay is stored for a later reader.
- **Not built:** "Start a hunt" (hidden; hunts are local mock hunts created at scan time, `triggerMockHunt`; server needs in OPEN_QUESTIONS B-12); video trimming (size limits as before: 15 MB photo, 50 MB video); an upload percentage (the storage client reports none, so the bar is indeterminate).
- **Where:** with `NEW_UI` on, the Feed header's Upload and the Feed's "+" open the new composer (the old create sheet and media window are unchanged with it off); its chunk loads on pointerdown and stays mounted after the first open (F07). The scanner's own post-a-spot screen (`components/scanner/PostComposer.tsx`, record path) is not changed.

### D17 Share sheet and post links (owner decisions 2026-11-19, item 8)
- **Found (read-only):** the old Feed Share called `navigator.share` with the page's own address (a `localhost` URL inside the app), and the Android WebView usually has no `navigator.share`, so the button did nothing (F09). `@capacitor/share` was installed but unused. No public post link and no story export existed.
- **Owner decisions:** post links are a **Vercel function** (not a static page, not "no link"); **"Share to story" is hidden until item 9** (card export renderer); no new dependency (`@capacitor/filesystem` not added).
- **Post link** `https://apex-spotter.vercel.app/api/p/<post id>` (`api/p/[id].js`, hand-written, no build step, not produced by the API build script; `vercel.json` unchanged): a small preview page (photo, caption, @handle, tagged car and tier; never a location, user id or email) with link-preview tags, so chat apps show the photo. It reads Supabase REST with the public anon key, so row-level security decides visibility ("friends" posts and deleted posts are "Post not available"); `allow_sharing = false` → "not available" too. Ids must be uuids (nothing else reaches the database); database text is HTML-escaped; images only from this project's public storage; 200s cached 5 minutes, errors not cached. Live once the owner deploys. Offline tests: `node scripts/ui-migration/test-post-preview.mjs` (11).
- **Owner additions (2026-11-19):** a deleted, private or not-shareable post (and a wrong link or a failed read) shows one calm page, "This post isn't available · It may have been deleted or made private.", never an error message (the HTTP status stays 404 / 503 so link previews and caches do not treat it as a post). Both pages have a **Get Apex** button to the Play Store listing `https://play.google.com/store/apps/details?id=org.juliankaiser.apex` (the app id in `capacitor.config.ts`; the listing itself is not checked from here) and an "Open Apex" link to the web app. **No location and no time anywhere:** the read selects neither (`created_at`, `updated_at`, `location_*` are not requested), and a test feeds them in anyway and checks none reaches the page. Rendered pages: `visual-diff/share/post-link.png`, `post-link-unavailable.png`.
- **Sheet** (`src/features/share/`): "Share" + Send to a friend (friend list from the server, D15; sends a DM with the text and link through the Chat calls), Copy link (clipboard, an old-browser fallback, "Link copied" or "Could not copy the link"), More… (Capacitor Share in the app, Web Share in a browser, otherwise the link is copied; cancelling is not an error; failures say "Could not open sharing"). The sheet stays open on a failure. Posts saved only on a phone (no server id) say they have no link; a post whose author switched sharing off says so and offers no link actions (the author always can).
- **Where:** with `NEW_UI` on, the Feed's Share button (old `FeedScrollList`, now named "Share") opens the sheet through a small bridge (`shareBridge.ts`), loading its chunk on pointerdown; with it off the old behaviour is unchanged. Padding 20 / 20 / 32 as the Feed mockup's share sheet (the shared sheet uses 16).
- **Not done here:** the Profile's share icon stays off (`featureFlags.profileShare`): it needs a profile link, a second public endpoint the owner has not approved (OQ-18). The native Capacitor share path is not covered by the offline tests (the browser takes the Web Share path); check it on the phone.

### D18 Map "Nearby cars" sheet (routine; no owner decision needed; item 8b)
- **Found (read-only):** the old "Found nearby" panel showed 3 cards in a fixed box (no drag, no scroll, no dismiss: F08), only when no hunt was active; a separate "last spotted" hunt banner showed otherwise.
- **New** (`src/features/map/`): a draggable sheet with three snaps: **peek** 112 px (handle, "Nearby cars", count), **half** 50 % of the Map area, **full** = the area minus 164 px. The mockup leaves 120 px for its search field; the Map keeps its old header (search plus the Exact / ~1 km / Hidden switch, about 150 px, D11), so full stops below it. Drag by the handle or header (`touch-action: none` there only); slow drags settle on the nearest snap, a flick goes one step; the list scrolls only at full (`overscroll-behavior: contain`) and pulling down at its top collapses the sheet; Escape and Android back collapse one step (overlay stack); the header button steps peek → half → full → peek. At peek only the handle, title and count show, as in the mockup. The map stays pannable above the sheet (the layer passes pointer events through).
- **Data:** the same as the old panel: public cards with coordinates from the Feed and your garage, and the active hunts (hunts first, with their countdown; a hunted car is one row, the hunt). Distance from your live position; "N within 3 km" when it is known, otherwise "N on the map". Filters at full: All, Hunts, Legendary+ (legendary and mythic), Epic, Rare, Uncommon, Common.
- **Times are coarse on purpose:** "Under 1 h ago", "2 h ago", "3 d ago", never minutes or "Just now" (the mockup's sample shows minutes): a recent time next to a map position could show where a spotter is right now. The privacy delays in Settings still wait for a backend (D2).
- **Tapping a car** pans the map to it and opens its existing spot card (the sheet makes way); a hunt row opens the existing hunt window. The redesigned hunt/spot sheet from `png/Map.png` belongs to the Map redesign, dropped for now (D11).
- **Where:** with `NEW_UI` on, `MapScreen.tsx` renders the sheet (lazy) instead of the old panel and hunt banner; both are unchanged with it off.
- **Owner follow-ups (2026-11-20):** (1) the "AUTH: …" debug badge is loaded only in dev builds (`App.tsx`, lazy behind `import.meta.env.DEV`), so release builds do not contain it; checked in the built files. (2) An empty list puts the sheet back at peek. (3) The Map's location switch reads "Exact · Approx. · Hidden" (was "~1 km"), each with a description of what it does today (how your own position is drawn on your map); the 15- / 5-minute delays and the 800 m–2.5 km range are **not** in any label because nothing implements them (OQ-19). (4) A searched city is the reference point: distances, the count and the order are around it, and the count names it ("0 within 3 km of Tokyo"); the GPS button goes back to your position.

### D19 Location sharing: owner decisions on the plan (owner, 2026-11-20; resolves OQ-19's open choices)
Plan: `docs/ui-migration/PLAN_location_delays.md`. Nothing is built yet.
- **Exact is removed from public sharing.** Others can only ever see a spot as **Approx.** (a point 800 m–2.5 km from the true spot, picked once on the server, shown **5 minutes** after the scan) or not at all (**Hidden**). No 15-minute exact mode is built. You always see your own spots at their true position.
- **A — the Map switch becomes the sharing setting.** The Map switch and Settings › Privacy set the same profile setting (`profiles.location_sharing`: `approx` / `hidden`, default `approx`), the default for every new spot and post (post-a-spot and the composer can override it per spot or post).
- **B — step 2 approved:** the phone sends the true position and the server applies the blur (this also fixes B-13). It touches protected files (`ScannerModal.tsx`, the store's record path, `components/scanner/PostComposer.tsx`), so the **exact diff is still shown to the owner before any edit**, and the scanner regression must stay at its baseline (12/15).
- **C — existing spots are left as they are** (already blurred 1.5–2.2 km on the phone); only new spots follow the new rules.
- **D — `pg_cron`:** the owner enables the extension on the Supabase project; a job runs every minute and publishes due spots.
- **Labels** (only once the server part is live): "Approx. · 0.8–2.5 km, after 5 min" and "Hidden". Until then the Map switch keeps today's honest wording (D18).

### D20 Location sharing on the server: how the migration applies D19 (routine choices, 2026-11-20; A2 step 1)
Files: `db/migrations/2026-11-20_location_sharing.sql` (+ rollback), guide `db/APPLY_location_sharing.md`, self-test `db/checks/2026-11-20_location_sharing_selftest.sql`, optional `…_legacy_hidden.sql` and `…_legacy_reblur.sql` (+ rollbacks). Not applied (owner applies). Proposed protected diff for step 2: `proposals/A2_step2_protected_diff.md` (not applied).
- **One door = the existing public columns.** The brief asks that other users read locations only through a view or security-definer function that applies the tiers, and that raw coordinates are owner-only. Chosen: a `BEFORE INSERT OR UPDATE` trigger on `garage` makes `garage.latitude/longitude` the public, tier-applied point (null until 5 minutes after the server first got the spot; a random 800 m–2.5 km point after that; never for Hidden), and moves the raw position into the owner-only `spot_locations`. So every existing reader (Feed `garage(*)`, Map, profiles, link pages, realtime) gets the tiered value with no reader change, and no client or RPC can write a raw point there (the trigger overrides any value written). Same for `posts.location_label` (`post_locations`). A view would leave the raw columns on `garage` readable by everyone who can read garage today.
- **Delay from the database clock** (`now()` at first receipt), never the phone's `scanned_at` (a phone could backdate it). Offline-scanned cards that sync later wait 5 minutes from the sync.
- **Mode of a new spot:** an explicit `specs.locationSharing` wins (sent after step 2); otherwise the most private of the spot's `privacyLevel` (`no_hunt_private` = Hidden) and the profile setting. An existing spot changes mode only by an explicit choice or by becoming Hidden; a later change of the profile setting applies to new spots only, except that **switching to Hidden also holds back your spots still inside their 5 minutes** (a spot you just scanned and then hid is never shown).
- **Posts:** the label shows at least 5 minutes after the post (the later of the composer's time and now + 5 min); precision is stored as `approx` (a city name; Exact removed). The post's own "Show location" switch decides; the profile setting is not applied to posts (the composer already disables the switch for Hidden).
- **`set_location_sharing(p_mode)` RPC** saves the setting (works whatever the profiles UPDATE policy allows); it sets the same `apex.internal_authorized_call` flag the scan RPC uses for its profile update.
- **Old rows (D19 C) kept, with two optional exceptions for the owner** (each its own file + rollback, nothing deleted): (1) legacy spots marked Hidden that still show coordinates (B-14) → hidden; (2) all other legacy spots → a new server-random point 0.8–2.5 km from the current one, because the phone blur on them is reversible (B-15). The brief's text ("existing rows get an approximate offset computed once by the migration") matches (2); D19 C chose to leave them before B-15 was known. **Owner to decide (OPEN_QUESTIONS OQ-20).**
- **Tests:** no local Postgres on this PC and `npm install` needs the owner, so the SQL has not been run anywhere. The self-test is a rollback-only script the owner runs in the SQL editor (11 checks: no coordinates before the delay, none for Hidden, the same public point after repeated publishes / upserts / direct writes, owner-only true position, ring 800–2500 m over 300 draws, legacy rows kept, post label delayed). Offering PGlite (`@electric-sql/pglite`, dev only) to run it offline here is OQ-20 (c).

**Owner, 2026-11-20 (OQ-20 a, c):** re-blur all old spots — `…_legacy_reblur.sql` is a required apply step; this **corrects D19 C**. PGlite approved as a devDependency for offline SQL tests: `node scripts/ui-migration/test-location-sql.mjs` runs the migration, the self-test (passed, and fails on a deliberately leaking trigger), the legacy files, the guide's checks and the rollbacks: 44/44.

### D22 A2 app side: the saved setting, the labels, your own spots (routine choices, 2026-11-20; owner: "App side first")
- **One source:** `src/features/privacy/locationSharing.ts` (small store; the app store is protected). On app start, on every account change and when sign-in completes it shows the phone's copy at once, then reads `profiles.location_sharing`; a change is saved through `set_location_sharing` (optimistic; a failure reverts and says "Could not save your choice…", announced). A guest's choice stays on the phone (`apex.locationSharing.guest`) and the screens say so. Fixes **B-8**.
- **The old store field `locationDisplayMode` is kept in step both ways**: the value is mirrored into it (`approx` → `radius`), and a change made through `setLocationDisplayMode` by an old screen (`ProfileSettingsModal`, NEW_UI off) is saved too; its `exact` means Approx. (D19). So the composer and old screens keep working unchanged.
- **Map switch:** two pills, Approx. / Hidden, with the detail on the same row ("0.8–2.5 km, after 5 min" / "never shown to others"), so pill + detail read as the label; the full label "Approx. · 0.8–2.5 km, after 5 min" is the accessible name. One row because the nearby sheet's full snap starts 164 px below the Map top. **Settings › Privacy:** the two full labels, their descriptions and "Applies to new spots. Spots already shown stay where they are. You always see your own spots." (true: see D20).
- **Your live position is always drawn as the real GPS pin.** It never leaves the phone; the switch is now who can see your *spots*, so it no longer changes how you see yourself (the old Approx. ring / Hidden-nothing was "how you see yourself").
- **Your own spots** (`src/features/privacy/ownSpots.ts`): your garage cards are drawn at their position from `spot_locations` (owner-only), else this phone's copy; Hidden ones included (only you see them), without the public "area" ring; the popup says "your spot" / "approx. area" (was "1km Area"). Others' cards: only what the server published. **Until step 2** the recorded position is itself the phone's 1.5–2.2 km blur, so "true" means "as recorded".
- **Composer:** any shown location is "approx. · visible after 5 minutes"; it no longer writes `exact` / 15 minutes (the server forces approx and ≥ 5 minutes anyway).
- **Not changed:** the old Settings screen (`ProfileSettingsModal`, NEW_UI off) still lists its three old choices; the scanner's post-a-spot screen (protected) still says "1km Approximate Radius" / "Exact Location" until step 2. Both are wrong only in the safe direction: the server applies Approx. or Hidden whatever they say.

### D23 Protected-change window 1: owner decisions (owner, 2026-11-20/21)
Plan: `proposals/PROTECTED_WINDOW_1.md`. **Approved as recommended:** A2 step 2 (true position; no position at scan
time; Hidden saves without position; `specs.locationSharing`), 2b (no second XP award for a server-recorded scan),
**plus the quest double-count fix** (owner: "it's in the same guarded code"). **Order: release first, then B-5.** The
guard is lifted for exactly `useApexStore.ts` and `ScannerModal.tsx` (deny lines + protected-list lines, section 5a),
put back inside the window before any commit. Re-protect in separate owner-approved commits (new checksums +
BASE_COMMIT moved; then GUARD_COMMIT). Not applied yet: waiting for "guard lifted". XP back-fill: OQ-21, not built.
**Database access:** the owner asked for the section 8 query to be run; it and three more read-only `select`s
(aggregates only, no names or ids) ran on the live "Apex" project (`nxrtnexhyieiszgglhbn`, the one in
`src/lib/supabase.ts`) through the Supabase connector on 2026-11-21. No writes.

### D21 A1: a photo the phone cannot decode is never uploaded (routine, 2026-11-20)
- `prepareImage` (`src/features/media/prepareImage.ts`) re-encodes every photo before upload (≤1600 px, ≤300 KB, WebP/JPEG), which also drops its metadata (EXIF can hold the GPS position). When the browser cannot decode a photo, both composers used to upload the original file unchanged. Now: the new composer removes the item and shows "This photo format isn't supported — try a JPEG or a screenshot" (no retry: it would fail the same way); the old Feed composer stops with the same message and posts nothing. No in-app conversion was added: the only decoder available is the browser's own, so a format it cannot decode cannot be converted reliably either.
- Test: the composer e2e test now picks an undecodable file (message, no tile, no upload) and then a real 16 × 12 JPEG (re-encoded file and thumbnail uploaded). The other composer tests use the real JPEG.

### D24 A3 cost guards: how the limits work (routine choices, 2026-11-21; migration and window 2 wait for the owner)
Files: `db/migrations/2026-11-21_cost_guards.sql` (+ rollback, guide `db/APPLY_cost_guards.md`, PGlite test
`scripts/ui-migration/test-cost-guards-sql.mjs` 69/69), `proposals/PROTECTED_WINDOW_2.md`, `api/p/[id].js`, `COSTS.md`.
- **Live catalog read (read-only, metadata and counts only, no user rows) through the Supabase connector** on
  2026-11-21, for A3 and A4: tables, RLS, grants, policies, triggers, functions, buckets. Found: the
  `check_and_consume_rate_limit` function `/api/analyze` calls does not exist (all its limits are per instance), no
  profile guard trigger exists, nothing increments `daily_scans_count`.
- **Making the existing analyze limits real without touching protected code:** the migration creates the function
  analyze already calls (service role only). Its numbers are analyze's own (30 / min, 120 / h, 300 / day; guests
  5,000 / day); not changed.
- **Scan cap + global budget:** one atomic `consume_scan_quota` per scan, UTC day, Pro read through `to_jsonb` so the
  function needs no change when C6 adds `is_pro` / `pro_expires_at`. Pro = `is_pro` and `pro_expires_at` in the
  future (no expiry = not Pro: there is no lifetime product). Fails closed in analyze (window 2). A scan that fails at
  the AI provider still counts (no refund).
- **Profile guard by whitelist, silent:** app writes (anon / authenticated) keep every column except username,
  display name, avatar, city, country, hunts / privacy defaults, `updated_at`. Silent (no error) so old app versions
  keep working; new columns are protected automatically. Security-definer functions and the service role pass.
- **Write limits:** BEFORE INSERT triggers raising SQLSTATE `PT429` (PostgREST → HTTP 429); per user always, per IP
  when `request.headers` carries `x-forwarded-for` (not verified live). Numbers in one function
  (`apex_write_limits`), chosen far above normal use. Uploads: a RESTRICTIVE insert policy (counts the caller's files
  of the last hour / day; a policy, not a trigger, because `storage.objects` belongs to Supabase's storage role).
- **Public post link:** per-IP limit inside the function, per instance (60 / min, then the calm page with 429 and
  `Retry-After`), plus a Vercel firewall rule recommended in `COSTS.md`. `vercel.json` (protected) unchanged.
- **Phone gate:** `FREE_DAILY_SCAN_LIMIT` is 3 on the phone and 10 on the server; window 2 proposes 10 (protected).

### D25 A4 audit, A5 proposal, Part B drafts (routine choices, 2026-11-21)
- **Audit method:** repo reads plus read-only catalog queries and counts on the live project (no rows, emails,
  positions, messages or photos read). For L0 the queries counted EXIF / GPS markers in the first bytes of the photo
  column, without returning any photo. Report `SECURITY_AUDIT.md`; fixes are files for the owner, not applied.
- **Fix design:** small additive pieces that keep every existing reader and the protected store working: triggers
  that keep stored values (friend request sender / receiver), a function body that answers only about the caller
  (`is_conversation_member`, same signature and grants), a server-side JPEG metadata strip (no image decoding, so
  pixel data is byte for byte the same). What would remove data or change behaviour for old apps is optional, in its
  own file (storage listing, the stored-photo clean-up).
- **Not fixed here (protected or bigger):** L4 anti-cheat, L6 profile column exposure (the protected store reads its
  own profile with those columns; column grants would break it), L7 city delay, the card photo moving to storage.
- **Part B:** `docs/store/PRIVACY_POLICY_DRAFT.md` rewritten so that every sentence matches the app on 2026-11-21;
  gaps are written as **[UNTIL FIXED]** notes, owner facts as **[OWNER]**; new `DATA_SAFETY_DRAFT.md` and
  `TERMS_DRAFT.md`. All three are marked as drafts for a lawyer, not legal advice. Third parties found on the way:
  OpenStreetMap tiles and Nominatim, BigDataCloud (place names from the phone's position), Google Fonts; no analytics
  or crash SDK; `@capacitor/push-notifications` is installed but unused.
- **`.gitignore`:** `.env*` with `!.env.example` (L11); nothing tracked matched.
- **Gate for docs / SQL-only items:** SQL tests, guard, `check:protected`; no e2e run (no app code changed).

### D26 Fixes from the review of A3 / A4 (owner: plan approved, 2026-11-21; one commit per fix)
Owner rules: A4 committed as it was (`bab47ac`); protected files get exact diffs first, applied only after "guard
lifted"; migrations additive, PGlite-tested, rollback + guide, the owner applies. **A3 and A4 are not applied on the
live project** (read-only catalog check, 2026-11-21: none of their functions exist), so the fixes edit those two
migration files in place (each commit shows its diff); new areas get new files.
- **Live checks before applying (read-only catalog, owner-requested):** `get_or_create_direct_conversation` never calls
  `is_conversation_member` (direct join) and all four policies that call it pass `auth.uid()` → the L8 change is safe.
  The sign-up trigger `handle_new_user` writes id, username, display name, avatar (metadata `avatar_url` / `picture`,
  else an Unsplash URL), city, country and fixed stats → it does not get around the stats guard; its avatar is
  unchecked (fix 8).
- **Fix 1, `/api/scans/ingest`:** retired with a 410 answer (protected bundle; diff in `proposals/PROTECTED_WINDOW_2.md`
  section 3.0, applied in window 2). Retiring beats adding sign-in and a quota: the app never calls it, so less code
  reaches the AI. `.vercelignore` was not used: Vercel's docs do not say it applies to Git deployments.
  `COSTS.md` now says the budget and the `GLOBAL_DAILY_SCAN_BUDGET=0` switch do not cover it until then.
- **Fix 2, guests and budget starvation:** `consume_scan_quota(user, client_ip, free, pro, global, guest_ip,
  guest_pool, ip_cap)`. Guests: 3 scans a day per IP and 100 a day for all guests together, inside the global
  budget (so signed-in users always keep at least 400 of 500); a guest with no IP is refused. Every scan also counts
  per IP across accounts (100 a day; a shared network that needs more gets a higher `IP_DAILY_SCAN_CAP`). All
  counters are raised inside one savepoint, so a refused scan counts nowhere. The IP is the one `/api/analyze`
  already trusts (Vercel's own headers). Numbers are env values in window 2, chosen at the guest allowance the phone
  gives today (3) and well above a normal user's day.
- **Fix 3, photo parser and card writes:** `apex_strip_jpeg_metadata` is revoked from public / anon / authenticated;
  the garage trigger that calls it became security definer (it runs as the writing user, who can no longer call the
  parser). Card writes join the write limits: 60 cards an hour and 300 a day per user (RPC inserts and the store's
  sync upserts count, every proposed row is one), 60 photo changes a day; a photo over 6 MB of text is refused (HTTP
  413; `/api/analyze` accepts at most 4.5 MB, a card photo is about 1 MB).
- **Fix 4, no mock purchases (app only, no protected file):** the "Enthusiast" sheet (free "7-day trial", "$4.99 /
  month", never charged) is now "Apex Pro isn't available yet / Nothing is on sale in Apex right now" with an OK
  button. The coin shop (packs $1.99–$19.99 added for free) shows the balance, "Coin packs aren't on sale yet" and
  "You earn coins from daily missions"; `coinPacks.ts` lists no packs, so the store's mock refuses every pack even if
  called. The scan-limit sheet drops "Upgrade to Enthusiast" (OK button; the count comes from `FREE_DAILY_SCAN_LIMIT`);
  Settings rows and skin labels say "Apex Pro" / "isn't available yet". `src/features/pro/mockPremiumReset.ts` clears
  a premium flag the old mock saved, now and whenever it comes back (store `setState` / `subscribe`; the store stays
  untouched). Coins the mock already added stay on those phones (phone-only; server coins are guarded by A3), and
  skins already equipped stay equipped. Part C must replace the reset module when Pro comes from the server.
- **Fix 5, photo GPS cleaning:** the JPEG cleaner walks every segment (also between the scans of a progressive JPEG),
  keeps APP0 JFIF, APP2 ICC, APP14 Adobe and the coding segments with the picture data byte for byte, and drops
  APP1, other APP2 (MPF), APP3–13, APP15, comments and **everything after EOI**. PNG keeps only drawing chunks; WebP
  drops EXIF / XMP / unknown chunks and fixes its flags and size. The format is read from the bytes (any label
  spelling). **A photo the server cannot clean is not stored** (`image_url` = '', the column is NOT NULL; the phone
  keeps its copy): privacy before a picture for others. Linear (≈ 110 ms per MB in PGlite, 0.5–4 MB) with a step cap,
  so crafted files stop early. Honest check: `apex_photo_metadata_report()` runs the same cleaner over every stored
  photo; the old 48-byte probe is gone.
- **Fix 6, upload limits:** Supabase Storage (its source) probes RLS as the caller in a rolled-back savepoint, uploads,
  then writes the `objects` row as superuser with the stored size and type, deleting the file if that write fails.
  So the authoritative limit is a trigger on `storage.objects` (live catalog: `postgres` may create triggers there)
  with atomic counters (row lock until commit): per user 60 files an hour, 120 a day, 10 videos a day, 200 MB a day;
  2 MB a photo, 50 MB a video; other types refused. The policy only refuses early from the declared type / length and
  the current counters. Type is the declared MIME type Storage records: the database never sees file contents, and
  the 2 MB photo cap makes a mislabelled video pointless. 200 MB a day = four maximum-size videos, far above a normal
  day; one place to change (`apex_upload_limits`).
- **Fix 7, profile insert guard:** on an app INSERT every column outside the editable list gets its column default,
  read from the catalog and evaluated, or null (so a column added later, a teen flag or a referral lock, cannot be
  set by the app); start stats as the sign-up trigger gives them (level 1, xp 0, 50 coins). A restrictive policy
  stops the app from deleting its own profile row (live had "Users can delete own profile"); account deletion uses
  `delete_user_account()` (security definer) and the endpoint's service role, which RLS does not bind. The store's
  direct-delete fallback only runs when that RPC call throws (a supabase-js call returns its error instead).
- **Fix 8, private fields and avatars:** today's scan count moves to `apex_scan_usage` (FK to profiles, no grants, RLS
  on, no policies; `profiles.daily_scans_count` stays, no longer written: additive). Apex Pro gets
  `apex_entitlements` (own-row read; no client writes; the webhook writes with the service role) instead of new
  `profiles` columns, so nobody else can see whether or until when someone pays; `apex_pro_active(uuid[])` returns
  only the ids that are Pro now, for badges (at most 500 a call). The quota reads both. **Profile photo:** empty or a
  file in our bucket under the user's own folder (`apex_avatar_allowed`, project address written in it), enforced
  for every writer except the service role, so also for the sign-up trigger: new sign-ups start without a photo
  (no Google picture, no Unsplash default); an unchanged value always passes (old rows and old app versions keep
  saving). The Customize window uploads a picked photo through `prepareImage` (400 px, no metadata) to
  `social-media/<uid>/avatar_<time>.webp` (`src/features/profile/avatarUpload.ts`); the DiceBear presets and the
  typed-link field are gone; "Remove photo" saves an empty photo; guests are asked to sign in. Optional owner file
  `2026-11-21_cost_guards_legacy_avatars.sql` cleans photos stored inside profiles (fix-5 cleaner) and removes outside
  links. Rollback keeps `apex_entitlements` (it will hold who paid).
- **Fix 9, mission claim race:** `/api/missions/claim` (the app's fallback when the RPC is missing) now makes one call,
  the live `claim_mission_reward` RPC (read-only catalog check: it inserts the claim first under the unique
  `(user_id, claim_key)` index, then adds XP and coins, in one transaction), with the caller's own session. No direct
  table access, no service key; "already claimed" → 409, "requirement not met" → 400, other errors → 500 without
  details. The amounts and the XP formula are the RPC's, the same as the app's primary path (the old endpoint used a
  within-level formula). `src/api/missions/claim.ts` and its hand-kept bundle `api/missions/claim.js` are edited
  together (`build_api` is never-run). Offline test `test-missions-claim.mjs` (in `gate.ps1`).
- **Fix 10, read / egress:** a per-request read limit cannot live in the database: PostgREST runs GETs in read-only
  transactions and `db_pre_request` runs inside them, so it cannot write a counter (shown in PGlite). So
  `2026-11-21_read_limits.sql` adds a read-only `apex_pre_request()` with owner switches (`apex_read_controls`: pause
  signed-out requests → 503, block accounts / networks → 403; its own failures let the request through; service role
  never refused), switched on as a separate step. Storage downloads are outside the hook (Supabase docs). Max rows
  stays 1000 (the store's own-garage read). The structural cut of database egress is the card photo moving to
  storage (protected store and scanner): listed as the next protected window in OPEN_QUESTIONS (OQ-25), not built.
- **Fix 11, IP header trust:** per-IP limits use only the header named in the owner-only `apex_settings`
  (`client_ip_source`: `cf-connecting-ip` | `x-real-ip` | `xff-last` | `xff-first` | `none`), **`none` by default**:
  Supabase does not document whether a client's X-Forwarded-For survives its gateway, so nothing is trusted until the
  owner's two-call self-test (`apex_ip_selftest()`, callable by anyone, answers only about the caller's own request)
  shows a header that does not change when a fake X-Forwarded-For is sent. Only an IP-shaped value is used; any
  failure gives "no IP", never an error. Until then per-user limits carry the load. The scan quota's IP comes from
  Vercel (trusted headers in `/api/analyze`), so it is not affected.

### D27 Protected-change window 2 applied (owner: "guard lifted", 2026-11-22; `proposals/PROTECTED_WINDOW_2.md`)
- Applied 3.0 (ingest retired, 410), 3.1 + 3.2 (`consume_scan_quota` in `src/api/analyze.ts` and the hand-edited
  bundle `api/analyze.js`), 3.3 (phone gate 10), 3.4 (busy text; owner lifted `aiVisionService.ts`, so approved).
- **One addition found while testing (inside the lifted files only):** `pipelineConfig` (protected engine) reads
  `Number(env.GLOBAL_DAILY_SCAN_BUDGET || 500)`, so the documented kill switch `GLOBAL_DAILY_SCAN_BUDGET=0` gave 500.
  The quota block now reads `GLOBAL_DAILY_SCAN_BUDGET` and `USER_DAILY_SCAN_CAP` from the env itself (config value as
  the fallback; a non-number falls back too). `0` now refuses every scan with "Scanner is busy". The engine's own
  in-memory second net (4.2) still reads 500; it is never stricter than the quota, so this is harmless.
- Guard lift: the owner's `PROTECTED_FILES.md` edit had the three `api/scans/*` lines inside the analyze line's
  comment (ingest still protected); corrected by text; the hook then allowed exactly the 5 files. Guard put back by
  `git checkout` before the gate.
- Test: `scripts/ui-migration/test-scan-quota.mjs` (offline, 35 checks). Re-review: the client shows the server's
  429 texts ("Sign in to keep scanning today." for guests) and maps 503 `SCANNER_BUSY` to the busy text; nothing in
  `src/` or the Android copy calls `/api/scans/ingest`.
- **Found for Part C:** `isPremium` in the protected store adds **+10 % XP on every scan** (`useApexStore.ts`, the
  "Enthusiast perk"). Setting `isPremium` from the server's Pro would sell XP (against C0). Pro must not set
  `isPremium` until that line is removed (window 3, owner's call). `isPremium` also unlocks the Enthusiast-only card
  skins (looks; allowed by C0).

### D28 Part C core: Apex Pro paywall, server Pro through the webhook, 10 / 30 cap (owner: order of 2026-11-22)
Owner answers (2026-11-22): window 3 removes the XP bonus; install RevenueCat now; products `apex_pro_monthly` /
`apex_pro_annual`, entitlement `pro`, offering `default`.
- **Package:** `@revenuecat/purchases-capacitor` pinned to **14.1.0** (17 days old; 14.1.2 was 4 days old). The guard
  blocks `npx cap sync` (it rewrites protected native assets): **the owner runs `npx cap sync android`** before the
  internal-testing build.
- **Server design:** one security-definer function `apex_apply_revenuecat_event(jsonb)` (service role only) stores the
  event once (unique RevenueCat event id) and is the only writer of `apex_entitlements`, atomically: newest
  `event_timestamp` per account wins (an older event is stored as `stale`), refund = `CANCELLATION` with a negative
  price (Pro ends at once), `TRANSFER` moves the newest Pro state and clears every old account, `SANDBOX` stored but
  ignored unless the owner's test setting `revenuecat_sandbox_grants_pro` is on (never for payouts), non-uuid /
  unknown app user ids stored as `unmapped_user`, `PRODUCT_CHANGE` stored only (the new product's own event decides).
  The webhook (`api/revenuecat-webhook.js`, hand-written) only authenticates and forwards; 200 for stored / duplicate,
  500 for database trouble (RevenueCat retries).
- **Referral lock (C5) is in the same function:** at the first real paid event the referral is locked and counts only
  if it was attributed before the user's first real purchase (`eligible`); a code entered between buying and a late
  webhook does not count. Each paid event and each refund snapshots the creator. `creators` / `referrals` tables are in
  this migration; `attach_referral()` comes with creator attribution.
- **Signature header:** `X-RevenueCat-Webhook-Signature` checked only when `REVENUECAT_WEBHOOK_SIGNING_SECRET` is set
  (HMAC over `t.body` or the body alone, 5 minutes); not verifiable offline against RevenueCat, so the Authorization
  value is always required and the apply guide asks for a test event first.
- **No account ids in the stored raw event** (`app_user_id`, aliases, transfer lists, subscriber attributes removed):
  `user_id` (set null on account deletion) is the only link, matching the privacy draft's "with your account removed".
- **App:** PRO_BILLING flag (`VITE_PRO_BILLING=true` or localStorage `apex.proBilling` = `1`), off by default. With it
  on: Settings "Apex Pro" row (instead of the old Membership row) and a "Get Apex Pro" button on the scan-limit screen
  open the paywall. RevenueCat only in the Android app with a key; elsewhere a mock offering labelled "Test prices" that
  refuses to buy (no mock purchases). Pro shown from the user's own `apex_entitlements` row; after a purchase the sheet
  waits for the server (the cap follows the server), "being confirmed" if the webhook is late.
- **No paywall mockup** in the design pack: built from the Share sheet's measures (Sheet primitive, Barlow Condensed
  22 px title, hairline rows, accent). Benefits list only what exists: 30 scans a day (free 10). Badges, accent themes,
  custom title not built today (not listed).
- **Found and fixed in testing:** the paywall host inside App's tree opened **behind** Settings (an ancestor's stacking
  context); it is now portalled to `<body>`.
- **Do not switch PRO_BILLING on in a release before window 3** (`proposals/PROTECTED_WINDOW_3.md`): until then the
  phone's own gate still stops a Pro user at 10 while the server allows 30.

### D29 Creator attribution (C4 / C5; owner: "if time allows", 2026-11-22)
- **Server decides everything** (`attach_referral(raw_referrer, code)`, security definer, signed-in only): it parses
  the referrer itself (the app's parse is display-only), matches `utm_campaign` to an active creator's code or handle
  (without "@"), first attribution wins, never overwrites, refused once the account has any purchase event (sandbox
  included), self-referral blocked, unknown / organic → nothing stored so a code can still be entered, 20 calls a day
  per account (code guessing). Returns only the creator's public handle. `creators` stays unreadable to users.
- **App:** `src/features/pro/referral.ts` reads the Play referrer once through a local plugin, stores it on the phone,
  sends it once per account at sign-in; the Creator Code field is on the paywall (C2). Not built: the onboarding field
  (old onboarding screen; a later item) and the Android plugin itself.
- **Android plugin = proposal** (`proposals/ANDROID_INSTALL_REFERRER.md`): Java (matches `ApexCameraPlugin.java`; no
  Kotlin set up), one Gradle line, one new file, one `registerPlugin` line in `MainActivity`, which is not in this
  repo. Waits for the owner's OK (brief: ask before touching `android/`). Until then the app reads nothing and marks
  nothing as read, so the first build with the plugin still reads the referrer (Play keeps it for 90 days).
- **Payout report (C7) not built** today; the data it needs is stored (eligible referral, creator snapshot on each paid
  event and refund, sandbox flag, local price and currency).

### D30 L1 account deletion and L6 private profile columns (owner: "Start L1 + L6", 2026-11-22)
- **L1 endpoint** (`src/api/account/delete.ts` + hand-written bundle `api/account/delete.js`; not protected): files
  first (every file under `social-media/<user id>/`, folders walked, paged, batches of 100, re-listed to prove empty;
  refuses any prefix that is not a uuid), then `delete_user_account()` with the user's session, then verify (no
  profile; sign-in account gone, deleted with the service role if the function left it). 200 only when all of that
  holds; 500 with a step code otherwise; 503 without the service key (never a false "removed"). Files first so a
  failure leaves an account the user can delete again. CORS + OPTIONS added: the app's cross-origin call (with an
  Authorization header) was preflighted and refused before, so it never ran.
- **Settings** asks the endpoint itself (`accountDeletion.ts`) and only then calls the store's `deleteAccount` (phone
  cleanup, sign-out); a failure keeps the user signed in with a message. The confirm text now says what is deleted.
- **L6 needs the protected store** (it reads its own coins / last scan / sign-in with a plain select). Two
  migrations: `get_my_profile()` (own row, security definer; safe now, required before the window 3 build) and the
  column grants (every column except a private list; computed from the live table). The store change is two reads in
  `initializeSession`, added to window 3 (same file as the XP fix). Step 2 waits until old builds are gone, or they
  stop finding their own profile. `userService.ts` (not protected) no longer uses `select('*')` on other users'
  profiles and no longer maps their coins / position / email.
- **Not done:** the delete endpoint's live Storage behaviour (offline fake only); the 13 sign-in accounts without a
  profile (owner, Auth dashboard).

### D31 Protected-change window 3 applied (owner: "guard lifted", 2026-11-22; `proposals/PROTECTED_WINDOW_3.md`)
- `src/store/useApexStore.ts` only (hook checked: it alone was allowed): the +10 % XP for `isPremium` removed; the two
  own-profile reads in `initializeSession` go through `rpc('get_my_profile').select(…)`. 2 insertions, 9 deletions
  (the proposal estimated 4 insertions; the `.select(…)` lines stayed as context). Guard put back right after.
- Not protected: `proStatus.ts` owns `isPremium` (= server Pro for the signed-in account; false for guests, expired,
  before the first answer; a hand-set value is put back); `mockPremiumReset.ts` removed (and its call in `App.tsx`).
- **Release order:** `2026-11-22_get_my_profile.sql` must be applied before this build ships (without it the store
  finds no own profile). `PRO_BILLING` may now go on once RevenueCat and the Play products exist.
- Tests: e2e "apex pro" (server Pro → isPremium, hand-set values corrected), "scan record path" step 4 (a Pro user
  earns the same XP for the same scan), "no mock purchases" unchanged; scanner suite 12/15.
- `.gitignore` was changed by the owner's `vercel link` (`.vercel` added); left for the owner to commit.

### D32 Android sync for the internal-testing build re-protected (owner, 2026-11-22)
The owner ran `npm run build` + `npx cap sync android` after window 3 and asked for the re-protect. Checked first: the
bundle is newer than window 3 and contains it, carries the Play RevenueCat key (`goog_`, a public SDK key), and no
service key, webhook secret, Vercel token, keystore or AAB. Commits `07c2686` (Android files, `--no-verify`), `d63236b`
(746 checksums, BASE_COMMIT), then GUARD_COMMIT. The install-referrer plugin is not in this build.

### D33 New UI on in the release build; building from Downloads\Apex-main (owner, 2026-11-23/24)
- The first 1.0.7 bundle had `VITE_NEW_UI` unset (old Settings / notifications / streak). The owner set
  `VITE_NEW_UI=true` in `.env.local`, rebuilt and synced; re-protected (`e29dbc4`, `f511aa2`, GUARD_COMMIT).
- This repo holds only part of the Android project, so release bundles are built in `Downloads\Apex-main\Apex-main`
  (the shell 1.0.6 shipped from; camera plugin and app Gradle identical apart from the version) with
  `prepare-release-1.0.7.ps1`, which copies this repo's synced web bundle, points the native plugins at this repo's
  `node_modules`, and adds 1 to the version on each run.
- **Found:** `apex-release-v11.aab` (1.0.10) contained Apex-main's OLD web code (no window 3, no RevenueCat): a
  `npx cap sync` inside Apex-main overwrote the copied bundle. Rule: never run `cap sync` in Apex-main; run the
  prepare script right before building; check the bundle before uploading.
- "Scanner under maintenance" on device = Vercel kill switch (`VISION_SCANNING_ENABLED` / `CLOUDFLARE_SCANNING_ENABLED`
  = false), not app code.

### D34 Google sign-in project fix; Apex Pro entry on Home (owner, 2026-11-24)
- Google sign-in on Play builds answered "cancelled": the Android OAuth clients were in another Cloud project than the
  app's Web client. Owner moved them and created a new Web client (`911926116096-…`); the app's default
  (`googleAuthService.ts`) and `capacitor.config.ts` (owner's edit, deny-listed for Claude) use it. Supabase's Google
  provider must carry the new Web client ID and secret (owner).
- Home gets an "Apex Pro · 30 scans a day instead of 10" row under the level panel (owner's request; not in the design
  pack), styled like the level panel with the Pro accent, shown only while `PRO_BILLING` is on and the server does
  not say Pro. Home typography (F01, item 8c) still waits for the next session.

### D35 Release builds can no longer ship old code (owner: "fix this problem", 2026-11-26)
- Cause found: on 24 Nov 14:57 `npm run build` + a Capacitor sync ran inside `Downloads\Apex-main` (its `dist` matches
  the overwritten files byte for byte), which put that folder's OLD app and plugin wiring back; two bundles shipped
  the old UI that way.
- Fix (in Apex-main's Android shell, backups in `_apex_backup_2026-11-26`): `settings.gradle` reads the native plugin
  list from `C:\Dev\apex-new\android\capacitor.settings.gradle` (paths into apex-new's `node_modules`);
  `apex-release-guard.gradle` (applied from the root `build.gradle`) runs before every `:app` build: it fails with a
  "run npm run build / npx cap sync android in C:\Dev\apex-new" message when apex-new's build is missing, unsynced, or
  older than any file in `src/`, then copies apex-new's synced web app over Apex-main's, and adds apex-new's plugin
  dependencies to `:app`. Verified with Gradle (jbr-21): plugins incl. RevenueCat from apex-new, copy done, bundle =
  the checked 1.0.14 bundle. The prepare script is now only needed for the version number.
- Google site-verification file (owner) committed in `public/` and the Android copy; re-protected (747 files).

### D36 Friends' scans on the Map; legal pages v2.0 (owner, 2026-11-26)
- Map: your own scans already appear (positions reload 2 s after the garage grows). New: accepted friends' cards from
  the last 30 days (max 300) with a public point are loaded from `garage` (no photo column; the full row loads when a
  card is tapped) and drawn like other spots, with "@friend · approx. area". Friends see the same approximate,
  delayed point as everyone; Hidden spots never appear. Reloaded every 2 minutes while the map is open.
  Also fixed: the map's selected-pin panel and old "Found nearby" list rendered `<img src="">` for cards without a
  photo. e2e "map (D36)".
- `public/privacy.html`, `terms.html` v2.0 and `account-deletion.html` rewritten from the Part B drafts with the
  owner's facts; the deletion page's web form was fake and is now a real e-mail request. A lawyer's review is still
  recommended (governing law left out on purpose).

### D44 Protected-change window 5: the AI guess needs two models to agree (owner: "guard lifted", 2026-11-27; `proposals/PROTECTED_WINDOW_5.md`)
(D37–D43 are recorded in PROGRESS.md only.)
- **Agreement rule:** the window-4 "AI guess" is shown only when Llama 4 Scout, asked separately, names the same make and model. Otherwise the result is make-only, as before window 4 (owner's choice over "show it marked unsure" and "log only").
- **Scout fails:** an error, a timeout (at most 10 s, within a 30 s request budget) or missing credentials counts as no agreement (owner's choice).
- **Cost:** only scans on the guess path make the extra call, about 40–50 neurons each.
- **Kill switch:** `AI_GUESS_ENABLED=false` turns the guess path off.
- **Not changed:** `ScannerModal.tsx` (lifted, not needed) and `aiVisionService.ts` (protected).

### D45 Recognition phase 1 is measurement only (owner: "approved in principle", 2026-11-27)
- **Approved now:** read-only audit, offline benchmark harnesses, offline tests, dataset and licence lists, reproducible manifests.
- **Each needs its own approval:** every photo or dataset download, every live inference run (format check, pilot, screening, finalists, held-out), protected scanner changes, deployment.
- **Agreement between models is a signal, never proof;** correctness given agreement and given disagreement is always reported.
- **Provider-only and end-to-end results are reported separately.** The end-to-end harness runs the unmodified production handler with external services stubbed.
- **Splits are by vehicle identity** with a fixed seed; the held-out set runs once, at the end.
- **The free neuron pool is shared with users:** each night's cap = 10,000 − today's use − reserve (1.5 × the 7-day peak, at least 3,000).

### D46 Window 6 overnight: measured, not applied (2026-11-28; evidence in docs/ui-migration/recognition/)
- **No live run.** The pre-authorisation needed a reliable neuron-usage reading; it is only available in the dashboard.
- **No protected edit.** Lifting the guard would mean loosening Claude's own permission rules. The patch is ready for the owner.
- **Agreement gate kept.** Showing the raw answer whenever it is uncontradicted would raise wrong-but-confident on dev from 1 to 8, and Llama's confidence does not separate right from wrong (0.8-0.9 for both).
- **V6 "on" is NO-GO by the gate.** Held-out make-only 6 -> 6. Recommended flag: shadow, which is byte-identical for users and logs raw vs final for every real scan.
- **catalogue_candidate_id is a family-level hint only** ("Porsche 911" maps to porsche-911-carrera for a GT3 RS); never use it to attach specs.

### D47 Card photos: fixed at the root in the store (owner: "Root fix, lift guard", 2026-11-28)
- **Where:** the root cause is in the protected `useApexStore.ts`. Owner chose a guard lift for that file only over a display workaround.
- **Server unchanged:** no data migration is needed. Photos are intact on the server and the phone; only the saved address was wrong.
- **Rule from now on:** card photos are saved only as `data:` (moved to IndexedDB) or `indexeddb://<id>`; a `blob:` address is never saved or uploaded.

### D48 "Wrong car?" corrections: display only, AI identity counts (owner, 2026-11-28)
- **Storage:**
  - a correction is stored beside the card (`card_identity`) and never overwrites `garage.make/model`;
  - so badges, quests, leaderboards and hunts keep counting the AI identity (owner: "Count AI identity");
  - rarity, XP, coins and value never change.
- **Card reward lock (owner: "Yes, lock those columns"):** the app can't change a card's make, model, rarity or XP after it exists.
  - Silent, like the profile guard: an old app's upsert keeps working, and the forbidden value just doesn't stick.
  - Server functions are not limited.
- **The only writer** is `/api/cards/correct` → `apex_card_correction` (service role), behind `CARD_CORRECTIONS`.
- **Visibility:** a corrected name is visible exactly where the card is (moderation-hidden, private and teen cards included).
- **Reporting an "Other" name** uses the existing report on the card (`spot`); hiding the card hides the name.
- **Opt-in photo:** a path in the private bucket `correction-photos`. Not offered to anyone until there is age data: `apex_is_adult()` returns false, and the app hides the box.
- **Retention:** rows and photos go after 12 months, and with the account.
- **Picker:** generated from `tier1Registry.json` (verified, sourced records only). Anything else is "Other" → "Specs unavailable".

### D49 Plain light redesign overrides the design pack's look (owner's redesign document, 2026-11-29; plan `redesign/PLAN.md`)
- **What changes (overrides CLAUDE.md rules 1 and 8 for these points):**
  - light mode by default, with dark as a switch in Settings;
  - solid white or black backgrounds; black and white as the main colours, yellow `#ffd23f` only for small highlights;
  - no glow, sparkle, blur or gradient;
  - one font, **Manrope**, with no italic serif;
  - Home without the yellow circle, with bigger text and fewer boxes, and a carousel that doesn't lag;
  - the scan overlay without "Target locked", "3/5", part tags or arrows;
  - a solid camera button;
  - cards are sample A ("Photo on top", `redesign/card-samples.html`), about 12% smaller.
- **What stays:** the design pack is still the spec for layout and flows where the document says nothing.
- **Phasing:** light mode arrives screen by screen. Screens not yet converted are listed in PROGRESS.
- **Protected screens** (`ScannerModal`, `AiControlCenterModal`) are not restyled without separate approval.

### D50 Update 1 database foundations (owner, 2026-12-06; branch `update1/db-foundations` from `8646214`)
- **Keep RevenueCat.** No separate entitlements table and no Play webhook: `apex_entitlements` gets status / plan /
  base_plan_id / offer_id / purchase_token / trial_ends_at / current_period_ends_at / auto_renewing / source, written by
  `apex_apply_revenuecat_event`. `is_pro(uid)` = active / in_trial / grace and not run out; `apex_pro_active()` uses it.
  Product `apex_pro`, base plan `monthly`, offer `trial-7d`, $8.99 / month (owner's second message; the first said $7.99).
- **Rank Points:** first held (live `economy_ledger_currency_type_check` allowed only `xp` / `coins`; owner rule: ask
  first). Owner then approved widening it ("Yes, write it", 2026-12-06): separate migration `2026-12-06_rank_points.sql`
  adds `rank_points` to the constraint, nullable `idempotency_key` + partial unique index on (user, currency, key), and
  `award_rank_points` (service role / security-definer functions only; ledger sum is the balance; updates the cached
  profile rank in the same transaction). Seasons and ladder (placeholder thresholds, TODO-tune) built; no season reset yet.
- **Reports and blocks:** keep the 11 reason codes, statuses and the spot target; reports stay admin-only. **No reason
  mapping** (owner, second message 2026-12-06): the report sheet shows the 11 reasons directly (`REPORT_REASONS` in
  `src/features/moderation/moderationData.ts`); note for the report UI task. Block gaps closed: profiles, follows,
  friend requests, conversation list.
- **Scan limits in `consume_scan_quota`** (protected window for this one function only; limit logic only; no signature
  change): Free 5 / day, Pro 20 / day + 300 / calendar month, smaller of env cap and tier setting. `record_car_scan`
  untouched, no device id. Monthly refusal has its own code **`USER_MONTHLY_LIMIT_EXCEEDED`** (owner, second message);
  `/api/analyze` gets the message "monthly scan limit of N scans. Limit resets on the 1st." in **protected window 7**,
  granted for that error-code / message mapping only (`proposals/PROTECTED_WINDOW_7.md`). Not counting failed /
  uncertain scans is deferred to the scanner phase.
- **Production timing** (owner, second message): every Update 1 file except `scan_tiers` can be applied whenever the
  owner approves; `scan_tiers` waits for the Update 1 app release (it drops Free to 5 / day) and needs the window 7
  analyze build on Vercel first. Plan: `db/APPLY_PLAN_production_2026-12.md` (also B-5 and L6 `profile_columns`).
- **Rank Points rollback deletes the `rank_points` ledger rows:** accepted by the owner.
- **Private profile stats** (level / XP / spots / rarest find): TODO for the Profile tab task: the app switches to
  `get_public_profile()`, then a column-privilege migration locks them. Not now.
- **Profile:** `complete_onboarding()` / `save_profile_settings()`; interests, spotting_frequency,
  onboarding_completed_at private (table `profile_private`). **Changed from the owner's wording:** visibility is a new
  `profile_visibility` column, not `default_privacy_level`, which is the per-card photo privacy that the store sets to
  `no_hunt_private` when hunts are off (reuse would make those users private). Flagged for the owner to confirm.
- **Testing:** PGlite with live-shaped stubs (`test-update1-foundations-sql.mjs`), no CLI / Docker. Types hand-written
  for new / changed parts only (`src/types/dbUpdate1.ts`). Nothing applied to production.

### D51 RevenueCat entitlement id is `apex_pro`, not `pro` (owner, 2026-12-10)
- Replaces "entitlement `pro`" in D28. RevenueCat: entitlement `apex_pro`; offering `default` with Monthly =
  `apex_pro_monthly:monthly` and Annual = `apex_pro_annual:annual`, free trial on annual only. (D50's "product
  `apex_pro`, base plan `monthly`" was test-fixture wording; the real Play ids are the two above.)
- One constant: `PRO_ENTITLEMENT_ID` in `src/features/pro/proEntitlement.ts`. `billing.ts` checks it after purchase and
  restore. The unused `PRO_PRODUCTS` is removed: products come only from the offering.
- Server: Pro is decided only in `apex_apply_revenuecat_event()`. The webhook forwards events unchanged. New migration
  `2026-12-10_revenuecat_entitlement_id.sql` changes the one live literal (`'pro'` → `'apex_pro'`); Update 1's
  `entitlement_status.sql` and its rollback use `apex_pro` too. SQL cannot import the constant, so
  `test-revenuecat-entitlement-sql.mjs` fails if any SQL copy disagrees with it.
- `proStatus.ts` and the paywall never check the entitlement id: they read the server's `apex_entitlements`
  (`is_pro`, `pro_expires_at`) and the purchase outcome. No change there.
- Historical files stay as applied: `2026-11-22_apex_pro.sql` (and `test-apex-pro-sql.mjs`,
  `test-creator-attribution-sql.mjs`, which test that file alone) keep `pro`; the 2026-12-10 migration is the change
  on top. Not applied to production; must be live before purchases are switched on.

### D52 UI refresh scope, Profile direction, photo licences (owner, 2026-12-10; review page `redesign/refresh/index.html`)
- **Scope:** level 1 (new Update 1 screens as the showcase, D49 kept) ships with Update 1. Level 2 (tokens, cleanup) only
  if ahead, else 1.1. Level 3 (real refresh) is Update 2. Plan doc section "UI refresh scope".
- **Profile in Update 1:** Direction A's rank plate (hexagon badge with tier chevrons, large rank-points number, ladder
  bar, stats without boxes) plus Direction B's cover (the user's rarest card photo across the top). Black and white.
- **Rank colours (Direction C) move to Update 2**, together with a D49 amendment (rank colours in the badge, ladder and
  rank bar only) and one rarity palette replacing today's three (D49 dots, `src/ui/tokens.ts` `rarity`, `RARITY_CONFIG`).
- **Small fixes added to Update 1:**
  - Remove the Profile avatar glow (`profile.css` `.pf-glow` and its glow shadow).
  - Show Daily Spotlight once on Home.
  - The card view gets one close action.
  - Garage filter chips use the D49 rarity dots, not `RARITY_CONFIG`.
- **Photos in shipped screens:** only the owner's own photos, partner photos the owner provides, CC0 images, or users'
  own scans. No CC BY or CC BY-SA images (CarNET test set, Wikimedia) in the app. Docs and review pages may show them
  with credits.
- **Correction to DESIGN_INDEX (owner, same day):** only `f40_*.jpg` in `design-source/assets/` are the owner's own
  photos. `jesko_hero.jpg` / `jesko_wide.jpg` were downloaded and are NOT licensed: never in `src/` or any shipped
  screen. Onboarding photos sit behind one constant (`src/features/onboarding/photos.ts`): trial = `f40_hero`, plans =
  CC0 `lamborghini-huracan-01` until the owner supplies a photo, CC0 `porsche-911-04` as the backup.

### D53 Profile + ranks: how rank points are paid, thresholds, tab bar (owner, 2026-12-11; branch `update1/profile-ranks`)
- **Award path:** `sync_my_rank_points()` (migration `2026-12-12_rank_points_sync.sql`, guide
  `db/APPLY_rank_points_sync.md`). The app calls it; it reads the caller's own receipts and pays through
  `award_rank_points()`. No change to `record_car_scan` or anything else protected.
- **Points** (`rank_point_rules`): spot by server rarity 10 / 15 / 25 / 50 / 120 / 300 (`spot:<card id>`); first card
  of a make + model +20 once ever (`first_model:<slug>`); same make + model on one UTC day: the first 3 score, then 0
  (order: receipt time, card id).
- **Old spots count once.** Cards from before ranked scans (no receipt, written before
  `apex_settings.rank_legacy_before` = the first receipt) pay a flat 10 each, never their client-set rarity, at most 50
  per user (`legacy:<card id>`). The cut-off is Claude's reading of "minted before B-5 went live": B-5 itself still
  failed until the uuid fix, so the first receipt marks when ranked scans really began.
- **Thresholds** Rookie 0 / 100 / 250 … Apex 30,000 (table in the guide). **Tunable via `rank_definitions`; review
  after about 3 weeks of Season 1 data** with the read-only report in the guide.
- **Season 1 reset** is not built yet (backlog in PROGRESS: start by 10 Feb 2027, live before ~10 Mar 2027).
- **Tab bar:** three variants behind a dev switch for screenshots (Profile replaces Map; Profile replaces Feed; bar
  unchanged + avatar button top right on every screen). The owner picks one; the other two are removed.
- **Share:** system share sheet, text + Play Store link.

### D54 Navigation map (owner, 2026-12-11; branch `update1/profile-ranks`; replaces D53's tab-bar variants)
- **Tabs:** Home · Map · [Scan] · Garage · Profile. The Feed lives in Home; Ranks and Friends under Profile. Old
  jumps (Feed tab, Rank board, Friends, settings routes) redirect to the new places (`activeTab 'social'` shows Home).
- **Screen rules:** back top left; screen actions top right; details are bottom sheets except Scan, card detail and
  post detail; tabs keep their scroll; tapping the active tab scrolls to the top.
- **Home:** For you = newest posts from everyone, **not personalised** yet. Friends = accepted friends' posts. The
  comments sheet reuses the old `CommentsModal` data calls. The Scans card at 0 left opens the out-of-scans screen.
  The Apex Pro card is last, hidden for Pro users and only while buying is on.
- **Leaderboard tabs** in the map's order Friends / City / Country / Global (default still Global).
- **Settings:** Apex Pro · Privacy · Notifications · App · Help & legal · Account · Admin (admins only). Coins stay
  hidden while monetisation hides them. The Notifications row cannot open the phone's settings page (no plugin for
  it); once denied it shows the path in words. Help centre URL in one constant (`LEGAL_LINKS.help`).
- **Reveal (owner answer A):** Add to Garage stays the primary button; Post to feed / Share story / Wrong car? / Scan
  again under it; an unsaved new card asks "Save this card to your Garage?" (Save / Discard) on close, Scan again or
  back. Done in `DiscoveryReveal.tsx` only (ScannerModal unchanged). "Save on reveal (auto-mint every identified
  car)" is in the scanner-rebuild backlog.
- **Share story (answer A):** 9:16 image with html2canvas (no export code was left to reuse): own photo, card frame,
  name, rarity, @handle, APEX, "Get Apex on Google Play" + the short link **apexcars.app instead of a QR** (no QR
  library in the project; adding one is a separate choice). Never location or zone. Android via
  `@capacitor/filesystem` + share sheet after the release sync; web share sheet / saved image until then.
- **Hunts (answer A):** the Map's "Hunts nearby" button and the Nearby sheet's Hunts chip show only while the Hunts
  flag is on; no "coming soon" anywhere.
- **Garage:** sort and the restore bin in the sliders sheet; cards in their 3-day delete window sit in "Recently
  deleted", not the grid. Favourites are a per-account list on the phone (`apex.favourites.v1.<uid>`), no tab until
  Update 2 (a server column then). Sets / Albums / Favourites tabs not shown. Card detail: Post opens the composer
  over the current screen with the car picked and its photo added.

### D55 Update 1 polish: get link and four motion moments (owner, 2026-12-13; branch `update1/polish` from `42ff6a5`)
- **Get link:** one constant `GET_APP_URL` = https://apexcars.app/get (`src/features/share/links.ts`), on the story
  image, in the story share text and in the Profile "share rank" (owner note 1). The owner sets the redirect (Android →
  Play Store, iOS → waitlist) before release.
- **Motion rules (all four):** D49 look (no glow, no gradient); transform + opacity only; the project's tokens
  (`motion.bezier.out`, `--ease-out`); framer-motion 12 values as full `transform` strings (its x / y / scale props
  only reach the compositor in 14.2); CSS keyframes for simple entrances; reduced motion = one short fade, no
  movement or delays (`useReducedMotion` per component, no global MotionConfig); nothing blocks a tap.
- **Card reveal** (`DiscoveryReveal.tsx` only, ScannerModal unchanged, both `addCardToGarage` calls unchanged): make
  100 ms, model 260 ms, rarity 420 ms, card lands at 640 ms (spring 0.5 s, bounce 0.15, from 16 px / 0.96) while the
  build-up text leaves; buttons follow at 760 / 800 ms. The card is mounted hidden under the build-up (the old one
  jumped ~90 px when the header left). Tap skips to the card. Rarity sound + light haptic once, on landing.
- **"+RP" and rank-up** (owner note 2): `RankMoment.tsx` replaces `RankToast`. "+N RP" = a compact card above the tab
  bar, no scrim, count-up and a bar to the next step, gone after 2.6 s / tap / swipe. A rank change = a bottom sheet
  (badge, "You're now Hunter II", points, See ladder / Done). The old `LevelUpModal` is mounted for the legacy UI only;
  in the new UI a level-up is a line in the same moment ("Level 12 reached"), so a scan gets one celebration.
- **Trial started** (`ProWelcome.tsx`): circle then tick, "Your free trial has started" / "Welcome to Apex Pro", fine
  print, what Pro includes (only perks the build delivers), Start scanning. After a purchase from the trial offer and
  the out-of-scans plans (full screen) and in the paywall sheet's success state; onboarding's notifications step gets a
  tick line. Never after a restore or a pending payment.
- **Home entering:** the Today cards (0/40/75/105/130 ms) and posts 1–3 (90/140/180 ms) stagger in once per app session
  only (Home opens many times a day): not on tab return, For you ↔ Friends, paging or refresh.
- **Checks:** frame strips and mp4s per moment in `docs/ui-migration/visual-diff/polish/<moment>/`
  (`scripts/ui-migration/record-polish.mjs`, slow-motion page clock + timed screenshots, offline, grey placeholders).
  Frame rate in Chromium at 4× CPU throttle (rAF deltas); a real mid-range phone is the release device test.

### D56 Pre-release security migrations (owner: "write them", 2026-12-13; applied by the owner 2026-12-13, verified)
- From the read-only security audit of 2026-12-13 (location privacy A1, client-written cards B1, function grants B5).
  Three files in `db/migrations/2026-12-13_*`, each with a rollback; guide `db/APPLY_prerelease_security.md`; offline
  test `scripts/ui-migration/test-prerelease-security-sql.mjs` (PGlite, 65/65).
- **Location grid:** `apex_ring_point` keeps its name and returns the centre of a fixed ~1.5 km cell
  (`apex_grid_point`), so spots from one place cannot be averaged. Stored points recomputed. The app text
  ("0.8–2.5 km") and `privacy.html` must change in the build that ships it (copy drafted in the APPLY guide).
- **Garage insert guard:** a card the app inserts itself (fallback when `record_car_scan` did not run) is common,
  0 XP, dated within the last day; the reward lock also keeps `scanned_at`. `record_car_scan` and the protected store
  are unchanged.
- **Function grants:** anon loses 4 sign-in-only functions; 4 trigger / test functions leave the API; fixed
  `search_path` on 4 pure functions. Scan-path helpers left for a protected window.
- Also from the audit, not in these files: leaked-password protection (owner, dashboard); Play Integrity verification
  and the admin-key fallback (protected window); aggregates k-threshold, random upload names, npm audit (later).

### D57 CarNET-first recognition, Play Integrity monitor, admin key, local-rarity privacy (owner, 2026-12-13; window 9)
Owner: "Approved"; "guard lifted"; `--no-verify` approved for window 9 with 0a and 0b in the same pattern as window 8.
Proposal and exact edits: `proposals/PROTECTED_WINDOW_9.md`.

**CarNET-first in `/api/analyze`**, behind `CARNET_ENABLED` (default false; the owner turns it on after the accuracy
test).
- One photo per scan, the one the scanner already sends.
- CarNET only for app builds ≥ `CARNET_MIN_APP_BUILD` (33), read from `X-Apex-App-Build`. Web and older builds keep
  the pipeline.
- Answer rules:
  - CarNET answers only when its probability is ≥ `CARNET_MIN_PROBABILITY` (0.85, revisited after the test), the
    answer is not "Other", the generation starts in 1995 or later, and the generation is in the mapping table
    (`src/api/carnet/carnetMappingTable.ts`). Matching is on years, not names; generations the registry doesn't
    cover are left out.
  - One registry variant: that variant. Several: the pipeline's variant if it is one of them, else the generation
    alone (variant uncertain, no trim; the app shows it as uncertain, like today's `identified_model`).
  - Anything else, including quota, busy, timeout and errors, is today's pipeline. A scan never fails because of
    CarNET.
- Free-plan limits come from database RPCs (`2026-12-14_carnet_budget.sql`): `CARNET_DAILY_LIMIT` (100) per CarNET
  day (`CARNET_RESET_UTC_HOUR`), 1-per-1.1 s slots shared by all instances, `CARNET_MAX_WAIT_MS` (1500),
  `CARNET_TIMEOUT_MS` (2500, enforced even if the request ignores its abort).
- Per-scan path logged (`recognition_path`) and counted in `carnet_usage.by_path`.
- The response gains `recognition_source` and, on CarNET answers, `credit`; the reveal shows a tappable
  "Powered by CarNET" link.
- "Wrong car?" review: CarNET's answer per photo hash in `carnet_answers` (no user, photo or location; 180 days),
  plus a weekly query. It joins on the photo hash, so camera scans only.
- The key lives only in `CARNET_API_KEY` and the request header; never in the client, logs or responses (tested).

**0b Play Integrity**, monitor mode only (`INTEGRITY_MODE=monitor`, default off; there is no enforce mode).
- Local plugin package `native/play-integrity` (Standard API), so the protected Android folder is unchanged.
- The client sends `X-Apex-Integrity` (request hash bound to the photo, 600 ms cap).
- The server decodes it with a service account (`PLAY_INTEGRITY_SA_JSON`), scores it with the existing
  `evaluateIntegrityVerdict`, and counts the result in `integrity_events`. It never changes a response (1.5 s cap).

**0a admin route:** `ADMIN_API_KEY` only (32+ characters, else 503), `x-admin-key` only, constant-time comparison; no
service-role fallback.

**0c:** `vehicle_local_rarity_aggregates` is server-only (`2026-12-14_local_rarity_private.sql`).

**Bundle:** `api/analyze.js` is rebuilt with esbuild from `analyze.ts` only, instead of being hand-edited. The
decision-V6 block moves and 3 unused exports drop; `test-ai-guess` confirms source = bundle.

### D58 Release flags from committed files; sandbox Pro for named testers (owner, 2026-12-14)
Owner: "Make the new UI (and new nav) the default in release builds without relying on .env.local … Add a
build-time check that fails the build if the release config isn't the new UI." And: "Finish the billing diagnosis …
and fix it."

**Release flags**
- `isNewUiEnabled()` is on by default (the P12 cutover). It is off only with `VITE_NEW_UI=false`, or in a dev build
  with localStorage `apex.newUi = '0'`. The release bundle has no runtime switch back.
- The Android release flags are in the committed `config/release-android.json`: new UI, monetization and billing on,
  admin off, and RevenueCat's public `goog_` SDK key. No `.env*` file is committed (rule 3), and the protected
  `vite.config.ts` is unchanged.
- `npm run build:release` applies those flags to the process environment, which takes priority over `.env.local` and
  the shell. It then runs tsc, vite build, the bundle audit, and `scripts/check-release-config.mjs dist`.
- `check-release-config` reads the built files and fails unless all of these hold:
  - env new UI, monetization and billing are true, and admin is not true;
  - the key starts with `goog_`;
  - the Home · Map · Garage · Profile tab list is present;
  - there is no `apex.newUi` read.
- The release shell's `apex-release-guard.gradle` runs the same check on the synced copy for every task with
  "release" in its name. Test: `scripts/ui-migration/test-release-config.mjs` (4 builds).

**Billing**
- The 1.1.0 / 33 device-test failure was not a build fault:
  - key `goog_`;
  - real Play offering;
  - webhook OK;
  - `apex_pro` checked.
- All test purchases were SANDBOX and ignored by design (`revenuecat_sandbox_grants_pro = false`). The purchase was
  made in 1.0.21, which Play had installed.
- Fix: `2026-12-14_revenuecat_tester_sandbox.sql` (owner applies) adds one condition to
  `apex_apply_revenuecat_event`. Sandbox events also grant Pro for accounts in `revenuecat_sandbox_tester_ids`.
- The global switch stays off, and referrals are untouched. Empty the list before launch.

### D60 New accounts must not skip onboarding; one session load per sign-in (owner, 2026-12-15: "Yes, both fixes")
- Found on a Google sign-up (account `d168e77d`, 19:32 IST), from the Supabase request log:
  - The store gave up on the profile after 4 s. The request reached the server at 5 s.
  - "No answer" was taken as "no profile", and a username made from the email overwrote the server's `hunter_…`
    placeholder.
  - The onboarding's own second session load read that name as a returning user and marked onboarding finished.
  - Home opened ~50 s after sign-in, and the Pro trial offer opened over it. The test purchase came from that offer.
- Rules in `src/features/auth/sessionRules.ts`:
  - A profile counts as "existing" from progress (XP, level, spots), or from a chosen-looking name on an account
    older than a day.
  - A timeout or an error is not "no profile": wait up to 10 s more for the same request.
  - With no answer, create no profile and send no guessed name to the server.
- Onboarding loads the session only when sign-in hasn't already (`loadSessionOnce`). Supabase waits for the app's
  auth listener before sign-in returns, so the second load was pure delay.
- The store part is a protected edit: `docs/ui-migration/proposals/PROTECTED_D60_session.md`.
- Not explained yet: requests leaving the phone 5–12 s late. That needs a phone log of a fresh sign-up.

### D61 Pro shows up by itself after a purchase or restore (owner, 2026-12-16: "Fix and build 36")
- Before: after a purchase the app checked the server for 12 s (7.5 s on restore), then said "Payment done. It can
  take a minute…" and stopped checking until the app came back to the front.
- Now: one shared background check runs for ~2 minutes (`src/features/pro/proConfirm.ts`).
  - Checks at 0, 1.5, 3.5, 5.5, 8.5 and 11.5 s, then slower, ending by 120 s.
  - A new purchase or restore restarts the schedule; signing out or switching accounts stops it.
- The paywall shows "Confirming your plan…" for the whole check. Restore screens answer after 15 s; the check goes on.
- When the server turns Pro on, the Pro status updates and the scan count reloads, with no reopening.
- "Payment done…" now appears only after ~2 minutes without confirmation, and says Google Play is still confirming.
- The same day's test purchases were ignored for a different reason: the accounts used weren't on the sandbox tester
  list (D58). The owner updates the list.

### D62 Looks: animated profile banners and avatar decorations (owner, 2026-12-18: "Lock them in"; branch `looks/cosmetics`)
- **What:** 36 looks, all drawn in code (no photos; photo licence rule).
  - Free set (D49 line art): 9 avatar effects and 8 banners, each earned through a goal.
  - Pro set: 10 avatar decorations and 9 banners (retro cars, lit scenes, two cockpit views). Included with Apex Pro
    while subscribed; no new store products.
- **Pro set and D49:** the Pro set breaks D49 on purpose (colour, glow-like light, gradients), inside the banner and
  around the avatar only. The rest of the app stays D49.
- **Unlocks are checked on the server** (`claim_looks()`): spot count, best rarity, rank, friends, cities. Goals the
  server could not check were swapped for these. Rank goals unlock only once migration 4c (`rank_points_sync`) is applied.
- **Cover:** the user picks which car photo is the cover (default: the rarest find). With a banner equipped, tapping
  the cover flips between banner and photo, on your own and on public profiles. The caption shows on the photo side only.
- **Monetisation OFF** hides the Pro looks, the PRO tags and the Apex Pro button in the picker. A Pro look someone
  already wears keeps showing (and stays listed, so it can be taken off).
- **Motion budget:** only profiles animate (your own, public, and the picker preview). Feeds, rank and friends rows
  and picker tiles show the still pose. Reduced motion (OS or the app switch) shows the still pose everywhere. Only
  `transform` and `opacity` animate; off-screen looks pause (`usePauseOffscreen`). A look counts as one moving item.
- **Banner fit:** the art fits the cover's width, sits at the bottom and the strip above takes the colour at the art's
  top edge, so nothing at the sides is cut on a 390×265 cover.
- **Server:** `profiles.equipped_banner`, `equipped_avatar_fx`, `cover_card_id` get **no column grants** (a change from
  the plan): every read goes through `profile_looks(ids[])`, which applies Pro lapse, blocks and collection privacy.
  Writes only through `equip_look` / `set_profile_cover`.
- **Switch:** off until the owner applies `2026-12-18_looks.sql` (`db/APPLY_looks.md`): `VITE_LOOKS=true`, or
  localStorage `apex.looks=1` on a dev build. While off, no Looks request is made and nothing shows.
  On for release from 1.1.2 (owner, 2026-12-20, after applying the migration): `VITE_LOOKS: "true"` in
  `config/release-android.json`, and `check-release-config.mjs` refuses a release bundle without it.
- **Not settled:** recognisable car shapes in the Pro art (OQ-31), before release.

### D63 The empty feed: one link from posts to profiles (owner, 2026-12-20: "Write both fixes")
- **Cause:** since `2026-11-26_post_likes.sql` the server API sees two links from `posts` to `profiles`: the author
  (`posts.user_id`) and `post_likes`, whose primary key (post_id, user_id) points at both. The protected store's feed
  query reads `profiles ( … )` without naming a link, the API refuses it (PGRST201, "more than one relationship was
  found for 'posts' and 'profiles'") and the feed stays empty, in every app version. The paging (`feedPages.ts`)
  already named its link, but it only runs at the end of a list, so it never started on an empty one.
- **Server fix (helps every version, no update needed):** `2026-12-20_post_likes_author_link.sql` points
  `post_likes.user_id` at `auth.users (id)` instead of `profiles (id)`. Same ids, same cascade, same rules and
  trigger. Comments keep their link to profiles (the comment list reads authors through it; its key is its own id).
  Offline test: `node scripts/ui-migration/test-post-likes-link-sql.mjs`. The owner applies it; afterwards the console
  error "Error fetching feed posts: Could not embed…" is gone.
- **App fix (next version):** `feedSync.ts` reads the first page through the paging query (named link) when the list
  is still empty after the store's load, so a refused store query can no longer leave the feed blank.

### D64 Window 10: CarNET cards for cars outside the catalogue (owner answers R1–R6, 2026-12-20; proposal `proposals/PROTECTED_WINDOW_10.md`, called D59 there)
- **Rule (final):** model override (final, no bump) > the server's model rule if not common, + classic bump > make
  tier + classic bump > common. Classic bump +1 if the generation ended before 1995, +2 before 1975; a generation still
  built ("2018–") gets none. Legendary is the cap; mythic stays catalogue-only. An unknown make is common and goes on
  the weekly review view (`carnet_unmapped_weekly`).
- **Seeds:** `make_rarity_tiers` (Ferrari, Lamborghini, McLaren rare; Rolls-Royce epic; 113 makes) and
  `model_rarity_overrides` with optional year windows (Skyline GT-R 1989–2002, Supra 1993–2002, NSX 1990–2005, …).
  One spelling row added by Claude: Nissan "GT-R" 1989–2002 epic, so CarNET's "GT-R" naming hits the Skyline
  override. **Owner to confirm** (OQ-32); delete the row if not wanted.
- **Make check:** an outside answer is used only when the pipeline names the same make (aliases: Mercedes/Mercedes-AMG,
  VW, Rolls). The answer is stored by the server with the photo's hash (`carnet_record_outside`), and
  `record_car_scan` rates the card from that stored row: make, model and years come from the server, the phone only
  sends the hash and the make.
- **Switches:** `CARNET_OUTSIDE_ENABLED` stays off by default; `CARNET_OUTSIDE_MIN_APP_BUILD` default 39 (1.1.3);
  `CARNET_OUTSIDE_MIN_PROBABILITY` default 0.85 (R6), never lower.
- **App:** the card back says "CarNET · Not a catalogue card"; the reveal shows "generation · years" and the CarNET
  credit; with only the make known: "<Make> · model not in Apex yet".
- **Files:** `db/migrations/2026-12-21_carnet_outside.sql` (+ rollback, `db/APPLY_carnet_outside.md`), not applied.
  The migration stops with "nothing changed" if the live `derive_authoritative_rarity` disagrees with the approved table.
- **Protected edits (owner lifted the guard for the 3 files, 2026-12-21; 3-commit pattern):** `src/api/analyze.ts`
  (`mergeOutside` after the multi-variant merge), `src/services/aiVisionService.ts` (keeps recognition_source,
  generation, year_estimate, colour and `rarity` for not_in_catalogue, owner OK), `ScannerModal.tsx` (stage label
  CarNET vs AI guess; and a CarNET outside card shows the server's rarity instead of the phone's spec lookup, which
  falls back to rare). The `record_car_scan` change is inside the migration.
- **OQ-32 answered (owner, 2026-12-21):** keep the Nissan "GT-R" 1989–2002 → epic spelling row.
- **NSX after the first generation is common (owner, 2026-12-22):** the applied migration rated a 2016 NSX epic (the
  live server model rule, used outside the 1990–2005 override). Follow-up `2026-12-22_carnet_nsx_common.sql`: override
  Honda NSX 2006 onwards → common, final.
- **The recognition source is saved with the card (owner, 2026-12-21, before release):** `garage.recognition_source`
  (carnet / pipeline / ai_guess) and `garage.in_catalogue`, set only by `record_car_scan` from the server's own
  `carnet_answers` row (carnet: the confirmed outside row, or a catalogue row with the same canonical id). The app's
  own writes cannot set or change them (trigger `ab_apex_garage_source_lock`). The store drops both fields when it
  reloads cards and is protected, so `src/features/cards/cardSource.ts` (started in App.tsx) reads the cards outside
  the catalogue once per load and puts `identificationStatus` / `recognitionSource` back: the card back says
  "CarNET · Not a catalogue card" or "AI guess" after a restart. Added to the same migration (not yet applied).

### D65 Purchase funnel log and app version per account (owner request via the release session, 2026-12-21)
- **Table** `funnel_events` (user id from `auth.uid()`, step, source, plan, result, reason, app build, time). Steps:
  trial_seen, plans_seen, out_of_scans_seen, try_tapped, purchase_tapped, purchase_result, offering_loaded,
  offering_failed. Sources: onboarding, plans (the existing-user offer), out_of_scans, settings. Reason codes for
  offering_failed: no_current_offering, timeout, sdk_error, no_packages, not_signed_in, billing_disabled.
  No device id, IP, location, error text or prices. RLS on, no client reads; written only by `log_funnel_event`.
- **One row per user, step, result and reason an hour** (a change from "per step": a success after a cancel in the
  same hour is kept). The app also sends the same event at most once an hour per run.
- **When each is sent:** trial_seen / plans_seen once the screen shows its plans (not while loading or on the error
  state); try_tapped on the trial button ("Try for 0" on the trial and plans screens, "Start free trial" on the paywall sheet);
  purchase_tapped before the store sheet opens and purchase_result with the outcome kind (`purchase()`);
  offering_loaded (trial / no_trial for the annual plan) or offering_failed from `loadOffering()`, and again from
  onboarding when it skips the trial because the offering failed; out_of_scans_seen when a free user at 0 is offered
  Pro. The paywall sheet maps its source: scan_cap → out_of_scans, others → settings. `not_signed_in` is never sent by
  the app (a guest has no session); it stays in the list for a server-side use.
- **App version:** a table `app_versions` keyed by user id (build, version name, platform, last seen), not a profiles
  column, so it needs no grant changes on profiles and can be dropped alone. `report_app_version` (server user id) at
  most once a day per account unless the values change; the app calls it after sign-in (`proStatus.ts`), at most once
  a day. View `app_versions_active`: active users by version, last 7 and 28 days, labelled "1.1.3+ only".
- **Views:** `funnel_weekly` (with trials started from `subscription_events`, period_type TRIAL, sandbox apart),
  `funnel_offering_failures_weekly`. Rows older than 180 days are deleted daily (pg_cron if present, else
  `apex_funnel_purge()` by hand). Files: `db/migrations/2026-12-21_funnel_events.sql` (+ rollback,
  `db/APPLY_funnel_events.md`), not applied. The app logs nothing useful until it is applied (the RPC call fails
  quietly).

### D66 Haiku scanner with estimated specs (owner, 2026-12-22: "yea but dont spend any money yet"; branch `scan/haiku-specs`)
- **Who answers:** Claude Haiku 5.5 names the car. In the blind photo test it had the right model on 121 of 140 photos.
  Any failure or a reached limit falls back to today's scanner.
- **Specs:** catalogue numbers when the catalogue has the car. Otherwise Haiku 5.5 writes them too, once per car (owner: "use haiku only"),
  for one named engine version, saved in `outside_specs`. Unknown values stay blank. Always labelled as estimates.
- **Low confidence:** asks for another photo; no specs are bought.
- **Real cars only (owner, 2026-12-23):** the same request asks "Is this a real, full-size car photographed directly?"
  Screen, toy and poster are refused with the reason. "Unsure" counts as real. No extra request.
- **Money:** $0.50 a day and $25 in total by default, reserved in the database before each call. No record, no call.
- **Matching is strict** (`catalogueMatch.ts`): equal model words and fitting years. The registry's own lookup gave a
  1993 Supra the 2020 one, and its aliases gave a plain M4 the M4 CSL.
- **Rarity** of cars outside the catalogue: the window 10 rule (`apex_outside_rarity`).
- **Not used:** CarNET (stays as it is, off). No other Claude model, and no `fallbacks`: a declined request only means blank
  specs, and a second model could cost more than was reserved.

### D67 Street look on Home, animation switches (owner, 2026-12-28: "Home build is approved"; branch `ui/street-home` from 75602d4)
- **Home only** gets the look of apexcars.app: honey street by day, dark by night, Barlow Condensed words, tier-coloured
  posts, tier-shaped cards. This replaces the look of D49, D54 and D55 on Home. The order, boxes, sheets and actions stay.
  Map, Garage, Profile and the scanner are unchanged until the owner says so.
- **Tabs:** All, Friends, Cards, Photos (tap or swipe). Same server queries. **A posted picture stays a picture, also with
  a tagged car; the card shows only when the person posts the card** (owner, 2026-12-28): "Post to feed" after a scan, or
  "Post" on a card in the Garage. The Garage post is told apart by its upload name (`card.*`, `CARD_PHOTO` in
  `feedKinds.ts`); a picked picture with that name is renamed. No database change.
- **Streak box:** a tap on the unclaimed box claims at once (`claimDailyStreak`); after that it opens the streak sheet.
- **Specs** are the card's own; a missing one is left out (the old feed showed made-up defaults).
- **Photo inside the shaped card**, no cut-out car: scans have no cut-out. A later job.
- **Animation switches** (Settings › App › Animations): a main switch, moving cars (Auto / On / Off) and eight kinds.
  Kept on the phone (`apex.motion`), `src/ui/motionPref.ts`, `<html data-motion-off>`. The phone's own "reduce motion"
  always wins. New screens add their animations to these switches. Not covered: the scanner (protected) and the
  onboarding screens.
- **One-time tip:** after onboarding for new users, the first Settings visit for the others.
- **No spinners** on Home, shared buttons and quest rows: skeletons and a shimmer. Left as they are: Map, onboarding, scanner.

### D68 Street look on Profile, Leaderboard, Garage, card, Settings and the scan (owner, 2026-12-28: "make all the screens that we planned now"; branch `ui/street-home` from 1d7f3ca)
- **Same format, new look** (owner's rule): order, buttons, rows and flows stay. The map, the live camera view, onboarding
  and the pages under Profile (All stats, Edit profile, ladder, friends, looks, inbox, search) stay plain (D49).
- One skin, `src/ui/street.css`: `street` (honey by day, dark blue by night), `street-night` (always night: Leaderboard),
  `street-tier` (the rarity's colour: card page, New find).
- **Profile:** the cover is the real scanned photo. The rank bar is a road; the car drives once from the last seen rank
  points to the new ones (`RankRoad.tsx`).
- **Leaderboard:** places 1 to 3 are cars in a night race (`RankRace.tsx`), the list starts at 4. Our own model cars.
- **Card:** each rarity has its own shape. The card page no longer invents missing specs (it showed 525 hp, 296 km/h,
  1450 kg and others); it says "Not known".
- **Scan:** painted words over the frozen photo follow the scanner's real stage; the photo then folds into the card
  (`foldToCard.ts`). No outline around the car: that needs a real cut-out. Protected scanner files unchanged.
- **Switch:** "Scan and new find" joins the Animations page; the road and the race belong to "Moving cars".

### D69 Street look on the pages inside Profile (owner, 2026-12-28: "Build them all"; branch `ui/street-home` from 91d8ff6)
- **Same format, new look** (D68's rule) on Ranks, All stats, Badges, Edit profile with the driver titles, Photo / name /
  bio, Profile looks, Friends, Requests, Search, Messages, Chat and its menu, Post, Comments and the report window.
- **Still plain (D49):** the map (its report window too: `ModerationModal` is street only with `look="street"`), the
  scanner, onboarding, the share sheet and the composer.
- **Ranks:** your own step is a strip of road with the car parked on it (`RankCar`, shared with the Profile's road).
- **All stats:** each rarity shows the shape of its card. **Badges:** an unlocked badge is a medal in its metal.
- **Post** shows Home's big post (`StreetPost`), so a posted picture stays a picture here too (D67). A long card caption is
  written out under it. `FeedScrollList` is now only used by the old feed.
- **Fixed on the way:** the badges medal filter did nothing until another filter changed; Android back on the badges and
  "Photo, name and bio" windows now closes the window first; reporting a comment gave a duplicate-key error.

### D70 Street look on the share sheet and the new post screen (owner, 2026-12-28: "Build both"; branch `ui/street-home` from 260a415)
- **Same format, new look** (D68's rule): the share sheet with its friend list, and the composer with its car picker, blur
  editor and "Discard this post?" window. Order, wording, controls and data are unchanged.
- The tagged car is shown as a small card in its rarity's shape and metal frame (`tierVars`), like the Garage.
- The blur editor stays dark in both themes. Its title now clears the status bar and the photo no longer covers the count.
- **Still plain (D49):** the map, the live camera view and onboarding (all three changed by D71).

### D71 Home a bit smaller; street look on sign-in, onboarding, map controls, notifications, camera buttons (owner, 2026-12-29; branch `ui/street-home` from 3150e82)
- **Same format, new look** (D68's rule). Order, wording and buttons are unchanged.
- **Home:** text, boxes and posts about 10% smaller; every button stays at least 44 px. The tab bar's scan button and
  labels are a little smaller on every tab.
- **Profile, Garage and Home** end above the tab bar on phones with a system bar at the bottom (the page now adds the
  phone's bottom inset; before, "Posts" was hidden).
- **Map:** the controls, sheets, search, report window and tab bar are street. The map itself and its pins stay as they were.
- **Notifications:** one box per entry; an unread one is yellow with a dot.
- **Camera view (`HunterOverlay`, not protected):** "Live Viewfinder" is centred under the "scans left today" pill of the
  protected `ScannerModal`; flash and flip stand one under the other so narrow phones have room; yellow shutter ring.
- **Sign-in and onboarding:** all steps, plus the screens that share their styles (trial offer, out of scans, email link).
- **Fixed on the way:** with no theme chosen in Settings, a street screen went back to light right after the phone switched
  to dark (`useStreetGround` restored the saved theme instead of the one in use).
- **Still plain (D49):** the "Please update Apex" screen, the "scans left today" pill and the other protected scanner screens.

### D72 Launch card discounts in the app (owner, 2026-12-29: "okay plan approved. do it."; branch `ui/street-home` from fef3708; plan `PLAN_launch_discount.md`)
- **The server decides the discount** (`my_launch_claim`, `redeem_launch_code`); the app only asks Google Play for that card's
  offer (`launch-15`, `-25`, `-40` on the annual base plan). Prices come only from the offer, in the user's currency.
- **Never the full price by surprise:** a missing offer, a changed price or another account is refused before the store opens.
  When the offer can't be loaded the screen says so, and Annual waits for "Try again" or "Buy at full price". If the card
  itself could not be checked, the screen says so but does not block, because most people have no card.
- **A launch offer never becomes the plain price:** if its `rc-ignore-offer` tag is forgotten in Play, people without a card
  get the normal trial offer or the base plan.
- **Where:** the paywall sheet, the trial and plans screens (onboarding, trial offer, out of scans), the welcome text, and
  "Redeem launch code" in Settings > Apex Pro. Nothing shows while Pro is off, and nobody without a card sees a new price.
- **Cheat check:** `queries/launch_discount_check.sql`, run by the owner. It cancels nobody. Which RevenueCat field names a
  Play offer must be confirmed with the first test purchase.

### Owner to-dos carried forward (2026-11-13)
- **Font licences:** the owner adds the SIL OFL licence files for the 4 fonts before the release (D-P1-3). Keep on the to-do list.
- **B-8 (location privacy not saved):** passed to the cofounder by the owner; stays logged in OPEN_QUESTIONS.
- **Push notifications (later backend task, owner and cofounder; D6, 2026-11-14):** (1) a sender (server or Supabase function) and when it sends (hunt started nearby, likes, comments, new followers, mentions); (2) the payload format, for example `{ kind: 'hunt' | 'community', id }`; (3) the app side: register the device token, receive the push, and open the drawer (`setNotificationModalOpen(true)`) on the matching tab and entry. Not part of the UI migration.

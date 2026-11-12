CHANGE CONTROL RULE: Work on a separate Git branch. Record the current commit hash before making changes. Identify and protect all Scanner AI files. After implementation, compare the Git diff against the protected file list. If any protected file has changed, revert those changes. Do not merge or release until all scanner regression tests pass.

---

# APEX — UI FIX BRIEF (cofounder's build vs. the approved design)

Use this brief **together with** `APEX_UI_REPLACEMENT_PROMPT.md` and the design pack at `docs/ui-migration/design-source/`. Those two documents are the rules; this brief is a list of concrete defects found in the current build (Home, Garage, Feed, Map and related screens) and what "fixed" means for each.

## 0. HOW TO WORK
1. **Plan mode first.** Read both documents and the design pack, inspect the code, then give a plan per issue before editing.
2. **Branch.** Create `ui/fix-pass-1` from the current UI branch (not from `main`). Record the base hash. Scanner AI files are protected exactly as in the main prompt (section 2 there). Do not touch them.
3. **One issue at a time.** For each ID below: reproduce it, capture a **before** screenshot (390×844), fix it, capture an **after** screenshot next to the matching reference PNG, list remaining deviations in `docs/ui-migration/visual-diff/<screen>.md`, and add or update a test. Do not batch issues into one giant commit. Stage explicit paths; never `git add -A`.
4. **No redesign.** Match the design pack exactly. Where the pack has **no mockup** (marked **NO MOCKUP** below), build from the text spec in this brief using the design tokens, and record every decision in `DECISIONS.md`. The owner will supply mockups for these later; make them easy to restyle by keeping all values in tokens.
5. **Honest data.** Never invent data to fill a screen. Missing values show "Unavailable". Counts, quests, history and specs come from real sources.
6. **Evidence.** Do not say something is fixed unless you reproduced the bug before and show the after result (screenshot, trace, test output). List anything you could not verify under "Not verified".
7. **Performance measurements are required** for the lag issues (F07, F11, F14): record before/after numbers (see F14).
8. The owner used the word "vulnerabilities" for these defects. They are UI/UX/performance defects. If you notice a real **security** problem while working (for example an unvalidated share URL, an exposed ID, missing authorization on an action), write it in `docs/ui-migration/SECURITY_NOTES.md` and tell the owner; do not silently change security behavior.

---

## 1. ISSUE LIST

### F01 — Home typography is too big and too bold (HIGH)
**Symptom.** Headings and numbers on Home look oversized and heavy compared to the design.
**Required.** Replace every Home text style with this scale (390 px reference; scale fluidly). Nothing on Home exceeds **32 px**. No weight above **600** (the only 700 is the outlined logo wordmark, which is an image). No wide/extended display fonts anywhere.

| Element | Font | Size / weight |
|---|---|---|
| Header wordmark `APEX` | Barlow | 13 px / 600, letter-spacing `.42em` |
| City tag | Barlow caps | 9 px, `.2em`, muted |
| Streak pill label | Barlow | 12 px / 600 |
| Cockpit title (e.g. APEX HUNTER) | Barlow Condensed, uppercase | 19 px / 600 |
| Cockpit XP line | Barlow | 11 px / 400, muted |
| Level badge text | Barlow Condensed | 15 px / 600 |
| "Your rarest find" label | Barlow caps | 9 px |
| Hero car name | Barlow Condensed, uppercase | 30 px / 600 |
| Hero XP | Barlow Condensed | 22 px / 600 |
| Spotlight label | Barlow caps | 10 px |
| Spotlight objective | Barlow Condensed, uppercase | 26 px / 600 |
| Spotlight countdown / progress text | Barlow | 12 px |
| Primary button text | Barlow | 12 px / 600, `.16em`, uppercase |
| Section labels (Nearby discoveries, Quests & missions) | Barlow caps | 10 px, `.2em`, muted |
| Nearby card model | Barlow Condensed | 18 px / 600 |
| Body / row text | Barlow | 13–14 px / 400–500 |
**Acceptance.** A Playwright test reads computed `font-family`, `font-size`, `font-weight` for each element above and asserts the table. Screenshot matches `png/Main*.png`.

### F02 — Quests and missions look stuffed (HIGH)
**Symptom.** Quest text and the "+XP" reward are crammed together.
**Required (exact spec from the design).**
- Container: segmented control (Quests | Daily missions), 4 px padding, each tab **44 px** high, radius 6, 6 px gap; below it filter row (All / Normal / Hard / Extreme), each filter **44 px** high, 16 px gaps, 1 px bottom hairline.
- Quest row: **min-height 60 px**, 12 px gap, hairline top border, no card background. Left: **3 px × 30 px** colored stripe (Normal `#7fae94`, Hard `#d9a441`, Extreme `#e0909e`). Middle (flex 1): difficulty caps label 9 px (colored), 3 px gap, title 14 px. Right-aligned reward block: line 1 XP (12 px, `--text`), line 2 coins (11 px, muted), 2 px gap. Titles truncate with ellipsis on one line; never wrap into the reward.
- Section spacing: 36 px between hub and the section above, 12 px between label and content.
**Acceptance.** Screenshot matches `png/Main_full_length.png` (quests region); a test asserts row height ≥ 60 and no horizontal overlap of title and reward bounding boxes at widths 320, 360, 390, 430.

### F03 — Notifications drawer is the old UI (HIGH)
**Required.** Replace with the approved drawer: `png/Notifications.png`, `source_dc/Notifications.dc.html`, spec in main prompt 8.6 (tabs All / Hunts / Community, live hunt cards with countdown + Join, community rows with Follow back, Mark all read, unread dots). Open/close with the sheet motion (250 ms slide, 200 ms scrim), focus trap, Android back closes it. **Acceptance.** Visual diff file + interaction test (open, switch tabs, mark all read).

### F04 — Header icons inconsistent; settings opens the OLD screen (HIGH)
**Symptom.** Home shows a gear; Feed shows a profile icon; tapping either opens the old settings.
**Required.**
1. Build one shared `AppHeader` used by Home exactly as designed: `APEX` lockup + city tag (left), streak pill, bell, gear (right). Gear icon = the designed 20 px stroke gear.
2. Feed header follows the design: title "Feed" (Barlow Condensed 30 px) + **Upload** action. **Remove the profile icon from Feed** (the design has none). If the owner wants profile access there, they will say so; raise it in `OPEN_QUESTIONS.md`.
3. Both gear taps open the **new Settings** (`png/Settings.png`, `png/Settings_full_length.png`, `source_dc/Settings.dc.html`, main prompt 8.8). Delete the route to the old settings. Search for every navigation call to the old screen and remove or redirect it.
**Acceptance.** Test: tap gear on Home and open Settings; assert the new Settings is rendered (username field, driver title row, KMH/MPH, privacy radios); assert no old-settings component is reachable.

### F05 — Streak modal does not match the theme (MEDIUM) — mockup: `png/StreakModal.png`
**Required (build from text; owner will supply a mockup).** Bottom sheet or full-height modal using the sheet pattern (`--surface`, accent hairline top border, handle, scrim). Content, top to bottom: title "Daily streak"; large streak number in Barlow Condensed 48 px with the amber flame icon (`#f5c542`, glow `drop-shadow(0 0 6px rgba(245,197,66,.8))`); caps label "Day N"; a 7-day strip (or month calendar) with claimed days = accent dot + check, today = accent ring, future = hairline circle; the claimable bonus (XP and coins, server values) with a primary **Claim** button (idempotent claim, loading → success states per motion spec 4A.3); streak-freeze section (count owned, how it protects); milestone multipliers list (next milestone highlighted). All numbers are server values. Keep every existing function; change only the look.
**Acceptance.** Uses tokens only (no hard-coded colors), 44 px targets, focus trap, reduced-motion safe, claim flow test.

### F06 — Too few quests and missions (MEDIUM) — mockup: `png/QuestsAll.png`
**Symptom.** The quests/missions lists feel empty.
**Required.**
1. The UI must handle long lists: group by difficulty, show up to 6 per group with "Show all" (expands in place), virtualize if a list exceeds 30 items.
2. **Content.** Count and definitions come from the existing quest system. **Ask before adding schema.** If quest definitions live in a table or config, add new definitions through the existing mechanism only. Proposed starter catalogue for the owner to approve is in Appendix A. XP and coin rewards are server-side values; do not hard-code them in the client.
3. Empty state when truly none: "No quests right now. New ones arrive daily." (no fake items).
**Acceptance.** Test with 0, 3 and 40 quests per group renders correctly; "Show all" works; the list does not jank (see F14).

### F07 — Post composer ("+" next to profile): laggy, stuffed, too few controls (HIGH) — mockup: `png/PostComposer.png`
**Symptom.** Opens slowly, text crammed, almost no options.
**Lag requirements.** Open within **100 ms** of the tap (first frame). Lazy-load the composer chunk on first intent (pointerdown on the "+" / Upload button) and keep it mounted-but-hidden afterwards. No `backdrop-filter` blur over the whole screen, no layout-affecting animation, no heavy work on mount (no image decoding or preview generation before the user picks media). Use the sheet motion (translateY 250 ms, scrim 200 ms).
**Layout (full-height sheet).** Sticky header: close (44 px), title "New post" (Barlow Condensed 22 px), **Post** primary button (right, disabled until valid). Content scrolls with **20 px side padding and 20 px vertical rhythm**; every row is **≥ 56 px**, label caps 10 px above the control, helper text 11 px muted.
**Controls (required).**
1. **Media**: add photo or video (camera or library), up to 10 items, drag to reorder, remove, per-item crop/aspect (1:1, 4:5, 16:9, original), video trim to the allowed length, upload progress per item with retry.
2. **Caption**: multiline, 500-character limit with live counter, `@mention` and `#tag` suggestions.
3. **Tag a car**: choose one of your garage cards (shows the mini card) or "Not in my garage"; this links the post to the card.
4. **Location**: toggle "Show location" with a live label of what will be shown, enforced by your privacy tier (exact + 15 min delay, approximate + 5 min delay, hidden). The control is **disabled when the tier is hidden** and says why.
5. **Start a hunt** (only if the tagged card is Uncommon or higher, per the existing rule): toggle, with the 5-minute countdown and geofence note.
6. **Who can comment**: Everyone / Friends / Nobody. **Allow sharing** toggle.
7. **Visibility**: Public / Friends.
8. **Alt text** per media item (accessibility).
9. **Save draft** on close (restore on next open) and a discard confirmation.
10. Validation messages inline; no blocking alerts.
**Acceptance.** First-frame time ≤ 100 ms measured by a performance mark from pointerdown to first composer paint on a mid-range Android (or throttled CPU ×4 in Playwright, state which); interaction test posting a photo with caption; every listed control exists and works (or is behind a flag with a stated reason if its backend is missing; **ask before adding backend**).

### F08 — Map: "cars nearby" pop-up cannot be scrolled or dismissed (HIGH)
**Symptom.** A small panel of nearby cars sits at the bottom and cannot be rolled down.
**Mockups:** `png/MapSheet_Peek.png`, `png/MapSheet_Half.png`, `png/MapSheet_Full.png`.
**Required.** Replace with a proper **draggable bottom sheet** with three snap points: **peek** (about 120 px: handle + title + count), **half** (50% of the viewport) and **full** (85%, leaving the search field visible). Rules: drag by handle or header; flick with velocity to the next snap; the list inside scrolls only when the sheet is at **full**; at the top of the list, pulling down collapses the sheet; `overscroll-behavior: contain`; the map remains pannable above the sheet; the sheet never covers the bottom bar (offset by its height); Android back collapses one step; tapping a car in the list pans the map to its marker and opens the hunt/spot sheet from the design (`png/Map.png`). Use pointer events or Framer Motion `drag="y"` with constraints and velocity-based snapping; no `touch-action` conflicts with the map (set `touch-action: none` only on the handle).
**Acceptance.** Interaction tests: drag peek→half→full→peek; scroll the list at full; collapse by pulling down at list top; hardware back; works at 320×640 and 430×932.

### F09 — Feed "Share" button does nothing (HIGH)
**Required.** Tapping Share opens the approved share sheet (`source_dc/Feed.dc.html`, main prompt 8.5): **Share to story**, **Send to a friend**, **Copy link**, plus **More…** which opens the native share sheet. Implementation: Capacitor Share plugin on device, `navigator.share` on supporting web, clipboard fallback with a toast "Link copied". The link is a canonical post URL with an opaque ID (not user email/IDs) that resolves for logged-out viewers to a safe preview. **Share to story** uses the canvas export renderer (main prompt 5.6) or the existing story export, whichever exists; verify the output visually. Show success/failure feedback; never fail silently.
**Acceptance.** Tests with the plugin mocked (success, cancel, error) and the clipboard fallback; the sheet opens within 100 ms; the Share button has an accessible name.

### F10 — Rank, Friends and Profile screens do not match the theme (HIGH) — mockups: `png/Rank.png`, `png/Friends.png`, `png/Chat.png`, `png/Profile.png`
**Required (build from text; owner will supply mockups).** Restyle with the tokens and these patterns; keep all functionality.
- **Leaderboards (Rank):** header "Rank" (Barlow Condensed 30 px); segmented control Global / Country / City / Friends (44 px tall); **your row pinned** at the top in a glass card; list rows 64 px: rank numeral (Barlow Condensed 22 px, the top three ranks use pearl `#efe6da`, gold `#c8a97a` and rare blue `#7ea6c9`; all others `--text`), avatar 40 px, @handle (14 px) + sub label (11 px muted), score right-aligned (Barlow Condensed 18 px). Hairline dividers, no card backgrounds per row.
- **Friends:** header with search (44 px input), tabs Friends / Requests (with count), rows 64 px with avatar, handle, status (online / last seen, only if the user allows), actions as 32 px pills (44 px target): **Message**, **Follow/Following**; requests show **Accept** (accent) / **Decline** (outline). DMs use the same bubble style as Comments (accent for mine, `--surface` for theirs).
- **Profile:** header cover area with avatar 88 px (accent ring, soft glow), @handle, driver title (Barlow Condensed 20 px, accent), level ring/badge, stats strip (Spots, Garage, Streak), **rarest cards** row (3 mini cards, tier shapes), recent posts grid (3 columns, 1:1), Follow/Message buttons for other users; for yourself an **Edit profile** button that opens the new Settings.
**Acceptance.** Visual diff files; every old style (fonts, colors, radii, white pills) removed; tests for tab switching and list rendering (0, 1, 200 rows, virtualized).

### F11 — Card details (History, Overview, Specs, Mods): too little info and laggy (HIGH) — mockups: `png/CardDetail_Overview.png`, `png/CardDetail_Specs.png`, `png/CardDetail_Mods.png`, `png/CardDetail_History.png`
**Symptom.** Tabs are sparse and switching is slow.
**Required structure.** Full-screen card detail (opened from Garage Inspect, Home hero, Feed attachments): top = the card (`MiniCard` at reveal size, tap to flip), below it a segmented control **Overview · Specs · Mods · History** (44 px tall), content below. All data real; unknown = "Unavailable".
- **Overview:** make, model, generation/variant, body style, country, years; tier + rarity score + local rarity band and multiplier; first spotted (date), spotted by, sightings count (if available), location label (privacy-safe), AI match label (only if the pipeline exposes it); XP awarded; serial; market value ("Unavailable" unless verified).
- **Specs:** full spec grid grouped (Performance: power, torque, 0–100, top speed; Powertrain: engine, layout, transmission, drive; Dimensions: weight, length/width/height/wheelbase if known; Production: years, units built); KMH/MPH honored from Settings; "verified by manufacturer" badge per spec (never show internal estimates as facts). Use **every field the vehicle registry/schema provides** (see `APEX_VEHICLE_DATA_SCHEMA.md`); do not show a half-empty grid: hide groups with no data and say "More specs coming" once.
- **Mods:** user-declared modifications list grouped by category chips (Engine, Exhaust, Wheels and tyres, Suspension, Aero, Interior, Wrap and paint, Electronics); add/edit/remove with a bottom sheet (category, name, brand optional, note); empty state "No mods added yet" with an Add button. (If the data model lacks mods, **ask before adding schema**; ship the UI behind a flag with local-only draft until approved.)
- **History:** vertical timeline: card minted (date, scan), photo added/changed, shared, hunt won, posted to feed, mods added, soft-deleted/restored. Each event: icon (20 px), title 14 px, date 11 px muted. Virtualize beyond 50 events.
**Lag requirements.** Tab switch ≤ 100 ms to first paint; mount only the active tab (keep others lazy); keep the card element **mounted and memoized** (do not re-render it on tab change); no `filter`/`backdrop-filter` on list rows; images sized to display size; no layout animations on tab content (cross-fade only, 150 ms); `content-visibility: auto` on long sections.
**Acceptance.** Performance marks for open and tab switch (before/after), tests for each tab with full data, partial data and no data.

### F12 — Card visuals are not accurate ("sharp" instead of the designed cards) (HIGH)
**Symptom.** The cards look harsh and different from the approved ones.
**Required.** Delete the current card visuals and implement the card system exactly as specified in main prompt section 5, using `png/TiersTears.png`, `png/TiersBack.png`, `png/CardTears.png`, `png/CardBack.png` and `source_dc/TiersTears.dc.html` / `TiersBack.dc.html`. Check against the failure table in main prompt 5.8 line by line (thin borders, torn-paper fibre only at erosion points, soft folds, correct glows, hero photo full-bleed, two font families, no clipped labels). Run the property tests in 5.8 and the visual comparison for all six tiers on both faces at grid and reveal sizes. **Acceptance.** `visual-diff/cards.md` with side-by-side images and an empty deviation list.

### F13 — Typography and styles inconsistent across Garage, Feed, Map (MEDIUM)
**Required.** Run a repo-wide audit and fix: search for any font-family other than Barlow, Barlow Condensed (UI) and Cormorant Garamond, Manrope (cards and the Analysing panel); any hard-coded hex colors outside `tokens`; any white pill buttons; any wide/extended display fonts. Produce `docs/ui-migration/STYLE_AUDIT.md` listing every violation fixed. Add an ESLint/stylelint rule or a test that fails on new violations.

### F14 — General lag (HIGH) — measure first
**Required method.**
1. Record a baseline with Chrome DevTools Performance (CPU ×4 throttling) or an Android trace for: opening the composer, opening card details, switching its tabs, scrolling the Feed, scrolling Garage with 100 cards, dragging the map sheet. Note scripting, style/layout and paint times and long tasks (> 50 ms).
2. Fix the top offenders. Typical causes to check: too many `backdrop-filter` or `filter: drop-shadow` elements; large unsized images; clip-path polygons recomputed on every render (cache them); components rendering on every scroll event (use motion values, memo, virtualization); modals mounted eagerly with heavy children; unoptimized lists; layout animations (`layout` prop) on large subtrees; synchronous JSON parsing on the main thread.
3. Re-measure. **Targets:** interactions (tap to first paint) ≤ 100 ms; INP ≤ 200 ms; 60 fps scrolling on the 100-card Garage grid and the Feed; no long task > 100 ms during these actions. If a target cannot be met, report the number achieved and the blocker.
**Acceptance.** `docs/ui-migration/PERF.md` with the before/after table and the commit for each fix.

---

## 2. MOCKUPS FOR THE SCREENS ABOVE
Mockups for every screen that previously had none are now in the design pack (`ADDITIONS_INDEX.md`): card details (4 tabs), post composer, streak sheet, rank, friends, chat, profile, map nearby sheet (peek / half / full) and all quests. Port them 1:1 like the other screens; the text specs above still define behavior and data rules. Data in the mockups is sample data.

## 3. ORDER OF WORK
F04 → F03 → F09 → F08 → F12 → F01 → F02 → F07 → F11 → F14 → F10 → F05 → F13 → F06.
Commit after each issue. After each issue: run `npm run check:protected`, typecheck, lint, build and the offline scanner regression suite; report results.

## 4. FINAL REPORT
When all issues are done (or blocked), write `docs/ui-migration/FIX_PASS_1_REPORT.md`: per issue — status (fixed / partly / blocked), evidence (screenshots, tests, perf numbers), files changed, open questions; plus the protected-diff proof and the "Not verified" list. Stop and wait for the owner. Do not push, open a pull request, merge or release.

---

## APPENDIX A — PROPOSED STARTER QUEST AND MISSION CATALOGUE (for the owner to approve)
These are ideas only; rewards must be set server-side by the existing economy rules.
**Normal (everyday):** spot any sports sedan · spot any hatchback · spot any SUV · spot a car in your city's hot spot · spot a red car · spot a car older than 20 years · spot 3 different brands · spot an electric car · spot a two-door coupe · spot a station wagon · spot a pickup truck · post a spot to the feed.
**Hard (performance and heritage):** spot a car with 500+ hp · spot a V8 · spot a V12 · spot a Japanese sports car · spot a German performance car (AMG, M, RS) · spot a classic from before 1980 · spot a convertible supercar · spot a manual-gearbox car.
**Extreme (rare or timed):** spot a Ferrari within 15 minutes · spot a car with 700+ hp · spot a hypercar · spot a Lamborghini and a Porsche in one day · win a hunt · spot a car you have never seen before (new model for your garage) · spot a limited-edition.
**Daily missions:** daily check-in · spot 3 vehicles today · spot a German manufacturer · spot an Italian manufacturer · like 5 posts · comment on a spot · follow a new spotter · share a card.

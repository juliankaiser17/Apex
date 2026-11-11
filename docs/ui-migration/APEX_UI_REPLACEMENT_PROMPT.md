CHANGE CONTROL RULE: Work on a separate Git branch. Record the current commit hash before making changes. Identify and protect all Scanner AI files. After implementation, compare the Git diff against the protected file list. If any protected file has changed, revert those changes. Do not merge or release until all scanner regression tests pass.

---

# APEX — COMPLETE UI/UX REPLACEMENT (AGENT BRIEF)

You are a senior staff-level front-end engineer and design-systems engineer. Your job is to replace the entire user interface of the existing **Apex** app with the new design described in this brief, and to make every car the Scanner identifies appear as a collectible card in the new card format. You must do this **without changing the Scanner AI in any way**.

Read this whole brief before touching code. Follow the phases in order. Do not skip the evidence rules in section 14.

---

## 0A. THE DESIGN IS THE SPEC — NO REINTERPRETATION (READ THIS FIRST)

**Why this section exists.** The owner's current app (screenshot supplied) still shows the old UI, and an earlier implementation attempt produced screens that were **not** the approved design (wrong layout, wrong fonts, simplified cards, wrong-car photos in the card gallery, clipped labels, heavy edges). That must not happen again. Your job is to **reproduce the approved design exactly**, wired to real data, not to design a new one.

**The Design Source Pack.** A folder named `apex_design_source` is supplied with this brief. Place it at `docs/ui-migration/design-source/` in Phase 0 (if it is missing, **STOP** and ask the owner for it). It contains: `png/` screenshots of every approved screen (including Home at three scroll positions and full length), `html/` standalone renders, `source_dc/` the original design source files (plain HTML with inline px styles, plus the `renderVals()` script that defines the exact interactive behavior), `assets/`, `fonts/`, `logo/`, and `DESIGN_INDEX.md`. **Read `DESIGN_INDEX.md` and open every PNG before writing any UI code.**

### Fidelity rules (hard requirements)
1. **Port, do not redesign.** For each screen, read the matching `source_dc/*.dc.html` and the PNG, then reproduce the same structure, sizes, spacing, colors, type, radii, borders, gradients and copy. Measure from the source file; do not eyeball.
2. **Do not reuse the old UI's look.** Delete or bypass old components' visuals once the new screen exists. Do not "adapt" old components by tweaking them toward the design.
3. **Do not substitute your own taste.** No extra shadows, gradients, rounded pill buttons, new fonts, new icon styles, new spacing scales or new color choices. If you believe something in the design is wrong, write it in `OPEN_QUESTIONS.md` and build it as designed.
4. **Sample data is not the spec.** Names, numbers, handles, times, counts, photos and specs in the mockups are placeholders. Replace them with real bindings without changing the visual design. Honest empty/loading/error states must still follow the same visual system.
5. **Allowed differences only:** real data values; safe-area insets; fluid scaling for viewport widths other than 390 with the same proportions; focus rings and ARIA additions that do not change the resting look; and anything the owner explicitly approves in writing.
6. **Interactive behavior comes from the `renderVals()` blocks** in the source files (Home scroll formulas, filters, toggles, sheets). Reproduce it; do not invent different behavior.

### What must DISAPPEAR from the current app (seen in the owner's Home screenshot)
| Old UI element | Replace with |
|---|---|
| Wide extended display font on headings ("RECENT FINDS", "QUESTS") | Barlow Condensed 600 uppercase headings, Barlow body (section 4.2) |
| White pill buttons ("Start hunting") and a white pill-shaped camera button in the bottom bar | Accent-yellow (`#ffd23f`) buttons with dark text; the round scan button (54 px, accent ring + filled circle, breathing glow) |
| "01 BEGINNER  0 / 295 XP" strip | The **cockpit card** (level badge, title, XP, progress) described in 8.1 |
| "Daily Drop" card with a "?" shield placeholder and italic serif headline | The **Daily spotlight + scanner hero** card in 8.1 |
| "Recent finds" with a dashed "Card #001" placeholder slot | The **hero card carousel** ("Your rarest find") and the Garage; no dashed placeholder cards. Empty state per 8.1 |
| White "Quests / Missions" segmented pill | The segmented Quests / Daily missions hub described in 8.1 |
| Old square "A" logo icon and gold-ringed circular profile button | The **new logo** (`design-source/logo/`) and the header icons (streak pill, bell, gear) from 8.1 |
| Old card visuals (plain rounded rectangles, "?" shield) | The six-tier card system in section 5, exactly as in `png/TiersTears.png` and `png/TiersBack.png` |
| "AUTH: GUEST" green chip floating over the bottom bar | Keep the guest-mode information and behavior, but restyle it as a small pill in the system and place it in the header or Settings. Record the placement in `DECISIONS.md` |

### Visual acceptance procedure (required for every screen)
1. Run the app at **390×844** (Playwright viewport, or the Android emulator) with realistic or fixture data.
2. Save a screenshot next to the matching reference PNG. **View both images yourself**, then write a deviation list: element, what differs, whether it is allowed (rule 5). Save it in `docs/ui-migration/visual-diff/<screen>.md` together with both images.
3. Fix every deviation that is not an allowed difference, re-screenshot, and repeat until the list contains only allowed items.
4. For cards, also run the property checks in section 5.8.
5. A screen is **not complete** until its visual-diff file exists and shows no unexplained deviations. Do not claim a screen "matches" without this file.

---

## 0B. CLAUDE CODE OPERATING MODE

You are running as Claude Code in the owner's repository. Use your tools deliberately.

1. **Plan first.** Start each phase in plan mode: read the brief and the design pack, inspect the repo, then present a plan (files you will create, files you will touch, tests you will run). Do not edit before the plan is accepted. Phase 0 must complete before any UI code.
2. **Mechanical protection (do this in Phase 0, then prove it works).**
   - Add deny rules for editing/writing every protected path in the project's `.claude/settings.json` (use the `/permissions` command to confirm the exact rule syntax for your version, for example `Edit(...)`/`Write(...)` patterns for `src/ai-engine/**`, `api/analyze*`, `api/scans/**`, `eval/**` and the other protected paths from `PROTECTED_FILES.md`).
   - Add a hook (see `/hooks`) that runs before Bash/Edit/Write calls and blocks any command that would modify, move or delete a protected path (for example `sed -i`, redirects, `rm`, `mv`, `git checkout --`, formatters, codemods), and a hook that runs `npm run check:protected` when you finish a turn.
   - **Prove both work:** attempt to edit a protected file and show that it is refused, then show the hook output. Record this in `PROGRESS.md`. These rules supplement, not replace, the Git-diff and checksum checks.
3. **Repository rules file.** Add a short `docs/ui-migration/CLAUDE_UI_RULES.md` (and, if the repo has a `CLAUDE.md`, a pointer line to it) summarizing: the CHANGE CONTROL RULE, the protected list location, the design-pack fidelity rules, and "never `git add -A`; stage explicit paths". Keep it under 60 lines.
4. **Use subagents** for parallel read-only work: one to inventory the protected set and the untracked files, one to inventory current screens/routes for the parity matrix, and a **review subagent** that, for each finished screen, opens the reference PNG and your screenshot and returns a strict deviation list. You still own the fixes.
5. **Context hygiene.** Work one phase per session. Persist state in `docs/ui-migration/PROGRESS.md`, `DECISIONS.md` and `OPEN_QUESTIONS.md`; start each new session by reading them and this brief. Use `/clear` between phases.
6. **Tooling.** Use Playwright for screenshots and interaction tests (install it as a dev dependency only if absent; say so). Use the Android emulator only if available; otherwise mark "Not verified on device".
7. **Never** run live-network or paid-API scripts (the repository contains many `scripts/test_live_*` and probes). Scanner regression means **offline** tests only. Never print or commit secrets, `.env*` files, `.vercel/`, APKs or keystores.
8. **Do not push, open pull requests, merge or release.** Stop with a report; the owner decides.

---

## 0. HOW TO READ THIS BRIEF

- **MUST / MUST NOT** are hard requirements. **SHOULD** is a strong default you may deviate from only if you record the reason in `docs/ui-migration/DECISIONS.md`.
- Everything described here was designed as visual mockups on a design canvas. The mockups contain **sample data** (names, numbers, handles, times, photos, counts, car specs). **None of that sample data may ship.** Every value in the real UI must come from the real backend, the real registry, or the real user. If a value does not exist, show an honest empty state or the word "Unavailable". Never invent data.
- Where this brief says "discover", you must inspect the repository and write down what you found before relying on it. Do not guess file paths. Paths named below are hints taken from project notes and may be out of date.
- Where this brief says "ask before doing", stop that task, record the question in `docs/ui-migration/OPEN_QUESTIONS.md`, continue with other work, and do not implement it silently.

---

## 1. PRODUCT CONTEXT AND NON-NEGOTIABLE INVARIANTS

**What Apex is.** A real-world automotive discovery, collectible trading-card and competitive spotter platform ("Pokémon GO meets Strava for car enthusiasts"). Tagline: "Every Street Is a Track." You point the camera at a real car, the Scanner AI identifies it down to full model and variant, and the app mints a collectible card with stats and a rarity tier. Users build a garage, hunt rare cars, post to a feed, follow other spotters, complete quests and level up.

**Current stack (verify in `package.json` before assuming):**
- React 19, TypeScript 5.8, Vite 8, Tailwind CSS v4, Framer Motion 12, Lucide icons, Zustand 5.
- Capacitor 8 wrapping the web app for Android (SDK 34/35, package `org.juliankaiser.apex`) and mobile web/PWA. Plugins in use: camera, geolocation, preferences, push-notifications, share, status-bar, Google Sign-In.
- Supabase (Postgres, RLS, Realtime, Storage). Vercel serverless functions: `/api/analyze`, `/api/scans/ingest`, `/api/admin/ai-control`, `/api/account/delete`, `/api/verifyIntegrity`.
- Leaflet + React-Leaflet for the map. Audio is a fully synthesized Web Audio soundboard (no audio files).

**Invariants you MUST preserve (they are product rules, not preferences):**
1. **No fake data.** Honest empty states only. Never display placeholder content as if it were real.
2. **Anti-hallucination AI.** The AI returns "uncertain" or "rejected" rather than guessing. The UI must faithfully show uncertainty. Never present a guess as an identification. The UI suppresses variants below 0.70 confidence (existing behavior). Keep it.
3. **Full model identification.** A make-only result is a failed identification. Do not change what counts as success; only present it.
4. **Zero-trust client.** No AI provider keys in the app. All inference goes through the authenticated backend.
5. **Double-entry XP/coin ledger with idempotency keys.** The UI never computes or awards XP/coins itself. It displays server values and calls existing idempotent claim endpoints.
6. **Free-tier AI only for now.** Do not add any paid API usage or new provider calls from the UI work.
7. **Privacy tiers** for spot location: `exact_delayed_15` (real GPS, shown after 15 minutes), `approx_delayed_5` (800 m–2500 m random offset, shown after 5 minutes), `private_hidden` (no coordinates). The UI must never reveal more than the chosen tier allows.
8. **Soft delete with 3-day grace** for garage cards, restorable.
9. **Image-hash dedupe** for garage cards stays.
10. **Specs not verified by the manufacturer** are shown as "Unavailable" on cards (the registry marks internal estimates). Keep that rule.

---

## 2. PROTECTED SCANNER AI — WHAT YOU MUST NOT CHANGE

"Scanner AI" means everything that decides **what car is in the picture** and everything that makes that decision trustworthy. It includes, at minimum (discover the real paths and write them down):

- `src/ai-engine/**` — including the provider router (`AIProviderRouter`, `src/ai-engine/providers`, Cloudflare and Gemini providers), the v2 pipeline (`src/ai-engine/v2`, stages A–E), `evidenceNormalizer`, `fineGrainedModelDiscriminator`, `hierarchicalClassifier`, `canonicalVehicleRegistry`, the reference gallery/centroids, and the on-device fallback data `vehicleDatabase.ts`.
- Server endpoints and their contracts: `api/analyze*`, `api/scans/ingest*`, `api/verifyIntegrity*`, `api/admin/ai-control*`.
- The scan record pipeline: the `record_car_scan` RPC, `scan_receipts`, idempotency-key logic, the per-user daily cap logic (`USER_DAILY_SCAN_CAP`), error mapping (for example provider 429 → 503 `SCANNER_BUSY`).
- Scanner **logic** (not skin): the camera bridge, the luminance/edge scene engine that suppresses the reticle on blank scenes, and the strict state machine `SEARCHING → TARGET_LOCKED → CAPTURING → ANALYZING → RESOLVED / FAILED`, including all thresholds, timing, image preprocessing (for example up to 1600 px, JPEG 0.90 or the production-parity 768 px / 82% settings) and payload limits.
- Evaluation assets: `eval/**` (golden benchmark, frozen test split, quarantine ledger). Do not open, reorder or regenerate the held-out test split.
- Environment flags and their defaults: `VISION_PROVIDER`, `AI_PIPELINE`, `VLM_FIRST_ENABLED`, `COMBINED_ESCALATION_ENABLED`, `USER_DAILY_SCAN_CAP`, and any provider keys/config.
- The scanner's regression tests, fixtures and benchmark scripts.

**The boundary rule.** You may restyle what the user *sees* around the Scanner (the viewfinder skin, overlays, panels, copy styling) only by creating **new presentational components that consume the existing hooks, stores, events and types as read-only inputs**. You MUST NOT edit, move, rename, reformat or "clean up" any protected file. No lint autofix, no codemod, no import-path rewrite, no formatter run may touch a protected file. Configure formatters/linters to ignore the protected list while you work.

If a protected file blocks you (a type is not exported, an event is not emitted), do **not** edit it. Write the problem in `OPEN_QUESTIONS.md`, work around it with an adapter in a new file, or stop that task.

If you are unsure whether a file is protected, **treat it as protected**.

---

## 3. PHASE 0 — PREFLIGHT (MANDATORY, DO THIS FIRST)

1. Run `git status --porcelain`. **Tracked files that are modified or staged must be zero**; if any exist, stop and report them. **Untracked files are expected in this repository** (scratch scripts, reports, benchmarks, the Android folder, eval data). Do NOT delete, move, stash, commit, `git clean` or `git add -A` anything untracked. List every untracked file and folder in `docs/ui-migration/UNTRACKED_INVENTORY.md`, mark which ones are scanner-related (they are protected too), and put **every protected untracked file into the checksum manifest**, because `git diff` cannot see changes to untracked files. Also read the existing project docs if present (`APEX_HANDOFF.md`, `APEX_SCAN_STATE_MACHINE.md`, `APEX_SCANNER_UI_STATE.md`, `APEX_MOTION_SYSTEM.md`, `DECISIONS.md`, `README.md`) and record in `docs/ui-migration/DECISIONS.md` any conflict between them and this brief. Do not resolve a conflict silently.
2. Record the base: `git rev-parse HEAD` → write the full hash into `docs/ui-migration/BASELINE.md` together with date, branch name and Node/package-manager versions.
3. Create the work branch: `git switch -c ui/replace-v1` (or a name consistent with the repo). Never work on `master`/`main`.
4. **Inventory the protected set.** Search the repo (imports of `ai-engine`, files under `api/`, scanner/state-machine/scene-engine modules, `vehicleDatabase`, `eval/`, scan-related Supabase migrations/RPCs, scan tests). Write the result to `docs/ui-migration/PROTECTED_FILES.md` as an explicit list of paths and globs, with a one-line reason per entry.
5. Add `scripts/check-protected-diff.sh` (or `.mjs`) that:
   - reads `PROTECTED_FILES.md`,
   - runs `git diff --name-status <BASE_HASH>...HEAD` plus uncommitted changes,
   - fails with a non-zero exit code and prints every path if any protected path appears in the diff (added, modified, deleted, renamed).
   Wire it into `package.json` as `npm run check:protected` and into CI and a pre-commit/pre-push hook.
6. Add a checksum manifest `docs/ui-migration/PROTECTED_CHECKSUMS.txt` (SHA-256 of every protected file) generated now, to be re-verified at the end.
7. **Baseline tests.** Run and record (command, exit code, summary) the full existing test suite, typecheck, lint and build. Identify the scanner regression suite (unit + integration + any benchmark/golden checks that can run offline). Record exactly which command runs it as `npm run test:scanner` (create the alias if needed, without editing protected files). Run it now and save the output as the baseline in `docs/ui-migration/baseline/`.
8. **Baseline UI capture.** Capture screenshots of every current screen (use Playwright or the Capacitor/Android emulator if available) into `docs/ui-migration/baseline/screens/`. If no device/emulator exists, say so explicitly; do not claim device verification you did not perform.
9. **Feature parity inventory.** List every existing screen, modal, drawer, route and user-facing feature (see section 12 for the known 13 modules). Write `docs/ui-migration/PARITY_MATRIX.md` with columns: feature, old location, new location (to fill), data source, status. The new UI MUST NOT drop any feature.
9A. **Design pack.** Confirm `docs/ui-migration/design-source/` exists with `DESIGN_INDEX.md`, `png/`, `source_dc/`, `assets/`, `fonts/`, `logo/`. If not, stop. Open every PNG. Capture screenshots of the **current** app screens (baseline) and save them beside the reference PNGs for later comparison.
9B. **Claude Code guardrails** from section 0B (deny rules, hooks, rules file), each proven by a refused edit of a protected file.
10. Commit these docs only (stage explicit paths, never `git add -A`). Do not change app code in this phase.

**Gate to leave Phase 0:** protected list written, checker script works (prove it by touching a protected file in a scratch commit and watching it fail, then reverting), baseline test results recorded.

---

## 4. DESIGN SYSTEM (TOKENS)

Implement tokens as CSS variables in Tailwind v4 `@theme` and mirror them in a typed `tokens.ts`. All components use tokens; no raw hex in components.

### 4.1 Colors

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0a0b0d` | App background |
| `--surface` | `#14161a` | Panels, inputs, sheets (glass variant `rgba(20,22,26,.78)` with `backdrop-filter: blur(10px)` for cockpit/spotlight cards) |
| `--surface-raised` | `#1b1d21` | Avatars, chips on dark |
| `--hairline` | `rgba(238,238,236,.10)` | 1px dividers and borders |
| `--text` | `#eeeeec` | Primary text |
| `--text-muted` | `#8e9199` | Secondary text and labels |
| `--accent` | `#ffd23f` | Brand accent: primary buttons, active tab underline, progress fills, links, scan button, selected states |
| `--on-accent` | `#0a0b0d` | Text/icons on accent (never white) |
| `--accent-soft` | `rgba(255,210,63,.16)` | Selected chip/tab background |
| `--scrim` | `rgba(0,0,0,.62)` | Modal/sheet scrim |
| `--danger` | `#e0909e` | Destructive actions, Extreme quests |
| `--success` | `#7fae94` | Done states, Normal quests |
| `--warn` | `#d9a441` | Hard quests |
| `--streak` | `#f5c542` | Streak flame (fill), pill bg `rgba(245,197,66,.14)`, pill border `rgba(245,197,66,.45)`, pill text `#f8d676` |

**Rarity colors (functional, never reuse for decoration):**
`Common #9b978d` · `Uncommon #7fae94` · `Rare #7ea6c9` · `Epic #a48bc9` · `Legendary #c8a97a` (gold) · `Mythic #efe6da` (pearl) with prismatic stops `#e9c9d9 / #9fd0e8 / #c9b8f0`.

Gold (`#c8a97a`) means Legendary and nothing else. The brand accent is the yellow above.

**Existing theme engine (7 selectable accent themes).** Keep the feature. Map each existing theme to an override of `--accent` (and `--accent-soft`, `--on-accent`). The default theme becomes the new yellow. Rarity colors and card faces never change with the theme. Check contrast of `--on-accent` for each theme and pick black or white accordingly (WCAG AA).

### 4.2 Typography — two systems, used strictly

**UI system (everything outside cards):**
- Display: **Barlow Condensed**, weight 600, uppercase, letter-spacing `.02em` — page titles (30 px), car names in UI (30–32 px), section headings (20–26 px), big numbers.
- Body/UI: **Barlow**, 400/500/600 — body 13–14 px, buttons 11–12 px weight 600 with letter-spacing `.1–.16em` uppercase.
- Micro-labels ("caps"): Barlow 9–10 px, uppercase, letter-spacing `.2em`, color `--text-muted` (or tier/accent color for semantic labels).

**Card system (inside collectible cards, the card back, the card reveal, mini cards in Garage/Home, and the Scanner's "Analysing" panel):**
- Display: **Cormorant Garamond**, italic, weight 500 — car name, big numbers, reward text.
- Text: **Manrope** 400/500/600 — labels, stat values, spec cells.
This is intentional: the cards keep their classic serif identity; the rest of the app is the modern condensed system. Do not mix them inside one component.

**Fonts MUST be self-hosted** (for example `@fontsource/barlow`, `@fontsource/barlow-condensed`, `@fontsource/cormorant-garamond`, `@fontsource/manrope`), subset to Latin, WOFF2, `font-display: swap`, preloaded for the critical weights. The app runs in a Capacitor shell and offline; do not rely on Google Fonts CDN. Verify fonts are loaded before any card-to-image export.

### 4.3 Spacing, shape, elevation
- 4-pt spacing grid. Screen horizontal padding 20–28 px. Safe areas via `env(safe-area-inset-*)`.
- Radii: buttons 6, panels/cards-in-lists 8–10, pills 16, bottom sheets 16–18 on top corners. (Collectible cards use their own shapes, section 5.)
- Touch targets **≥ 44×44 px** everywhere (visual control may be smaller if the hit area is 44).
- No decorative shadows on UI panels. Glow is reserved for collectible cards (section 5) and the scan button (`0 0 24px rgba(255,210,63,.35)`).
- Bottom sheets: `--surface`, 1px top border in accent at ~35% alpha, 36×4 drag handle (`rgba(238,238,236,.25)`), scrim behind, max height 70%.

### 4.4 Iconography
Lucide for standard icons, 1.6 px stroke, 20 px default. Custom inline SVG for: flame (streak), rarity dial, play (video). No emoji as icons.

### 4.5 Motion
All motion is specified in **section 4A**. Short version: one easing, a fixed set of durations, transform/opacity only, scroll-linked effects through Framer Motion motion values, and a full reduced-motion path. Haptics and sounds reuse the app's existing helper and synthesized soundboard; do not add audio assets.

---

## 4A. MOTION SPECIFICATION (BUTTONS, CONTROLS, CARDS)

This section was prototyped as live demos on the design canvas (board "Motion — buttons and cards"). Match these values. **Explicitly NOT included: pointer tilt or device-tilt parallax on cards** (rejected: not effective on phones). Do not implement it.

### 4A.1 Global tokens (put in `src/ui/motion.css` and mirror in `tokens.ts`)

| Token | Value |
|---|---|
| `--ease-out` | `cubic-bezier(.2,.8,.2,1)` (default for everything) |
| `--ease-spring` | `cubic-bezier(.3,1.4,.5,1)` (small overshoot; switches only) |
| `--ease-in` | `cubic-bezier(.4,0,1,1)` (closing/leaving only) |
| `--d-press-in` / `--d-press-out` | 60 ms / 90 ms |
| `--d-hover` | 150 ms |
| `--d-chip` | 180 ms |
| `--d-scrim` | 200 ms |
| `--d-segmented` | 220 ms |
| `--d-sheet` | 250 ms |
| `--d-switch` | 240 ms |
| `--d-pop` / `--d-enter` | 380 ms |
| `--d-flip` | 600 ms |
| `--d-reveal-rise` | 900 ms (flash 600 ms) |
| `--d-shimmer` | 1400 ms linear, infinite |
| `--d-breathe` | 2400 ms ease-in-out, infinite |
| `--d-glow-pulse` | 3200 ms ease-in-out, infinite |
| `--d-sheen` | 4200 ms ease-in-out, infinite |
| `--d-spinner` | 700 ms linear, infinite |

Named keyframes to define once: `spin`, `breathe`, `ringp`, `pop`, `burst`, `enter`, `rise`, `flash`, `ring`, `sheen`, `pulseGold`, `pulseMythic`, `shimmer`.

### 4A.2 Rules that apply to every animation
1. Animate **`transform` and `opacity` only**. The only permitted exceptions are `filter: drop-shadow` (card glow pulse) and `box-shadow` (scan-button breathing), and only on the single element named below. Never animate width, height, top, left, margin or font size.
2. **Infinite animations are scarce.** At most **3 infinite animations running at once on any screen**. On Home, only the hero card may run sheen and glow pulse; mini cards in Garage/Home side slots and every grid card are **static**. Pause all infinite animations when the element is off-screen (IntersectionObserver), when the app is backgrounded (`visibilitychange`), and while the Scanner is open.
3. Pointer-only effects (hover) are wrapped in `@media (hover: hover)`. Touch devices get press feedback only.
4. Do not use `will-change` globally; apply it only for the duration of an active animation.
5. Every animation has a **reduced-motion** equivalent (4A.7). Information never depends on motion.
6. Animations never block input. A press must respond within one frame.
7. Motion must not delay data: skeletons appear instantly, content cross-fades in.

### 4A.3 Buttons and controls
- **Primary button (accent fill):** states default · hover · pressed · focus-visible · disabled · loading · success · error.
  - Hover: `filter: brightness(1.07)` and `translateY(-1px)`, 150 ms (pointer devices only).
  - Pressed: `scale(.97)`, 60 ms in, 90 ms out, ease-out. The same press feedback applies to outline buttons, icon buttons, chips, cards and list rows.
  - Focus-visible: 2 px accent outline, 2 px offset. No animation.
  - Disabled: opacity .4, no hover/press motion, `aria-disabled`.
  - **Loading:** label is replaced by an 18 px spinner (2 px ring `rgba(10,11,13,.25)`, top segment `#0a0b0d`), 700 ms linear infinite. **Button width stays locked** so nothing shifts.
  - **Success:** background cross-fades (200 ms) to `--success`, shows "✓ Done" for about 1.4 s, then returns to default (demo total 2.6 s: 1.2 s loading + 1.4 s success).
  - **Error (proposed, not yet mocked):** background cross-fades to `--danger` for 400 ms plus a 3-cycle horizontal shake of ±4 px in 300 ms; announce via `aria-live`. Record the final design in `DECISIONS.md`.
- **Outline button:** border brightens to `rgba(238,238,236,.5)` on hover (150 ms); same press as primary.
- **Icon buttons:** 44 px target, same press; no hover lift.
- **Like (heart):** the heart scales `1 → 1.34 → 1` over 380 ms (keyframes 0% / 40% / 100%), fill and stroke switch to `--accent`. Six 4 px accent particles at 60° steps travel 26 px outward and fade `1 → 0` over 500 ms ease-out. **Unlike has no burst.** Light haptic on like. Updates are optimistic with rollback on failure. Double-tap on feed media triggers the existing big-heart/particle burst unchanged.
- **Scan button (bottom bar):** idle **breathing** glow, `box-shadow: 0 0 14px rgba(255,210,63,.22) ↔ 0 0 30px rgba(255,210,63,.55)`, 2.4 s ease-in-out infinite; two expanding rings (1 px accent border, `scale .9 → 1.9`, opacity `.6 → 0`, 2.4 s ease-out, second ring delayed 1.2 s). Pressed: `scale(.97)`. Paused while the Scanner is open, off-screen, or under reduced motion (then show a static glow).
- **Switch:** knob moves `left: 3px ↔ 22px` over 240 ms with `--ease-spring`; track color cross-fades in 200 ms; selection haptic tick.
- **Segmented control (KMH/MPH):** a highlight thumb (`rgba(255,210,63,.2)`) slides with `translateX` over 220 ms ease-out; labels change color instantly.
- **Chips and tabs:** background, border and text color cross-fade in 180 ms. Tab underline slides 220 ms.
- **Bottom sheets and drawers:** sheet `translateY(100% → 0)` 250 ms ease-out; scrim opacity `0 → 1` 200 ms; closing reverses with `--ease-in` (about 200 ms). Support drag-to-dismiss with velocity, Android back, focus trap.
- **Skeleton loading:** a `linear-gradient(90deg,#14161a 25%,#1f2227 50%,#14161a 75%)` at 300 px background size sweeps 1.4 s linear infinite. Skeleton shapes must match the final layout (card thumbnail 62×94 plus two text bars, etc.) so nothing jumps when data arrives.

### 4A.4 Cards
- **Foil sheen (Legendary and Mythic only; hero, inspect modal and reveal only):** a band 45% of the card width, `skewX(-12deg)`, gradient `100deg: transparent → rgba(255,255,255,.2) → transparent`, travels `translateX(-160% → 330%)` over the first ~55% of a 4.2 s cycle and rests for the remainder, ease-in-out infinite. It MUST be **clipped to the card face polygon** (render it inside the card face element that already carries the face `clip-path`, so it never shows outside the torn silhouette).
- **Glow pulse (single hero card per screen):** applied to the non-rotating wrapper.
  - Legendary: `drop-shadow(0 0 10px rgba(200,169,122,.35)) drop-shadow(0 0 26px rgba(200,169,122,.18))` ↔ `drop-shadow(0 0 16px rgba(200,169,122,.75)) drop-shadow(0 0 44px rgba(200,169,122,.42))`, 3.2 s ease-in-out infinite.
  - Mythic: `drop-shadow(0 0 10px rgba(233,201,217,.4)) drop-shadow(0 0 28px rgba(159,208,232,.3))` ↔ `drop-shadow(0 0 16px rgba(233,201,217,.8)) drop-shadow(0 0 46px rgba(159,208,232,.55))`, 3.2 s.
  - Lower tiers: static glow, no pulse.
- **Press:** a tapped card scales to `.98` (60 ms in, 90 ms out).
- **Grid entrance (Garage and similar lists):** each card animates `opacity 0 → 1`, `translateY(18px → 0)`, `scale(.94 → 1)` over 380 ms ease-out with a **60 ms stagger in reading order**. Only on first mount and when the filter/sort changes; never while scrolling. Cap the staggered group at the first 12 visible cards; the rest appear without delay. Provide a way to replay in the dev gallery.
- **Flip (front ↔ back):** `rotateY(0 → 180deg)` over 600 ms ease-out on an inner element with `transform-style: preserve-3d` inside a parent with `perspective: 900px`; both faces `backface-visibility: hidden`, back face pre-rotated 180°. **The glow filter lives on a non-rotating ancestor**, never on the rotating faces. Reduced motion: 200 ms cross-fade.
- **Reveal pop (the card moment after a scan, layered on the existing 11-phase unboxing):** the card rises with `translateY(70px → -8px → 0)`, `scale(.74 → 1.04 → 1)`, opacity `0 → 1` over 900 ms ease-out (overshoot at 60%); a radial white flash (`rgba(255,255,255,.5)`, centered) fades `.85 → 0` over 600 ms; two rings (140 px circle, 2 px tier-color border) expand `scale(.5 → 2.2)` while fading `.8 → 0` over 900 ms, the second delayed 180 ms. Higher tiers add more rings and the longer energy streaks defined by the existing sequence; Mythic rings use the prismatic colors. Skip button always visible; reduced motion = fade-in + static rings.
- **No tilt/parallax** (see the note at the top of this section).

### 4A.5 Scroll-linked motion
Use Framer Motion `useScroll` / `useTransform` and write motion values directly to `style`. Do not drive scroll effects from React state. The Home hero shrink and pinned-name formulas are in section 8.1.

### 4A.6 Haptics and sound pairing
Press and selection use the existing light/selection haptics; like uses light impact; tier reveals keep their existing tier-scaled haptics and synthesized sounds. Do not add audio files.

### 4A.7 Reduced motion (required)
Global rule: `@media (prefers-reduced-motion: reduce){ *{ animation-duration:.01ms !important; animation-iteration-count:1 !important; transition-duration:.01ms !important } }`, plus these specific replacements: no infinite animations (static glow, no sheen, no breathing, no skeleton sweep); flip becomes a 200 ms cross-fade; reveal becomes a fade with static rings; sheets appear with a fade; list entrance disabled. Offer the same behavior if the OS "remove animations" setting is on (Android).

### 4A.8 Motion acceptance tests
- A dev-gallery page renders every demo above with a **Replay** control.
- Playwright: under `prefers-reduced-motion: reduce`, `document.getAnimations()` returns no running infinite animations.
- Playwright: on Home, the count of running infinite animations is ≤ 3; scrolling the hero off-screen pauses its sheen and glow pulse.
- Interaction tests: primary button goes idle → loading → success → idle and keeps its measured width constant; like toggles with burst only on like; sheet opens/closes with focus trap and back button.
- Frame budget: no dropped frames in the 100-card Garage grid scroll (measure on a mid-range Android device if available; otherwise mark "Not verified on device").

---

## 4B. MOTION COVERAGE MAP (WHICH ANIMATION GOES WHERE)

Section 4A defines **how** each animation behaves. This section defines **where** each one must be applied. Implement every row. Items marked **(proposed)** are not specified in the mockups: implement the conservative version given, and record the choice in `DECISIONS.md`.

| Screen / area | Animations that MUST be applied (all values from 4A) |
|---|---|
| **Every screen** | Press feedback (scale .97, 60/90 ms) on every tappable element: buttons, icon buttons, chips, rows, list items, cards (cards use .98). Focus-visible ring. Skeletons (4A.3) for every list/card/panel that loads. Bottom sheets and drawers use the sheet + scrim motion. Reduced-motion rules (4A.7). |
| **Bottom bar** | Scan button idle breathing + two expanding rings (paused while the Scanner is open, off-screen or reduced motion). Scan and tab buttons use press feedback. Active-tab tick appears without animation. |
| **Home** | Header icons (streak pill, bell, gear) press. Cockpit card press. **Hero card: foil sheen + glow pulse, only if Legendary or Mythic, hero card only**; side cards static. Scroll-linked hero shrink and pinned-name fade (8.1, Framer motion values). Spotlight button: primary-button states (press, loading when opening the Scanner). Nearby cards press. Quests/Missions: segmented-style tab thumb slide (220 ms), filter underline slide (220 ms), chip-style color cross-fade (180 ms). **Claim button: loading → success (green + ✓) → row becomes the green-check/strikethrough state.** Empty state has no motion. |
| **Scanner (skin only)** | Shutter button press. Status chip and the five analysing segments change with a 180 ms color/opacity cross-fade when the real state changes. No other motion; **never alter scanner timings, thresholds or state transitions.** Do not animate anything that implies progress the pipeline has not reported. |
| **Card reveal (post-scan)** | **Reveal pop** (card rise, flash, rings by tier) layered on the existing 11-phase sequence; sheen + glow pulse for Legendary/Mythic once settled; **flip on tap** (600 ms); "View in garage"/"Add to garage" and "Share" buttons with press, loading and success states; Skip control. |
| **Garage** | **Grid entrance** (380 ms, 60 ms stagger, first 12 visible) on first mount and on filter/sort change only. Chip color cross-fade (180 ms). Card press (.98). Mini cards **static** (no sheen, no pulse). Card bottom sheet (slide + scrim). Delete: the card fades out and scales to .94 over 200 ms ease-in, then the grid reflows without animation **(proposed)**. Inspect modal: flip + sheen/pulse for Legendary/Mythic. Recently-deleted row press. |
| **Feed** | **Like: pop + burst** (burst only on like). Follow/Following pill: press + 180 ms fill/border/text cross-fade. ⋯ menu, comments, share, report and block sheets: sheet + scrim motion. Existing double-tap burst and swipe physics unchanged. Upload button press. Blocked-post collapse: 200 ms fade, then collapse without animating height **(proposed)**. |
| **Notifications drawer** | Drawer slide-up 250 ms + scrim 200 ms; reverse on close. Tab underline slide (220 ms). Join button: primary-button states (press, loading, success). Follow back pill: same as Feed follow pill. Mark all read: unread dots fade out over 180 ms. Hunt countdown text updates numerically with no animation. |
| **Settings** | Switches: spring knob (240 ms). Speed-units segmented thumb slide (220 ms). Privacy radios: 180 ms cross-fade of ring/dot. Driver-title row: chevron rotates 0 → 90° over 200 ms and the list fades in with a 4 px upward slide over 200 ms **(proposed)**. Sign out / Delete account press; delete-account confirmation uses the sheet motion. Input focus shows the focus ring (no animation). |
| **Map** | Restyle only: **keep all existing map motion** (3-phase fly-in, pulsing GPS beacon, marker pooling). Add: bottom sheet slide + scrim, "Join hunt" primary-button states, marker press. No new continuous animation on the map. |
| **Screens without mockups** (auth/onboarding, streak modal, mastery roadmap, quest modal, profile, friends/DMs, leaderboards, badges, admin) | Only the shared set: press feedback, chips/segmented/switch, sheets, skeletons, primary-button states, reduced motion. Progress bars fill via `transform: scaleX` from the left over 400 ms ease-out **(proposed; never animate width)**. No custom motion beyond 4A. |
| **Screen and tab changes** | **Not specified in the mockups.** Default: no slide animation; content cross-fades in 150 ms when switching tabs or routes. Raise it in `OPEN_QUESTIONS.md` before adding anything more elaborate. |

**Coverage rule.** `docs/ui-migration/PROGRESS.md` MUST contain a "Motion coverage" table with one row per row above and, for each: implemented (yes/no), the file(s) that implement it, and evidence (a Playwright trace/recording, or "Not verified: <reason>"). **If any animation in a row is not applied, the agent MUST list it in `PROGRESS.md` with the reason and MUST NOT claim the screen is complete.** An unreported missing animation counts as a defect. Each phase gate in section 13 also requires that the motion rows for that phase's screens are implemented or explicitly reported.

**Coverage tests.**
- For each screen in the table, a Playwright test asserts the expected named animations/transitions exist where the table requires them (for example: Home with a Legendary or Mythic hero card has sheen and pulse running; Garage first mount shows the staggered entrance; Notifications drawer open triggers the slide and scrim transitions).
- A test asserts that mini cards in Garage and the Home side slots have **no** running infinite animations.
- A test asserts that Home never exceeds 3 concurrent infinite animations.

---

## 5. THE COLLECTIBLE CARD SYSTEM (CORE DELIVERABLE)

Every minted car is rendered by one component family. Build it once, in `src/features/card/`, and use it everywhere (reveal, garage, home, feed attachments, profile, share export).

### 5.1 Data contract — `CardModel`
Build a pure adapter `toCardModel(garageRow | scanResult)`; the card components accept only `CardModel`.

```ts
type Tier = 'common'|'uncommon'|'rare'|'epic'|'legendary'|'mythic';
type CardModel = {
  id: string;                 // garage row id (stable; seeds the wear generator)
  tier: Tier;                 // from existing rarity logic. UI never recomputes it
  make: string; model: string; variant?: string; generation?: string;
  years?: string;             // e.g. "1987–1992" if known
  country?: string;
  photoUrl?: string;          // the user's own scan photo (from Storage)
  stats: {                    // each may be null → render "Unavailable"
    topSpeedKmh: number|null; powerHp: number|null; torqueNm: number|null;
    zeroTo100S: number|null;  weightKg: number|null;
    engine?: string|null; layout?: string|null; unitsBuilt?: number|null;
  };
  specsVerified: boolean;     // false → show "Unavailable" for internal-estimate specs
  xpAwarded: number;          // server value (already includes local scarcity multiplier)
  localScarcity?: { multiplier: number; band: 'UNKNOWN'|'EMERGING'|'ESTABLISHED'|'HIGH_CONFIDENCE' };
  spottedAt: string;          // ISO
  spotterHandle: string;
  locationLabel?: string;     // respects the privacy tier; may be undefined
  aiConfidence?: 'certain'|'likely'; // present only if the pipeline exposes it
  offlineMatch?: boolean;     // result came from the on-device fallback
  marketValue?: {low:number;high:number;currency:string}|null;
  serial: string;             // zero-padded, derived from the user's garage sequence; never random
  deletedAt?: string|null;
};
```
Rules: never fabricate a field. `marketValue` is shown only when present and verified; otherwise the text "Unavailable". If `photoUrl` is missing (upload failed), show a neutral outline-car placeholder AND a subtle "Photo unavailable" label.

### 5.2 Tier → shape → wear → glow

Base card geometry is **300 × 460** (grid/list size) and **334 × 640** (full reveal). Render at the fixed base size and scale with `transform: scale()` on a wrapper (never rescale the polygon math). Polygons are expressed in **px** so they remain valid at base size.

| Tier | Shape (base polygon) | Wear `w` | Frame/Glow |
|---|---|---|---|
| Common | Rounded rectangle, radius 14, thin intact border (1.5 px, `#4f4c47` fill `rgba(155,151,141,.55)`) | 0 (clean) | none |
| Uncommon | Rectangle with two diagonal chamfers, 30 px, top-right and bottom-left | 0.2 | `drop-shadow(0 0 8px rgba(127,174,148,.4)) drop-shadow(0 0 22px rgba(127,174,148,.2))` |
| Rare | "Ticket": rectangle with **concave quarter-circle** cutouts (radius 26) at all four corners (arc step 15°) | 0.4 | `drop-shadow(0 0 10px rgba(126,166,201,.5)) drop-shadow(0 0 26px rgba(126,166,201,.25))` |
| Epic | Octagon, 40 px corner cuts | 0.6 | `drop-shadow(0 0 12px rgba(164,139,201,.5)) drop-shadow(0 0 30px rgba(164,139,201,.25))` |
| Legendary | Shield: flat top, straight sides, bottom point; side lengths end 64 px above the bottom, apex at bottom center | 0.8 | `drop-shadow(0 0 14px rgba(200,169,122,.6)) drop-shadow(0 0 38px rgba(200,169,122,.35))` + diagonal foil sheen |
| Mythic | Hexagon with pointed top and bottom (shoulders at 56 px from top/bottom) | 1.0 (tear intensity 0.45, top-edge calm factor 0.3) | `drop-shadow(0 0 14px rgba(233,201,217,.6)) drop-shadow(0 0 34px rgba(159,208,232,.45)) drop-shadow(0 0 60px rgba(201,184,240,.3))` + prismatic frame + sheen |

Implementation notes:
- Express every shape as a list of base vertices (clockwise, screen coordinates). Concave arcs are many short edges. All offset math below works on these polygons.
- **Do not use `filter: drop-shadow` on every card in a scrolling grid** (GPU cost). In Garage/Home lists use a cheaper glow (a blurred radial backdrop element behind the card, or `box-shadow` on an unclipped sibling) and keep the full filter for the reveal, the inspect modal and the single hero card.

### 5.3 The aged "old map" edge (deterministic, seeded)

The wear generator is the signature of the card. It MUST be **deterministic per card** (seed = hash of `CardModel.id`) so a card always looks the same, and **cached** (compute once per card id + size, store the polygon strings; never recompute during scroll).

Produce two polygons from the base shape:
- **Outer polygon A** (the card silhouette): base inset by 1.2 px, then eroded.
- **Inner polygon B** (the card face): base inset by 1.2 + rim px (rim = 1.0), then eroded by the same amount **plus** a fibre width.
The band between A and B is the "torn paper fibre" (gradient `linear-gradient(135deg,#c9b080,#7a6440 55%,#b49a68)`); where A and B nearly coincide it reads as a thin border.

Algorithm (all noise is a periodic value-noise over the perimeter, parameter `u = arclength / perimeter ∈ [0,1)`):
1. Sample the perimeter every **9 px**, but every **3 px** inside erosion features.
2. Fractal noise `N1(u)`: octaves 3..7 (cell size = perimeter/2^octave), amplitude decay 0.6, periodic so the seam closes. `N2(u)` (octaves 3..6) drives fibre width. `Nc(u)` (octaves 5..8) roughens chunk edges.
3. With tear intensity `tw` (equals `w` except Mythic = 0.45):
   - base erosion `d = max(0, N1(u) − thr) / 0.2 × dmax`, `thr = 0.6 − 0.16·tw`, `dmax = 4 + 10·tw` px.
   - **Chunks**: `round(2.5·tw)` gaussian bays, half-width 20–46 px, depth `(7–13)·(0.6+0.5·tw)·(0.6+0.8·Nc(u))`, `d = max(d, chunk)`.
   - **Corner chips**: `round(2.5·tw)` sharp corners (turn angle > 20°), half-width 10–16 px, depth 3–7 px.
   - **Fray**: add uniform jitter `±(0.5+1.0·tw)·(0.5+min(1, d/4))`, then clamp `d ≥ 0`.
   - **Top-edge calm factor** (`ctop`, Mythic = 0.3): multiply `d` by `ctop + (1−ctop)·smoothstep((y−50)/110)` where y is the sample's vertical position in base px (scale with card height). Other tiers use ctop = 1.
   - **Fibre width** `fb = 0.5 + (1.2+3.0·tw)·N2(u)^1.3 + 0.2·d`.
4. Move each sample **inward** along its edge normal by `d` for polygon A and by `d + fb` for polygon B.
5. Emit both as CSS `clip-path: polygon(...)` in px. Nest B inside A (A has the fibre background, B is `inset:0` with the card face). Anything outside A is transparent.
6. **Mirror for the back**: build the back with the same seed and mirror every x (`x → W − x`), because the back of a physical card is the mirror of its front.

Additional aging layers inside B (all scale with `w`):
- **Edge burn**: blurred stroke of polygon B, width 20, blur 7 px, color `#4a2c0e`, opacity `0.14 + 0.30·w`; plus a thin darker stroke (width 6, blur 2, `#2e1806`, opacity `0.32·w`). Clip to B so only the inside half shows.
- **Stains**: `round(1 + 7·w)` radial brown spots (`rgba(140,95,40,.10–.22)`, radius 14–40 px) at seeded positions.
- **Folds**: `round(2·w)` soft crease bands, 16 px wide: gradient `transparent → rgba(0,0,0,.22) at 42% → rgba(255,236,200,.10) at 58% → transparent`; alternate vertical (x ≈ 42–58% of width) and horizontal (y ≈ 40–60% of height).
- **Grain**: monochrome fractal-noise tile (SVG `feTurbulence`, baseFrequency 0.95, 3 octaves, desaturated, tile 180 px) with `mix-blend-mode: overlay`. Opacity: Common 0, Uncommon 0.16, Rare 0.40, then `0.40 + 0.18·(w−0.4)/0.6` (Epic ≈ 0.46, Legendary ≈ 0.52, Mythic 0.58).
- **Inner frame line**: solid 1 px polygon stroke at inset `rim + 10` px from the card edge, tier color, opacity `0.75 − 0.25·w` (Mythic uses a prismatic gradient stroke). The frame line is **never dashed or broken**.
- **Foil sheen** (Legendary, Mythic): a `115deg` gradient, transparent 28% → rgba(255,236,200,.08) 44% → transparent 60%, over the whole face.
- Card face base: `linear-gradient(160deg,#18181b,#0f0f10)` with a radial edge darkening `rgba(92,60,24,.10+.38w)`.

Performance: generate the grain tile as a static data-URI SVG or a pre-generated PNG asset; share it across cards. Precompute polygons off the main thread on first render and persist them in a small in-memory LRU cache (key: `id:tier:W:H`). Unit-test determinism (same id → identical output string) and tier ordering (higher tier → more erosion area on average).

### 5.4 Card front layout (reveal size 334×640; grid size 300×460)

Everything uses card fonts (Cormorant Garamond italic + Manrope).

1. **Hero photo, full-bleed** from the top-left corner to the bottom-right corner of the hero zone, ending exactly where the stats begin. Hero height: **292 px (reveal)**, **196 px (grid)**. The photo is the user's scan image, `object-fit: cover`, with a bottom fade mask `linear-gradient(#000 76%, transparent)`, a top darkening overlay (`rgba(15,15,17,.94) → .5 at 26% → transparent 48%`) so the tier label stays readable on bright skies, and a soft vignette. Use a crop that keeps the car well inside the frame with scenery around it (the car should not exceed about 70% of card width). Mythic photo gets `filter: grayscale(.38) contrast(1.06)`; others get a very light `sepia(.12)`.
2. **Top row** (overlay on hero): tier label (caps, tier color) + six **rarity pips** (14×2 px, first N lit in tier color; N = 1..6). Right side: country (caps, muted) on the reveal card. On narrow-top shapes (Rare ticket, Mythic hexagon) lower the row and center it so it never touches the cut edges.
3. **Name block, left-aligned**, overlay at the bottom-left of the hero: make (caps, letter-spacing `.34em`, 10 px) above model (Cormorant italic, 66 px on reveal / 40 px on grid; reduce to 28–34 px when the model string is long). Reveal also shows "Berlinetta · years" or the registry's body/era line at the bottom right of the hero.
4. **Divider** (reveal): 1 px gradient line with a 6 px diamond in the center.
5. **Telemetry: five segmented bars**, each row = label (caps, 9 px) · bar · value. Bars are `repeating-linear-gradient` (3 px on / 2 px off), 5–6 px tall. Normalization (the existing product formula; do not change): top speed ÷ 440 km/h; power ÷ 1500 hp; 0–100 km/h mapped from 6.0 s (0%) to 2.0 s (100%); torque ÷ 1200 Nm; weight inverse mapped from 2200 kg (0%) to 800 kg (100%); clamp 0–100%. If a stat is null: show "Unavailable" and an empty track.
6. **Facts rows** (reveal only): Engine · Layout · Local scarcity (×multiplier); Years · Units built · Drive. Hide a cell whose value is unknown instead of inventing it.
7. **Footer**: "Serial NNNN" (caps, muted) and the XP reward in Cormorant italic (tier color). XP is the server value.
8. "Tap to flip" hint at the bottom center (inside the narrow bottom area of shield/hexagon shapes).
9. Foil sheen (Legendary, Mythic) over the whole face.

Grid cards show the same content at 0.52 scale; text is decorative at that size, so give each card an accessible name (`"Ferrari F40, Legendary"`) and make the card a real `<button>`.

### 5.5 Card back (same size, same seed, mirrored outline)
1. Top line: `APEX` (letter-spacing .42em) left, `No. <serial>` right (centered and shortened on Mythic).
2. Header: make (caps) + model (Cormorant italic, 60 px reveal / 28–34 px grid) on the left; on the right a **rarity dial**: an SVG ring of six 56-unit arc segments with 8-unit gaps (circumference ≈ 389.56 at r = 62 in a 150×150 viewBox), N segments lit in tier color, the number N in the center (Cormorant italic), "OF 6" below, tier name (caps, tier color) under the dial.
3. **Spec grid** (2 columns): Engine, Layout, Power, Torque, 0–100, Top speed, Weight, Built/units. Unknown → "Unavailable".
4. **Sighting** block: Spotted by (@handle), Where (the privacy-tier-safe location label, e.g. "Local area, approx."), When (relative time), **AI match** ("Certain ✓" only when the pipeline actually reports that; otherwise omit or show the real label; never show a green check you cannot justify).
5. **Local rarity**: label + band name ("Unknown / Emerging / Established / High confidence", mapping the four local-rarity confidence tiers) and the multiplier; below it a four-step bar with the matching number of steps lit.
6. **Market value**: "Unavailable" unless verified data exists.
7. A decorative barcode (repeating-gradient lines) built from the serial, and "Tap to flip back" at the bottom.

### 5.6 Flip, inspect and share
- **Flip** (timings in 4A.4): a `FlipCard` with two faces (`backface-visibility: hidden`), `rotateY(180deg)`, 600 ms. Apply glow filters to a **non-rotating wrapper**, not to the rotating faces (filters on rotating clipped elements flicker on some Android WebViews). Keep the existing "3D garage inspect modal" behavior (tilt/inspect) and re-skin it to host `FlipCard`.
- **Share to story (existing: html2canvas + native share)**: html2canvas does not reliably support `clip-path`, `mix-blend-mode`, SVG filters or CSS `filter`. Because the shape polygons are data, implement a **Canvas 2D export renderer** (`renderCardToCanvas(model, side)`) that draws the silhouette path, fibre band, face, photo, text and grain directly, then pass the canvas to the native Share plugin. Export at 1080×1920 with the card centered on `--bg`. Wait for `document.fonts.ready` first. Visually compare the export against the on-screen card for all six tiers and record the comparison images in the PR.
- **Reduced motion**: flip becomes a cross-fade.

### 5.7 Rendering performance budget
- Garage grid with 100+ cards must scroll at 60 fps on a mid-range Android device: virtualize (windowed list), `content-visibility: auto`, memoize by `id+tier`, no per-card filters, images sized to display size via Storage transforms or a cached thumbnail.
- Reveal/hero cards may use the full glow filter and grain.

### 5.8 ACCURACY REQUIREMENTS AND KNOWN FAILURE MODES (CARDS)

Reference images: `design-source/png/TiersTears.png` (fronts), `TiersBack.png` (backs), `CardTears.png` (reveal), `CardBack.png`, and the source files `source_dc/TiersTears.dc.html` and `TiersBack.dc.html` (read the polygons, clip-paths and layer order in them). A previous implementation looked "mid" because of the following mistakes. **Do not repeat them.**

| Failure seen before | Required behavior |
|---|---|
| Tier label and pips clipped by narrow shapes ("ARE" instead of RARE, "IC" instead of EPIC) | Lower and center the top row on Rare, Epic, Legendary and Mythic so it never touches a cut corner, notch or slope. Add a test that checks every text element's bounding box lies inside the inner face polygon, front and back, all tiers. |
| Back content overflowing the shaped bottom (rows cut off or hidden by the shield/hexagon/ticket corners) | Compute the usable width at each y from the polygon and lay out the back inside it. The "Local rarity" row and bar must be fully visible on every tier. Same bounding-box test. |
| Edges heavy and uniform (thick tan rim all around, wobbly even on Uncommon/Rare) | Clean edges have a **thin (about 1.2–2.2 px) border**. The pale torn-paper fibre appears **only** at erosion features and corner chips. Common is crisp and clean. Wear grows with tier as specified in 5.3; Mythic's top edge stays calm (`ctop`). |
| Fold bands very bright and vertical through every card | Folds are subtle soft bands (dark .22 / light .10 alpha, 16 px). Only `round(2·w)` of them, never a bright stripe. |
| Large empty gap between the stats and the footer | Use the front layout in 5.4 exactly: hero 196 px (grid) / 292 px (reveal), stats start at 204 px, reward row directly below the stats, serial near the bottom. No dead space. |
| Missing glow, foil sheen and Mythic prismatic frame; Mythic photo in full color | Apply the tier glow filters (5.2) on the single hero card, foil sheen on Legendary/Mythic, prismatic frame stroke on Mythic, and `grayscale(.38) contrast(1.06)` on the Mythic photo. |
| Wrong-car photos in the gallery (a Ferrari 458 labeled F40, a blue hypercar labeled Jesko Absolut, a visible number plate) | Gallery fixtures must show the **correct** car or a neutral outline placeholder labeled "Fixture". Never put a photo on a card for a different car. Never show readable plates in fixtures. Use `design-source/assets/` or outline placeholders. |
| Rarity dial numeral and "OF 6" tiny and unreadable | Dial 84 px (grid) with numeral about 44/150 of the dial height in Cormorant italic, "OF 6" 10/150, as in `TiersBack.png`. |
| Card labels in the UI font | Everything inside cards: Cormorant Garamond italic (display) + Manrope (text). Never Barlow inside a card. |
| Frame line partly broken or clipped | Solid 1 px inner frame, never dashed (5.3). |

**Property tests (required, in addition to visual comparison):** (a) determinism (same id, same polygons); (b) on a clean edge segment the distance between outer polygon A and inner polygon B is at most 2.5 px; (c) erosion area strictly increases Common < Uncommon < Rare < Epic < Legendary (Mythic ≤ Legendary because its tear intensity is 0.45); (d) bounding-box containment of every text node inside the face polygon on both sides, all tiers, grid and reveal sizes; (e) polygon validity (no self-intersection, at most 700 points per polygon); (f) hero zone height is exactly 196/292 px and the stats block starts at 204/302 px.

You do **not** need to replicate Python's random generator used to make the references. Use any seeded PRNG (for example mulberry32). The reference images define the **look and the properties above**, not exact pixels, because wear is seeded.

---

## 6. SCANNER → CARD PIPELINE (THE INTEGRATION)

Goal: after the Scanner (unchanged) resolves a car, the app produces the card using the new format and plays the reveal.

1. **Do not touch scanner modules.** Observe the existing outputs: the state machine reaching `RESOLVED`, the resolved result object, and whatever the current code already does to mint/insert the garage row (existing RPC/endpoint, idempotency key, `image_hash` dedupe). Discover how the current reveal is triggered (a store update, event, or navigation) and subscribe to the same signal from **new** code.
2. Create `src/features/card/adapters/scanResultToCard.ts` (pure, typed) that maps the existing resolved-result type and the garage row to `CardModel`. Cover with unit tests using recorded/fixture results including: full match, variant suppressed (<0.70), offline fallback match, specs partly unavailable, duplicate image hash, and **UNCERTAIN / FAILED / REJECTED** results.
3. **Mint timing and semantics must not change.** If today the garage row is created automatically on resolve, the reveal's primary button must read "View in garage" (not "Add to garage") and must not create a second row. If today the user confirms, keep that confirm. Record which case applies in `DECISIONS.md`.
4. **UNCERTAIN / FAILED / REJECTED**: show the existing honest messaging restyled in the new system (no card, no fake name, no "best guess"). Never render a card for a result that did not produce a minted row.
5. **Duplicate** (image-hash dedupe hit): show the existing card with a clear "Already in your garage" label; do not play the full unboxing.
6. **Reveal sequence** (existing 11-phase unboxing: blackout → card rise → rarity suspense ring → tier stamp → pressure shudder → horizontal split → energy streaks (14–38 by tier) → orbital ribbons → fireworks/flash → 3D flip → telemetry cascade → floating XP pills): keep the sequence and its tier-scaled intensity, but the card that rises is the new `CardFront` for that tier and shape. Reuse the existing synthesized sounds and haptics. Provide a **Skip** control and a reduced-motion path. End state = the reveal screen (section 8.3).
7. **Offline fallback result**: show the card with a small "Offline match" tag on the back; never claim "AI match: Certain".
8. After reveal, the new card must appear in Garage and may become the Home hero if it is the user's rarest.

---

## 7. NAVIGATION AND INFORMATION ARCHITECTURE

- Persistent **bottom bar** (84 px, gradient fade into `--bg`): **Home · Map · [Scan] · Feed · Garage**. The center Scan button is a 54 px circle, 1 px accent border, 38 px accent-filled inner circle, glow. Active tab: label in `--text`, 16×1 px accent tick at the top center; inactive: `--text-muted`. Labels caps 10 px, letter-spacing `.14em`.
- **Header** (Home): described in 8.1. Other tab screens use a simple title row (display font 30 px) with right-aligned 44 px icon buttons.
- Sub-screens (Settings, Blocked users, Roadmap) use a back-chevron header and hide the bottom bar.
- Drawers and sheets (Notifications, comments, share, report, block, quest) are modal layers with a scrim, focus trap, Escape/back-button close, and restore focus on close. The Android hardware back button must close the top layer first.
- Keep all existing deep links and routes. Add redirects if any route names change.

---

## 8. SCREEN SPECIFICATIONS

For each screen: build loading, empty, error and offline states. Use skeletons that match final layout. Dimensions below assume a 390 px wide viewport and must be fluid (use `min()`/`clamp()` and flex/grid; no hard-coded 390).

### 8.1 HOME (scrollable; `is_interactive` behaviors)

**Persistent header bar** (top 108 px incl. safe area, gradient `rgba(10,11,13,0→.94)` that fades in with scroll):
- Left: `APEX` wordmark (Barlow 600, 13 px, letter-spacing `.42em`) + a divider + city tag (caps 9 px; the user's current city from existing geolocation reverse-lookup, else "Local area"; never show exact coordinates).
- Right (each a 44×44 target): **streak pill** (amber flame icon with glow + "3d" style label from the real streak) → opens the existing Daily Streak & Rewards modal (streak counter, claimable bonus coins/XP, streak-freeze protections, claimed-day calendar, milestone multipliers); **bell** with an unread-count badge (accent fill, dark text) → Notifications drawer (8.6); **gear** → Settings (8.8).
- When the hero card has scrolled away, the left side cross-fades from the wordmark to a **pinned name button** (arrow-up icon + the rarest car's name in Barlow Condensed 21 px). Tapping it smooth-scrolls to top. (Do not hide the right-side icons.)

**Cockpit card** (glass, 76 px high, 20 px side margins): level badge (40 px ring, accent glow, "L{n}" in display font) · mastery title (display font 19 px: Rookie Scout / Street Spotter / Apex Hunter / Legendary Spotter, from the existing title system) · total XP (muted 11 px) · chevron · a 2 px progress bar to the next level. The whole card is one button → Driver Mastery Roadmap (all levels and unlocked perks; use the existing level table; do not invent perks).

**Hero card carousel — "Your rarest find"**: the user's rarest card (highest tier, then highest rarity score) centered at scale 0.80 of the 300×460 card, with the next two best cards peeking from the sides at scale 0.56, 62% opacity. Below it: caps label "Your rarest find", the car name (display font 30 px), tier label + XP at the right.
- **Scroll-linked behavior** (use `useScroll` on the scroller; `p = clamp(scrollY / 300, 0, 1)`):
  - hero scale = `0.80 − 0.36·p`; hero opacity = `1 − clamp((y − 280)/110)`;
  - side-card scale = `0.56 − 0.22·p`; side-card opacity = `0.62·(1 − clamp(1.15·p))`;
  - header background alpha = `clamp(y/140)·0.94`;
  - wordmark opacity = `1 − clamp((y − 320)/50)`; pinned-name opacity = `clamp((y − 340)/60)`, enabled for pointer events only when y > 360.
  - Compute thresholds relative to the hero's measured height at runtime so they hold on other screen sizes; the numbers above are for a 390×844 reference.
- Tapping the hero opens the card inspect modal (flip). Swiping horizontally cycles through the top cards.
- **Empty state** (no cards yet): no sample cards. Show an honest panel — "Scan your first car to mint your first card" — with the primary scan button.

**Daily spotlight + scanner hero**: glass card with accent-tinted border. Caps label "Daily spotlight" (accent), live countdown "Resets in HH:MM:SS" (tabular numerals, computed from the real reset time), objective title (display font 26 px, from the real daily objective), progress bar + "n / m spotted", then a full-width primary button "OPEN AI SCANNER" (52 px, accent fill, dark text) that opens the Scanner.

**Nearby discoveries**: caps label + "Map radar →" link (44 px target, jumps to Map). Horizontal scroller of spot cards (210 px wide; 112 px media with rarity badge top-left; make caps, model in display font 18 px; "@handle · city"). Photos come from real posts/scans that the privacy tiers allow; respect delays. Empty state: "No spots near you yet."

**Quests & missions hub** (segmented control with two tabs):
- **Quests** tab with filters All / Normal / Hard / Extreme (underline style). Rows: a 3 px colored stripe (Normal `--success`, Hard `--warn`, Extreme `--danger`), difficulty caps label, title, and right-aligned reward (XP and coins). Tapping a row opens the **Timed Quest Challenge modal**, from which the user can launch the Scanner with that quest actively targeted. Show a real countdown for timed (Extreme) quests.
- **Daily missions** tab: checklist rows (Daily check-in, Spot 3 vehicles today, Spot a German manufacturer, …) with the real mission list. The Daily check-in row shows a **Claim +N XP** button; claiming calls the existing idempotent claim endpoint, then the row becomes a green check with strikethrough. Completed rows show a green check + strikethrough.
All reward numbers are server values.

**Old Home elements that must be gone:** the "01 BEGINNER" level strip, the "Daily Drop" card with the "?" shield, the "Recent finds" row with the dashed "Card #001" slot, the white "Quests / Missions" pill, white pill buttons and the white camera button. Compare against `design-source/png/Main.png`, `Main_scrolled.png`, `Main_scrolled_far.png` and `Main_full_length.png`, and read the scroll formulas in `source_dc/Main.dc.html`.

### 8.2 SCANNER (skin only; logic untouched)
Full-bleed camera preview. Overlays are **read-only views of the existing state machine and analysis overlay**:
- Top bar: `APEX` wordmark left, "N scans left" right (value from the existing daily-cap counter).
- Status chip below the top bar (caps, accent when locked): map one-to-one to existing states — SEARCHING → "Searching", TARGET_LOCKED → "Target locked", CAPTURING → "Capturing", ANALYZING → "Analysing".
- Reticle: four 26×26 px corner brackets, 1.5 px accent, drawn at the **existing reticle geometry** (do not change detection). The scene engine's reticle suppression on blank scenes stays.
- **Callout labels with leader lines**: show them **only** for zones the AI actually returned for this scan and only if a real position exists (zones: headlights, front intake/grille, hood, front aero/splitter, side architecture, greenhouse/roof, rear architecture, exhaust). If there is no real position data, omit callouts. The mockup's "Rear wing / Pop-up headlights" labels were illustrative, not real.
- **Analysing panel** (bottom, glass `rgba(10,11,13,.84)`, radius 8, 20 px padding, **card font system**): caps "Analysing" (accent) + "n / 5" muted; five 2 px segments (lit = accent) mapped to the existing 5-step progressive overlay; headline in Cormorant Garamond italic 24 px that reflects the real current step text; sub-line "A name appears only when the match is certain." (Manrope 11 px, muted).
- Bottom: 76 px shutter ring (1.5 px `--text` border, 58 px filled circle) bound to the existing capture action.
- Never display a car name until the existing pipeline reports a resolved result. Never display fake progress that is not tied to real state transitions.
- On RESOLVED → hand off to section 6 (mint → reveal). On UNCERTAIN/FAILED → restyled honest message and retry.

### 8.3 CARD REVEAL (post-scan)
Top caps "NEW FIND" (tier color). The card (334×640) at full size with full glow filter, grain, foil and a few small glowing specks outside the card edge (decorative, `aria-hidden`). Below: primary "VIEW IN GARAGE" / "ADD TO GARAGE" (per section 6.3; accent fill, dark text, 52 px, flex 1) and secondary "SHARE" (outline, 100 px wide). Tap the card to flip (5.6).

### 8.4 GARAGE
- Header row: display-font title "Garage" + muted count ("N cards"); right: search and sort icon buttons (44 px).
- **Filter chips** (horizontal scroll, 32 px pill inside a 44 px target): All · Mythic · Legendary · Epic · Rare · Uncommon · Common, each with a 7 px tier-color dot. Selected: `--accent-soft` fill + accent border + `--text`. Show real per-tier counts.
- Summary line: caps "Rarest · <tier>" left, filter summary right.
- **Grid**: 2 columns of mini cards, each a 156×240 slot (the 300×460 card at scale 0.52), gap 18 (rows) × 22 (columns), sorted by rarity descending by default (sort options: rarity, newest, make A–Z). Windowed.
- Tapping a card opens a **bottom sheet**: tier label (tier color), car name (display font 28 px), rows: **Inspect card** (opens the flip/inspect modal), **Share to story** (5.6), **Delete card — restorable for 3 days** (danger color; uses the existing soft-delete). After deletion the card leaves the grid and the "Recently deleted" row updates.
- **Recently deleted** row at the bottom ("N cards · 3 days to restore"): opens a list where each item can be restored (existing restore function) until the grace period ends.
- **Empty state** (per filter): "No cards in this tier yet. Scan a car to mint one." **Empty state** (no cards at all): scan CTA. Never show sample cards.

### 8.5 FEED
- Title row: display-font "Feed" left, **Upload** (plus icon + caps label, accent) right → the existing standalone media post composer, re-skinned (photo or video; toggles: show location, allow comments, start a hunt (only for Uncommon+ per existing rule)).
- Vertical list of posts (edge-to-edge, hairline dividers). Each post: avatar (initial or photo), @handle, "city · time"; **Follow / Following** pill (30 px visual, 44 px target; accent fill when "Follow", outlined when "Following"); **⋯ menu** (44 px).
- Media: photo or video (video has a centered 56 px play button and a duration chip). Rarity badge top-left. Use the existing LRU preload cache and the existing 120 fps "paper throw" swipe physics: keep the direct-DOM touch handling for the swipe/throw; restyle only. Do not replace it with React state-driven animation.
- Actions row: **Like** (heart outline → filled accent, count), **Comment** (opens the comments sheet; nested comments exist today), **Share** (existing share sheet: story, friend, copy link). Caption (`@handle` bold + text), "View all N comments".
- **⋯ menu sheet**: Report post → reason list (wrong car or model, spam or scam, inappropriate content, stolen photo, shows a plate or private location) → confirmation "Report sent"; Block @handle → confirm sheet ("They won't see your posts or find you, and you won't see theirs. You can undo this anytime.") → the post collapses to "You blocked @handle · Undo".
- **Backend caveat (ask before doing):** project notes list the report/block backend as a pending proposal. Wire these controls to existing endpoints if they exist. If they do not, build the UI behind a feature flag (`FEATURE_REPORT_BLOCK`), do not create database migrations or endpoints without approval, and log it in `OPEN_QUESTIONS.md`. The same applies to follow/like/comment if any backend is missing: use what exists (friends/follow tables, post_likes, comments).
- Optimistic updates for like/follow with rollback on failure; double-tap-to-like with the existing particle burst and haptics.

### 8.6 NOTIFICATIONS & HUNTS DRAWER
Opened by the header bell: a bottom drawer filling about 88% of the height, `--surface`, rounded top (18), accent hairline top border, drag handle.
- Header: display-font "Notifications", caps "N new" (accent) while unread exist, and a **Mark all read** text button.
- Tabs (underline): **All · Hunts · Community**.
- **Live hunts** (shown in All and Hunts): cards with a 68 px thumbnail (real photo of the target car when allowed), tier + distance caps label (tier color), headline (display font 19 px), "Hunt open · MM:SS left" countdown in accent, and a **Join** button (accent). Respect the existing hunt rules (Uncommon+ triggers, 5-minute countdown, 1–3 km geofence, first to verify wins +300 XP). Unread items show a small glowing accent dot.
- **Community** (All and Community): rows with avatar, text (likes, comments, new followers with a **Follow back** pill, mentions), relative time and, for posts, a 44 px thumbnail.
- Data: hunts from `hunts`/`hunt_participants`, social events from existing tables and Realtime. If a notification store does not exist, derive from existing tables via a read-only view or ask before adding schema (log in `OPEN_QUESTIONS.md`).
- Push notifications (existing plugin) deep-link into the same drawer entries.

### 8.7 DRIVER PROFILE / MASTERY ROADMAP / STREAK / QUEST MODAL
No mockups exist for these. Build them from the design system using the same patterns (glass panels, hairlines, display-font headings, accent for progress). Keep all existing functionality: Roadmap lists every level with unlocked perks; Streak modal shows the claimed-day calendar, claimable bonus, freeze protections and milestone multipliers; Timed Quest modal shows quest details, reward, countdown and "Launch scanner". Record layouts in `DECISIONS.md`.

### 8.8 SETTINGS (Profile & Preferences)
Back-chevron header + display-font "Settings". Single scroll, rows 60 px min, hairline separated:
- **Profile**: 68 px avatar (accent ring + soft glow), **Username** field (`@` prefix, 44 px input, real validation and uniqueness check with the existing profile update), **Driver title** row (shows current title in accent; expands inline into the list of **unlocked** titles with a ✓ on the selected one; locked titles are disabled with their unlock level).
- **Preferences**: **Speed units** segmented KMH / MPH (affects every speed shown, including cards; store in the existing preferences storage); **Sound effects** and **Haptics** switches (`role="switch"`, 46×26 track, 20 px knob; wire to the existing soundboard and haptics toggles).
- **Privacy**: "Who can see where you spotted a car" radio group — Exact location (15-minute delay) · Approximate area (district level, 5-minute delay) · Hidden — mapped to `exact_delayed_15`, `approx_delayed_5`, `private_hidden`; **Allow comments** switch; **Blocked users** row with the real count and a list screen (unblock).
- **Appearance**: keep the existing theme/accent picker (7 themes).
- **Account**: Sign out; **Delete account** (danger) with a confirmation step calling the existing `/api/account/delete`; "Apex · Beta" footer plus the existing Beta label, consent text and admin AI Control Center entry (admin only). Keep Play Integrity/emulator-tamper behavior untouched.

### 8.9 MAP
Restyle only. Dark Leaflet canvas stays (custom "asphalt" tiles), pooled DivIcon markers: **photo thumbnails bordered by rarity color**, live pulsing GPS beacon, 3-phase fly-in on city search, geofenced hunt circle (dashed accent), in-zone blur screen. The bottom sheet for a selected spot/hunt shows thumbnail, caps "Last spotted · <tier>", car name (display font), distance and time, and a primary "JOIN HUNT · MM:SS" button when a hunt is open. Search field: "Search a city". Marker coordinates obey privacy tiers.

### 8.10 SCREENS WITHOUT MOCKUPS
Auth/onboarding (Google Sign-In + email OTP, persona picker, permission screens, welcome ceremony), friends/DMs/profile inspector, leaderboards (global/country/city/friends), badges, admin AI Control Center, boot splash/error screen. Re-skin with tokens and patterns above. Keep all behavior. For the boot splash/error/watchdog in `index.html`/`main.tsx`, change only visual styling (colors/fonts) and verify the 7-second watchdog and storage-preload bound still work.

### 8.11 BRAND: LOGO, APP ICON, SPLASH
Files are in `design-source/logo/` (SVG and PNG). Use them exactly; do not redraw the mark.
- Replace the in-app header wordmark/logo with the horizontal lockup (mark + outlined `APEX`; 24 px tall in the header; below 24 px use the mark alone).
- Replace the Android launcher icons (including adaptive icon: foreground = mark scaled into the central 66% on a `#0a0b0d` background layer; monochrome layer = single-color mark), the splash/boot screen mark, the PWA/web favicons and manifest icons, and any in-app logo usage. Generate density-specific assets from the SVG/PNG (do not hand-edit native resources beyond icons/splash).
- Colors: chevron `#eeeeec`, racing-line arc `#ffd23f`, background `#0a0b0d`. Clear space = height of the arc. Do not add gradients or glows to the mark.
- Android native files live in an untracked `android/` folder: back it up first, list every file you change in `PROGRESS.md`, and never touch signing configs, keystores, Play Integrity or the Capacitor plugin configuration beyond icon/splash resources.
- Do not change the app name, package id or store listing. Raise the trademark/name question in `OPEN_QUESTIONS.md`.

---

## 9. COMPONENT AND FILE STRUCTURE (SUGGESTED)

```
src/ui/              tokens.ts, theme.css, Button, IconButton, Chip, Segmented, Toggle, Radio,
                     Sheet, Drawer, Modal, Avatar, ProgressBar, Dial, Pips, Skeleton, Toast
src/features/card/   shapes.ts, wear.ts (seeded generator + cache), CardFace, CardFront, CardBack,
                     FlipCard, MiniCard, CardReveal, renderCardToCanvas.ts, adapters/
src/features/home/   Header, Cockpit, HeroCarousel, Spotlight, Nearby, QuestsHub
src/features/garage/ GarageScreen, FilterChips, CardGrid, CardSheet, RecentlyDeleted
src/features/feed/   FeedScreen, Post, PostMenu, CommentsSheet, ShareSheet, ReportFlow, BlockFlow
src/features/notifications/ NotificationsDrawer, HuntCard, CommunityRow
src/features/settings/ SettingsScreen, TitlePicker, PrivacyPicker, BlockedUsers
src/features/scanner-ui/   (NEW presentational files only; imports protected modules read-only)
```
Rules: no new heavy dependencies (justify any in `DECISIONS.md`); no inline hex colors; no component over ~300 lines; all public components typed; storybook or a `/dev/ui` gallery route (dev-only) showing every primitive and all six card tiers on both faces.

---

## 10. ACCESSIBILITY (REQUIRED)
- WCAG AA contrast for text (check `--text-muted` on `--bg` and `--surface`; check `--on-accent` on accent for every theme).
- Every interactive element is a real `<button>`/`<a>`/`<input>` with an accessible name; icon-only buttons have `aria-label`; switches use `role="switch"` with `aria-checked`; radio groups use `role="radiogroup"`.
- Visible focus rings (2 px accent outline, 2 px offset) for keyboard/switch-access.
- Sheets/drawers: focus trap, `aria-modal`, return focus, Escape/back closes.
- Cards: expose a concise text summary (`aria-label`), decorative layers `aria-hidden`.
- Respect reduced motion, system font scaling up to 200% without clipping, and RTL-safe layout where feasible.
- No information conveyed by color alone (rarity also has text and pip count).

---

## 11. COPY AND TONE
Short, confident, factual. Caps micro-labels. Honest empty states ("No cards in this tier yet. Scan a car to mint one."). Never anthropomorphize the AI. Uncertainty is stated plainly ("A name appears only when the match is certain."). Centralize strings in one file to allow future localization.

---

## 12. FEATURE PARITY — THE 13 EXISTING MODULES MUST SURVIVE
1 Auth/onboarding · 2 Scanner (logic untouched) · 3 AI pipeline (untouched) · 4 Card reveal (re-skinned) · 5 Collectible card (new format) · 6 Dynamic local rarity (display only) · 7 Privacy pipeline · 8 Home HUD (quests, missions, streak) · 9 Social feed (paper-throw physics) · 10 Social graph (friends, DMs, profiles) · 11 Map and hunts · 12 Gamification (levels, XP, leaderboards, badges, soundboard) · 13 Settings/admin (themes, avatar cropper, AI Control Center, Play Integrity). Each must be mapped in `PARITY_MATRIX.md` and verified present in the new UI before the old UI is deleted.

---

## 13. DELIVERY PLAN (PHASES, GATES, PRs)

Never delete the old UI until the final phase. Build the new UI in parallel behind a flag `NEW_UI` (default off while building), then flip the default when parity and tests pass, then remove the old code in a separate final PR. Each phase ends with a gate; do not start the next phase until its gate passes, the motion rows from section 4B for that phase's screens are implemented or explicitly reported, the screens of that phase have a clean `docs/ui-migration/visual-diff/<screen>.md` (section 0A), and `npm run check:protected` is clean.

- **P0 Preflight** (section 3).
- **P1 Tokens + primitives + fonts + motion tokens + dev gallery.** Gate: typecheck/lint/build pass; gallery renders (including every button/control motion in 4A.3); reduced-motion behavior verified; contrast checks pass; bundle size delta recorded.
- **P2 Card system** (shapes, wear generator, Front/Back/Flip/Mini, canvas export). Gate: determinism + tier-order unit tests; visual snapshots for 6 tiers × 2 faces × 2 sizes; export-vs-screen comparison images; perf test on a 100-card grid; sheen/glow-pulse/flip/entrance/reveal motion implemented per 4A.4 and verified clipped to the card shape.
- **P3 Scan → card adapter + reveal.** Gate: adapter unit tests incl. uncertain/failed/duplicate/offline; e2e: scan fixture → card appears → garage updated; scanner regression suite identical to baseline; protected diff clean.
- **P4 Garage.** Gate: filters/sort/search, soft delete/restore, empty states, windowing perf.
- **P5 Home** (header, cockpit, hero carousel + scroll behavior, spotlight, nearby, quests/missions, claim). Gate: scroll thresholds verified at 3 viewport sizes; claim idempotency verified.
- **P6 Scanner skin.** Gate: state-machine mapping test (every state renders correct chip/panel); **no** edits to protected files; scanner regression suite identical to baseline.
- **P7 Feed** (+ flags for any missing backend). **P8 Notifications drawer. P9 Settings. P10 Map. P11 Remaining screens (8.10) and brand/logo (8.11).**
- **P12 Cutover:** flip `NEW_UI` default on; run the full suite; run `check:protected`; remove old UI in a separate PR only after sign-off.

Commit hygiene: small commits, conventional messages, one concern each. Do not mix refactors with feature work. Do not reformat unrelated files.

---

## 14. EVIDENCE RULES (NO CLAIMS WITHOUT PROOF)
- Never state that a test passed, a build succeeded, a screen was verified on a device, or a metric improved unless you ran it and can paste the command and its output summary into `docs/ui-migration/PROGRESS.md`.
- If you could not run something (no emulator, no network, missing env), say exactly that and list it under "Not verified".
- Do not invent benchmark numbers, accuracy numbers, or screenshots. The project has a history of withdrawn unverified figures; treat any unmeasured claim as a defect.
- Keep `PROGRESS.md` updated after every phase: what changed, tests run (with results), screenshots, protected-diff result, open questions.

---

## 15. FINAL VERIFICATION (RUN BEFORE ANY MERGE REQUEST)
1. `npm run check:protected` → must print **no** protected paths. Also re-verify `PROTECTED_CHECKSUMS.txt` (all hashes identical to Phase 0).
2. Compare `git diff --name-status <BASE_HASH>...HEAD` against `PROTECTED_FILES.md` manually as a second check. **If any protected file appears, revert exactly those changes** (`git checkout <BASE_HASH> -- <path>`), rerun everything, and note it in `PROGRESS.md`.
3. `npm run test:scanner` → output must match the Phase 0 baseline (same pass/fail set; no new failures; no skipped tests that were previously run).
4. Full unit/integration/e2e suite, typecheck, lint, production build, Android debug build (if tooling exists). Paste results.
5. **Visual fidelity:** every screen has a `visual-diff` file with no unexplained deviations from the reference PNGs, and every card property test in 5.8 passes. Motion checks from 4A.8 and the coverage tests in 4B pass, and the "Motion coverage" table in `PROGRESS.md` is complete. Visual regression: all six tiers on both faces; every screen in this brief in default, empty, loading and error states.
6. Manual script on a real device or emulator if available: scan → reveal → flip → garage → share export → delete/restore → feed like/follow/report/block (flagged) → settings toggles → notifications drawer → home scroll behavior. If unavailable, mark "Not verified on device".
7. Bundle size, first-contentful-paint and 60 fps scroll measurements vs baseline.
8. Update `PARITY_MATRIX.md`: every row complete.

**Do not merge or release** until steps 1–3 are clean and all scanner regression tests pass. The merge/release decision belongs to the owner, not to you.

---

## 16. OPEN QUESTIONS TO RAISE (DO NOT ASSUME)
1. Does the current flow mint the garage row automatically on resolve, or after user confirmation? (Controls the reveal button label.)
2. Do report/block, notifications and follow endpoints exist? If not, which pending proposals cover them?
3. Is a `confidence` value exposed by the scan result that can truthfully drive the "AI match" label?
4. Where do spot/post photos get thumbnails (Storage transforms available)?
5. Is the existing level table 1–50 or 1–100 for the roadmap screen?
6. Which Android WebView minimum version must be supported (affects `clip-path`, `backdrop-filter`, `content-visibility`)?
7. Is there a CI where `check:protected` can run as a required check?
8. Screen/tab transition style is unspecified; the default is a 150 ms content cross-fade. Confirm or provide a different style.
9. Confirm the proposed items in section 4B (delete fade-out, blocked-post collapse, title-list expand, progress-bar fill, button error shake).

---

## 17. APPENDIX A — QUICK REFERENCE
- Reference mockup sizes: phone 390×844; card grid 300×460 (scaled 0.52 → 156×240); card reveal 334×640; hero heights 292 (reveal) / 196 (grid).
- Rarity pips: Common 1 … Mythic 6. Base XP: Common 100, Uncommon 200, Rare 400, Epic 700, Legendary 1200, Mythic 2500 (final XP = server value after local scarcity ×0.90–1.50).
- Local rarity bands: UNKNOWN (<15 sightings), EMERGING (15–49), ESTABLISHED (50–199), HIGH_CONFIDENCE (≥200).
- Hunts: Uncommon+ only, 5-minute countdown, 1–3 km radius, first to verify +300 XP.
- Quest difficulty colors: Normal `#7fae94`, Hard `#d9a441`, Extreme `#e0909e`.
- Accent `#ffd23f` on dark with `#0a0b0d` text; Legendary gold `#c8a97a`; Mythic `#efe6da` with prismatic `#e9c9d9 / #9fd0e8 / #c9b8f0`.

## 18. APPENDIX B — DEFINITION OF DONE
- New UI replaces every old screen with full feature parity.
- Every scanned car produces a correctly shaped, aged, glowing card (front and back) in the new format, from real data only.
- Scanner AI files are byte-identical to the Phase 0 baseline; scanner regression suite matches baseline.
- Motion implemented per section 4A and applied on every screen per the section 4B coverage map (unapplied items reported, no pointer/device tilt); accessibility, performance and evidence requirements met; `PROGRESS.md`, `DECISIONS.md`, `OPEN_QUESTIONS.md`, `PARITY_MATRIX.md` complete.
- Nothing merged or released by you.

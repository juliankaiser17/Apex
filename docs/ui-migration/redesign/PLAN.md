# Apex redesign: plain, light, Manrope (branch ui/redesign-light)

## Context
The owner sent a redesign document asking for a calmer app:
- **Colour and background:** light mode by default; solid white or black backgrounds; black and white as the main colours, with yellow `#ffd23f` only as an occasional highlight; no glow, sparkle or gradient anywhere.
- **Type:** one soft sans-serif font. Owner picked **Manrope**, used everywhere; the random bold and italic serif goes.
- **Home:** no yellow gradient circle, bigger text, fewer rounded boxes. Keep the card carousel and the garage view, but remove the lag.
- **Scan animation:** simpler. Remove "target locked", "3/5 analysing", and the part tags and arrows.
- **Camera button:** no gradient.
- **Cards:** plain and monochrome with subtle yellow, slightly smaller. Owner picked **sample A, "Photo on top"**: white card, 1 px border, the photo on top, a small-caps make, a bold model name, three thin black stat bars, and a rarity dot with XP. Mythic gets a yellow border and dot.
- **Light mode is phased:** screen by screen, with dark kept as a switch in Settings.

This overrides CLAUDE.md hard rule 1 ("port the design pack 1:1") and rule 8 (fonts) for these points. That is recorded as decision **D49**. The design pack stays the spec for layout and flows where the owner's document says nothing.

## Rules (unchanged)
- **Branch:** new branch `ui/redesign-light` from the current tip of `feature/card-corrections`, so it carries the photo fix and the corrections. Record the start commit in `PROGRESS.md`.
- **Leave alone:** the uncommitted files already in the working tree (`.gitignore`, the visual-diff PNGs, `ios/.../Package.swift`, and the untracked folders).
- **Protected files are never edited:** `ScannerModal.tsx`, `useScannerStateMachine.ts`, `AiControlCenterModal.tsx`, `useApexStore.ts`, `src/ai-engine/**`, `api/analyze*`, etc. If a change would need one, stop and ask.
- **Git:** commit locally after each phase, staging explicit paths only. No push, no deploy.
- **Testids:** keep every `data-testid` that the scanner contract (`PROTECTED_FILES.md`) or the e2e tests use.

## Phase 0: setup and records
- Create the branch and record the commit hash.
- Write `DECISIONS.md` D49 (the owner's redesign overrides) and a `PROGRESS.md` section with the phase list.
- Update rules 1 and 8 in `CLAUDE.md` and `CLAUDE_UI_RULES.md` to point at D49 (new fonts and colours).
- Save the approved card sample as `docs/ui-migration/redesign/card-samples.html`, the visual reference for phase 4.
- Take "before" screenshots at 375 px of home, garage, card detail, scan overlay (dev mount), tab bar and settings. Save them in `docs/ui-migration/visual-diff/redesign/before/`.

## Phase 1: theme, colours, font (the foundation)
**Theme system:**
- `data-theme="light|dark"` on `<html>`, light by default.
- The choice is saved per device and set early in `index.html` so nothing flashes.
- A Light / Dark switch goes in `AppearanceSection` (`src/features/settings/SettingsExtras.tsx:51-61`).

**Tokens:** one set of CSS variables in `src/index.css` `:root` with `[data-theme=dark]` overrides. `src/ui/theme.css` and `src/ui/tokens.ts` mirror them, and `src/utils/designTokens.ts` reads the variables instead of hard-coded hex.

| Token | Light | Dark |
|---|---|---|
| background | `#ffffff` | `#000000` |
| surface | `#f3f3f1` | `#111111` |
| line | `#d9d9d6` | `#2a2a2a` |
| text | `#111111` | `#ffffff` |
| muted text | `#555`–`#666` | matching dark values |
| accent | `#ffd23f` (highlights only) | `#ffd23f` (highlights only) |

**Rarity** (`src/utils/rarity.ts`): a name plus a dot colour. Lower tiers use grey shades, legendary uses `#c8a97a` and mythic uses `#ffd23f`. Rarity no longer uses glow colours.

**Font:**
- Manrope everywhere. It is already self-hosted in `src/ui/fonts.css`.
- Point the `font-apex-*` utilities (`src/index.css:219-222`) and `CARD_FONT_FACES` (`src/ui/fonts.ts:34`) at Manrope.
- Remove the Barlow and Cormorant loading (`index.css:5-31`, `index.html` links).
- Weights 400 / 500 / 600 / 700 only, no italics.

**Contrast:** update `scripts/ui-migration/check-contrast.mjs` to check both themes.

**Phasing:** screens not yet converted keep working in dark (they read the tokens, or they are listed in `PROGRESS.md` as "still dark").

## Phase 2: Home
**Remove the decoration:**
- Remove `AmbientGlow` (`src/components/home/AmbientGlow.tsx`, the yellow circle) and `HeroCardAura` from `HomeScreen.tsx`.
- `AmbientBackground.tsx` becomes a solid background.

**Simplify the layout (`HomeScreen.tsx`):**
- Fewer boxed panels; sections are separated by spacing and thin lines.
- Bigger headings and numbers.
- Same content and the same data.

**Carousel lag (`HeroCardCarousel.tsx`):**
- Render only the visible card and its neighbours.
- Remove blur, filter and shadow effects.
- Pause animation when off screen (`usePauseOffscreen`, already in the codebase).
- Memoize the cards.
- Move cards with `transform` only.
- Measure frame time before and after in the browser pane (Performance trace), and report the numbers.

## Phase 3: tab bar camera button and scan overlay
**Camera button** (`src/components/common/TabBar.tsx:61-81`): a solid round button, black on light and white on dark, with no gradient, glow or pulse.

**Scan overlay** (unprotected files only: `ProgressiveAnalysisOverlay.tsx`, `ScanningReticle.tsx`, `HunterOverlay.tsx`):
- **Remove:** the "Target locked" text, the "3/5" step counter, the part tags and arrows, sparkles and glow.
- **Keep:** four thin corner marks, one progress line and one short Manrope status line ("Analysing…").
- The props and testids that the protected `ScannerModal` passes in stay the same. Only the drawing changes.
- Update the e2e assertions that look for the removed text.

## Phase 4: cards (sample A)
**`RelicCard.tsx`**, per `card-samples.html`:
- a white (dark: `#111`) card with a 1 px border and a 14 px radius;
- the user's photo on top;
- the make in small caps, the model in bold;
- three 4 px black (dark: white) stat bars;
- a footer with the rarity dot and name, plus XP;
- mythic gets a yellow border and dot, legendary a `#c8a97a` dot.

**Keep:** the "Owner-identified" tag, the "Est." label, "Specs unavailable", the "Wrong car?" button, "Correction pending", and every testid.

**Remove:**
- `TornFrame`, `CardSparkles` and their glow from the card;
- the old serif and italic.

Leave the files in place if anything else imports them.

**Size:** about 12% smaller on the reveal, the detail view and the garage grid, so the garage grid fits one more row.

**Same component everywhere:** `DiscoveryReveal.tsx`, `Card3DDetail.tsx` and the garage grid all use the updated card. The 3D tilt on the detail view stays, with no shine layer.

## Phase 5+: the remaining screens, one per commit
Garage, profile, leaderboard, quests and hunts, store and paywall, onboarding and sign-in, settings, then modals and sheets.

For each screen:
- move it to tokens (light by default);
- remove gradients, glows, sparkles, blur and drop shadows;
- make all text Manrope.

A grep list (`gradient|glow|blur|drop-shadow|sparkle|italic|Cormorant|Barlow`) is kept in `PROGRESS.md` and ticked off. Protected files on that list (`ScannerModal.tsx`, `AiControlCenterModal.tsx`) are only reported, never edited. Whether they need a later approved change is logged in `OPEN_QUESTIONS.md`.

## Verification (each phase, shown with real output)
- **Code checks:** `npx tsc -b`, lint, and `npm run build` with the bundle audit (never while e2e is running).
- **e2e:** `UI_E2E_PART=1` and `UI_E2E_PART=2` of `scripts/ui-migration/test-ui-e2e.mjs`, all passing.
- **Contrast:** `check-contrast.mjs` passes for light and dark.
- **Protected files:** `npm run check:protected` is OK, and `git diff --name-only` against `PROTECTED_FILES.md` is empty.
- **Scanner:** the offline scanner regression (`npm run test:scanner`) equals the 12/15 baseline.
- **Screenshots:**
  - "After" screenshots at 375 px in light and dark sit next to the "before" ones in `docs/ui-migration/visual-diff/redesign/`.
  - Cards are compared with `card-samples.html`.
  - The home carousel frame-time numbers are compared before and after.
- **Records:** `PROGRESS.md` is updated, and there is one local commit per phase.

## Not in this plan
Replacing `VITE_CARD_CORRECTIONS` with a server-driven flag. That was offered separately and the owner has not decided.

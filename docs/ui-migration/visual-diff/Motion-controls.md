# Visual diff: P1 primitives and controls (dev gallery)

**What is compared:** the dev gallery (`/dev/ui`, 390 px wide at 2x, offline) against crops of the reference PNGs.
- Motion board demos: `png/Motion.png`.
- The same controls rebuilt in their screen context: `png/Main_full_length.png`, `png/Settings_full_length.png`, `png/Feed.png`.

**Regenerate:** `node scripts/ui-migration/capture-p1-visual.mjs`. Reference on the left, gallery on the right.

**Captured:** 2026-11-13, at the P1 commit (d) working tree (after the line-height fix below).

## Screens (owner request: buttons, chips, tabs, toggles, segmented control where they appear in Main, Settings, Feed)
| Comparison | Image | Result |
|---|---|---|
| Settings: Preferences (speed units, sound effects, haptics) and Privacy (radios), Allow comments | [settings-preferences-privacy.png](p1/settings-preferences-privacy.png) | Match: segmented, switches, radios, row heights, hairlines, type. |
| Home: Quests & missions segmented tabs, difficulty underline tabs | [main-quests.png](p1/main-quests.png) | Match: glass container, thumb, 44 px items, underline under "All", accent text. |
| Feed: post header (avatar, Follow pill, more) and like | [feed-post-header-like.png](p1/feed-post-header-like.png) | Match for header and like. Comment and share icons are not P1 (see deviations). |

## Motion board demos
| Demo | Image |
|---|---|
| Button · press, load, success (plus error, disabled, outline) | [motion-button.png](p1/motion-button.png) |
| Press feedback · primary, outline, icon | [motion-press.png](p1/motion-press.png) |
| Like · pop + burst | [motion-like.png](p1/motion-like.png) |
| Scan button · idle breathing | [motion-scan.png](p1/motion-scan.png) |
| Switch · segmented · chips | [motion-controls.png](p1/motion-controls.png) |
| Bottom sheet · slide + scrim | [motion-sheet.png](p1/motion-sheet.png) |
| Loading · skeleton shimmer | [motion-skeleton.png](p1/motion-skeleton.png) |

Motion itself (timings, easing, reduced motion, pause) is verified by `npm run test:ui:e2e` (18 tests), not by these still images.

## Deviations (all allowed or deliberate)
1. **Gallery framing:** no screen header, safe area or bottom bar. The Settings and quests crops are flush left (no 24 px screen gutter), because the gallery shows the controls only; the gutter belongs to the screens (items 1 and 8c).
2. **Feed comment and share icons are missing** next to the like: they belong to the Feed post (item 14), not to a P1 primitive.
3. **Settings icon button:** a Lucide gear (1.6 px stroke) instead of the board's "⚙" text glyph (brief §4.4: Lucide icons, no emoji or glyph icons).
4. **Motion board units control:** uses the Settings screen's sizes (36 px items, 16 px padding) rather than the board's 64×34 demo segments, with the board's sliding thumb (D-P1-7).
5. **Gallery-only extras:** the Error, Disabled and Share buttons in the button demo, the "Scanner open" chip in the scan demo, and the Replay controls (brief 4A.8).
6. **Motion.png is a 1x board:** its crops are scaled 2x and look soft; sizes compare correctly.
7. **Avatar background:** token `--surface-raised` `#1b1d21` instead of Feed's `#1d1d21` (2/255; D-P1-7).

## Fixed because of this comparison
- **Line height:** the new UI's base line height was 1.45; the mockups use the browser default. Settings rows had 2–3 px more space between title and description. `src/ui/base.css` now uses `line-height: normal`; places that use 1.45 in a mockup set it explicitly.
- **Feed demo framing:** the full-bleed demo was clipped by the element screenshot; the capture now uses the demo's own frame (`data-shot`).

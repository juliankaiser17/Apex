# Visual diff: post composer (work queue item 7; fix brief F07; `png/PostComposer.png`)

Script: `node scripts/ui-migration/capture-composer.mjs` (offline; NEW_UI and COMPOSER_EXTRAS on; signed-in FIXTURE
user in London, Settings › Location approximate; a FIXTURE Legendary Ferrari F40 in the garage; opened with a real tap
on the Feed's Upload; the mockup's two sample photos picked through the file input; storage and REST answered by a
local stub, the second upload held open so it shows as uploading, as in the mockup).

| File | What |
|---|---|
| `composer/composer-top.png` | the mockup's top 844 px next to the app at 390 × 844 @2x |
| `composer/composer-full.png` | the whole mockup next to the whole composer |
| `composer/composer-discard.png` | close with changes: Save draft / Discard / Keep editing (no mockup) |

**Measured (390 px wide).** Header 96 tall (padding 48 / 12 / 0 / 8), close 44, title Barlow Condensed 22 px, Post pill
30 px (44 px target) at x 317; media tiles 96 × 96 from x 20, gap 10, radius 8, selected 2 px accent; Add tile dashed;
helper 11 px; crop chips 32 px; caption box 350 × 112 (min 110, padding 14, 14 px / 1.5) with @ / # in the accent;
counter 11 px right; "Tag a car" row 350 × 77 (mockup 77) with a 36 × 55 card; option rows ≥ 56 (Show location 78);
segmented controls 350 wide; alt text input 44; Save draft / Post 52 tall, 1 : 2, gap 10. Section rhythm 28 px, as
the mockup's `.sec`.

## Deviations (all allowed)
1. **No "Start a hunt" row:** hunts have no server side (owner decision, DECISIONS D16; needs in OPEN_QUESTIONS B-12).
2. **Upload line has no percentage** ("Uploading 2 of 2." instead of "Uploading 1 of 2 · 62%"): the storage client
   reports no progress, so the bar under the uploading photo moves without a value.
3. **Post is dimmed while an upload runs** (the mockup draws it ready); the reason shows under the buttons ("Wait for
   the uploads to finish.").
4. **The tagged card is a sized stand-in** (photo, tier border and glow) until the card system lands (item 9).
5. **Show location says "London"**, the user's city, not the mockup's "Local area" sample.
6. **Segmented controls are 54 px tall** (shared `Segmented` "fill", 44 px items); the mockup draws 48.
7. **The caption is about 4 px lower** than in the mockup (the helper line under the photos is 1.4 line height).
8. **With COMPOSER_EXTRAS off (today's default)** the screen shows one item, no crop chips and no Options section
   (D16); the captures show it on.
9. **States not mocked:** a failed upload (tile "Retry upload"), wrong file type or size, the 500-character limit, a
   failed post, the car picker with "Not in my garage" and cards that cannot be linked, location hidden by the privacy
   setting or with no city, a guest ("Sign in to post."), draft restored, and the discard question. Tested in
   `test:ui:e2e` (`composer (…)`).

# Visual diff: shared header (item 1, second half; fix brief F04)

**Captured:** 2026-11-14, at 390×844 @2x, offline, real app at `/` with an onboarded fixture user (streak 3) and `NEW_UI` on. Regenerate with `node scripts/ui-migration/capture-header.mjs`.
- [header/home-header.png](header/home-header.png): Home, top 120 px vs the same crop of `png/Main.png`.
- [header/social-header.png](header/social-header.png): Feed, top 120 px vs the same crop of `png/Feed.png`.
- [header/home-full.png](header/home-full.png), [header/social-full.png](header/social-full.png): the full first screen for context. Everything below the header is still the old Home and Feed (items 13 and 14).

## Deviations (all allowed)
1. **Notification count** "1" instead of "2": real store data (the default welcome notification); the mockup's count is sample data.
2. **Bar background at the top of the page** is transparent, as in the mockup (`barBg` 0); it fades to `#0a0b0d` over the first 60 px of scroll. The mockup's exact scroll curve isn't specified in the source; 60 px is a choice (DECISIONS D4).
3. **Header is sticky in the page flow** (the mockup overlays it on content with `height: 0`) because the content below is still the old Home and Feed, which aren't laid out to start under an overlay. It becomes an overlay when Home (item 13) and Feed (item 14) are rebuilt.
4. **Feed:** the old Feed's tab row (Activity / Ranks / Friends / Profile and its own "+") is still directly below the header. That is the old body, replaced in item 14.
5. **Top padding** is the mockup's 48 px (Home) / 50 px (Feed), the same choice as Settings; device safe-area handling is part of the device check (not verified: no emulator).

## Matches
`APEX` lockup (13 px, 600, .42em) with the `LOCAL AREA` city tag (9 px caps, hairline divider), streak pill (32 px, amber fill and border, flame with glow, "3d"), 20 px bell with the accent count badge, the designed 20 px stroke gear, 44 px targets; Feed title (Barlow Condensed 30 px) and the accent `+ UPLOAD` action; no profile icon.

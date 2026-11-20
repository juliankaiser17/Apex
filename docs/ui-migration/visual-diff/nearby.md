# Visual diff: Map "Nearby cars" sheet (work queue item 8b; fix brief F08; `png/MapSheet_Peek.png`, `MapSheet_Half.png`, `MapSheet_Full.png`)

Script: `node scripts/ui-migration/capture-nearby.mjs` (offline; NEW_UI on; signed-in FIXTURE user at a FIXTURE
position in London, browser geolocation set by the script; 8 FIXTURE cards around it, two with the mockup's sample
photos; one FIXTURE hunt; Map tab; the sheet moved with its own expand button). Map tiles are blocked offline (only
item 12 may load them), so the map behind shows markers and circles without streets.

| File | What |
|---|---|
| `nearby/nearby-peek.png` | `png/MapSheet_Peek.png` next to the app at peek |
| `nearby/nearby-half.png` | `png/MapSheet_Half.png` next to the app at half |
| `nearby/nearby-full.png` | `png/MapSheet_Full.png` next to the app at full |

**Measured (390 × 844, Map area 714 px tall):** peek 112 (mockup 112); half 357 = 50 % (mockup 380 of 760 = 50 %);
full top 164 below the area top (mockup 120, see deviation 1); handle 36 × 4, 10 px from the top; title Barlow Condensed
22 px; count 12 px; chips 32 px from x 20; rows 350 × 68 (mockup `min-height: 68px`); thumbnails 64 × 48, radius 6,
tier border; car outline in the tier colour without a photo; names 17 px; tier badges 9 px; chevron 18 px.

## Deviations (all allowed)
1. **Full stops 164 px from the top** (mockup 120): the Map keeps its old header (search and the Exact / ~1 km /
   Hidden switch, D11), which is taller than the mockup's search field; both stay visible.
2. **Times are coarse** ("Under 1 h ago", "2 h ago"), never minutes or "Just now": privacy (DECISIONS D18).
3. **A hunted car is one row, the hunt,** with its countdown ("Hunt open · 3:37 left") in place of distance and time.
4. **Rows are sorted nearest first** after the hunts (the mockup's sample order is unsorted).
5. **Old Map header, buttons and tab bar** around the sheet, and the DEV-only "AUTH: GUEST" chip (D11).
6. **Tapping a car opens the existing spot card**, not the redesigned one from `png/Map.png` (Map redesign dropped, D11).
7. **States not mocked:** no cars ("No cars on the map here yet…"), a filter with nothing in it, no known position
   ("N on the map"). Tested in `test:ui:e2e` (`map sheet (…)`).

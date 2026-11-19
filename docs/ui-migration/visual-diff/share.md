# Visual record: share sheet (work queue item 8; fix brief F09; `source_dc/Feed.dc.html` "Share" sheet, no PNG)

Script: `node scripts/ui-migration/capture-share.mjs` (offline; NEW_UI on; signed-in FIXTURE user; one FIXTURE post;
opened with a real tap on the post's Share, then "Send to a friend"; REST answered by a local stub).

| File | What |
|---|---|
| `share/share-sheet.png` | the sheet over the Feed |
| `share/share-friends.png` | "Send to a friend": the friend list |

**Measured against the mockup's markup (390 px wide):** sheet padding 20 / 20 / 32 (mockup 20 / 20 / 32), handle
36 × 4 with 16 px below; title "SHARE" Barlow Condensed 22 px; rows 350 × 56 (mockup `min-height: 56px`), Barlow 14 px,
hairline above, 14 px chevron; surface background with the accent hairline on top (shared sheet).

## Deviations (all allowed)
1. **No "Share to story" row** until the card export renderer (item 9; owner decision, DECISIONS D17).
2. **"More…" row** (F09 asks for it; the mockup shows three rows without it).
3. **States not in the mockup:** friend list, sharing switched off by the author, a phone-only post without a link,
   failure toasts. Tested in `test:ui:e2e` (`share (…)`).
4. **The Feed behind the sheet is the old Feed** (its redesign was dropped, D11).

# Open questions for the owner

Answer inline (or tell Claude Code); each answer is moved into `DECISIONS.md`.

## From brief section 16
1. **Mint timing.** `ScannerModal.tsx:599` calls `onScanCompleted(newCard)` automatically on resolve, and that action calls RPC `record_car_scan` (`useApexStore.ts` ~3025). It is not after a user confirm. Separately, `DiscoveryReveal.tsx:262` ("Add to Garage") and `PostComposer.tsx:53` call `addCardToGarage`, a second path. To verify in P3: is it duplicate-safe (image-hash dedupe), or does it create a second row? Default if unanswered: label it "View in garage".
2. **Report/block, notifications and follow endpoints.**
   - Follow (`follows`), friend requests, likes, comments and DMs exist in Supabase.
   - Reports go to **localStorage only** and there is no notifications table (the notification store is local, seeded with 2 static items).
   - `docs/proposals/moderation_report_and_block_backend.md` covers report/block.
   - Default: UI behind `FEATURE_REPORT_BLOCK`; no schema changes.
3. **Confidence for the "AI match" label.** `CarCard.aiConfidence` (number) and `identificationStatus` (`identified | probable | uncertain | rejected`) exist. Proposed: show "Certain ✓" only for `identified`, and the real label otherwise. Please confirm.
4. **Photo thumbnails.** `utils/imageUrl.ts` sizes only Unsplash-style CDN URLs. Is a Supabase Storage image transform available on your plan?
5. **Level table.** Is it 1–50 or 1–100? `src/utils/mastery.ts` (protected) is the source; confirm that it is final.
6. **Minimum Android WebView version** (affects `clip-path`, `backdrop-filter`, `content-visibility`)?
7. **CI.** None exists. Should `check:protected` and `test:scanner` become required checks in a CI you set up? (I will not create CI or push without approval.)
8. **Screen/tab transitions.** The default is a 150 ms content cross-fade. Confirm?
9. **Proposed motion items** (brief section 4B): delete fade-out, blocked-post collapse, title-list expand, progress fill via `scaleX`, button error shake. Confirm?

## Raised in Phase 0
- **OQ-1 Store is protected.** `src/store/useApexStore.ts` holds the scan-record path, so it is protected. The new UI will read it through selectors, call existing actions, and keep new UI-only state (for example the `NEW_UI` flag and sheet state) in new stores. If a needed action doesn't exist (for example a settings field with no setter), I will stop and ask instead of editing the store. **OK?**
- **OQ-2 `ScannerModal.tsx` mixes logic and skin.** Restyling the scanner (P6) without editing it means one of:
  - **(a)** leave its internal JSX as-is and layer new presentational overlays outside it. This is limited, because it renders its own HUD.
  - **(b)** you approve a narrowly scoped, reviewed extraction of the presentational JSX into new files, with logic byte-identical and verified by `test:scanner` and a diff review.
  - **(c)** keep the old scanner skin.
  
  **Decision needed before P6.**
- **OQ-3 The same applies to `src/types/apex.ts`.** Adding optional fields to `CarCard` would need approval; the default is adapters in new files.
- **OQ-4 Missing sources.** `api/scans/*.js` and `api/admin/ai-control.js` are bundles with no TypeScript source in the repo. Is there a source elsewhere?
- **OQ-5 Supabase schema.** `supabase/schema.sql` and the migrations are not in the repo (the docs reference them). Where do they live?
- **OQ-6 Paper-throw feed physics** does not exist today. Is it in scope for P7, or should the feed stay a restyled vertical list?
- **OQ-7 Themes.** 6 live accent colours vs. the 7 in the brief (the unused list has a duplicate hex). Which set ships?
- **OQ-8 Unboxing.** `UnboxingReveal.tsx` (11 phases) is never rendered. Should the reveal pop sit on the live `DiscoveryReveal` path only, or should the 11-phase sequence be brought back?
- **OQ-9 Pre-existing failures.** 3 offline scanner tests already fail on `main`. They are left untouched (protected); do you want them looked at in a separate, scanner-owned task?
- **OQ-10 Trademark/name.** Any constraint on the "APEX" name and mark before the icons are replaced in P11 (brief section 8.11)?
- **OQ-11 Profile access from Feed.** The design removes the profile icon from Feed (fix brief F04). Where should Profile be reachable from?

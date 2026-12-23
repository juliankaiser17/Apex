# Open questions for the owner

Answer inline (or tell Claude Code); each answer is moved into `DECISIONS.md`.

## From brief section 16
1. **RESOLVED 2026-11-11 → DECISIONS D1 (Option B now, Option A later as a scanner-side task).** The original analysis is kept below for reference.

   **Mint timing. Conflict with the product intent (owner, 2026-11-11: "the USER decides to add it to their garage; Add to garage is intentional").**

   **What the code does (read-only; base `91ba2d0`):**
   - `ScannerModal.tsx:599-600`: on every resolved scan, `onScanCompleted(newCard)` runs automatically, before any user action, followed by `onIdentificationSuccess(newCard)`.
   - `useApexStore.ts:3025-3108`, `onScanCompleted`, calls `supabase.rpc('record_car_scan', {...})` with:
     `p_make, p_model, p_year_estimate, p_color, p_image_url, p_city, p_country, p_latitude, p_longitude, p_horsepower, p_top_speed_kmh, p_caption (always null), p_image_hash, p_canonical_vehicle_id, p_geography_bucket, p_scanner_status, p_ai_confidence, p_local_rarity_enabled`.
   - On success it reads `success, card_id, xp_earned` and then:
     - sets `card.id = rpcResult.card_id` and `serverRecorded = true`;
     - awards XP on the client (`processXpGain`) and `totalSpots + 1`;
     - advances daily quests (localStorage).

     It does **not** add the card to the local `state.garage`.
   - `useApexStore.ts:2303-2710`, `addCardToGarage` (the "Add to Garage" button, `DiscoveryReveal.tsx:262`, and `PostComposer.tsx:53`):
     - If the card is `serverRecorded`, it skips the RPC (only inserting into `posts` when publishing).
     - Otherwise it calls `record_car_scan` itself and reads `xp_earned, global_rarity|rarity, card_id, local_rarity_*`.
     - Either way it prepends the card to `state.garage` and persists it to localStorage, applies XP (`processXpGain`) and quests (`processQuestScan`) **again**, and evaluates badges.
     - When authenticated, it upserts **`garage`** with `onConflict: 'id'` and these columns: `id, user_id, make, model, year_estimate, year, color, rarity, card_number, image_url, city, country, latitude, longitude, horsepower, top_speed_kmh, xp_earned, is_minted (true), scanned_at, body_style, confidence, specs (JSON: imageHash, generation, trim, productionYears, discontinuedStatus, engine, torqueNm, zeroToHundredSec, kerbWeightKg, originCountry, interestingFact, briefHistory, modsDetected, rarityScore, privacyLevel, marketValueLowUsd, marketValueHighUsd)`.
     - It optionally inserts `posts (user_id, car_id, caption, likes_count, comments_count)`.
   - `useApexStore.ts:1810-1970`, `initializeSession`: on every authenticated launch it loads **all** `garage` rows for the user and merges them into the visible garage.

   **What `record_car_scan` writes: CONFIRMED from the live definition** (owner-supplied, 2026-11-11: `docs/ui-migration/db/record_car_scan.sql`; `SECURITY DEFINER`, requires `auth.uid()`):
   | Step (SQL lines) | Operation | Table : columns |
   |---|---|---|
   | 2 (59–62) | `SELECT … FOR UPDATE` (row lock) | `profiles` (whole row) |
   | 5 (83–99) | **duplicate check:** `COUNT(*)` where `user_id = me AND image_hash = p_image_hash AND scanned_at > now() − 24 h`, only if the hash is longer than 8 characters. If found, it returns `{success:false, duplicate:true, xp_earned:0}` and writes nothing. | `garage` (read) |
   | 6 (102–214), only if local-rarity-eligible (flag on, bucket ≠ `global`, status identified/probable, confidence ≥ 0.70) | INSERT … `ON CONFLICT DO NOTHING` | `sighting_contributions` : `user_id, canonical_vehicle_id, geography_bucket_id, image_hash, contribution_weight, dedupe_key, scanner_status, ai_confidence, model_version` |
   | same | INSERT … `ON CONFLICT (geography_bucket_id, canonical_vehicle_id) DO UPDATE` | `vehicle_local_rarity_aggregates` : `geography_bucket_id, coarse_area_name, canonical_vehicle_id, make, model_family, weighted_observation_count, unique_contributor_count, active_sighting_days, bucket_total_mass, local_prevalence, local_rarity_score, local_rarity_tier, confidence_state, confidence_score, model_version, last_sighting_at, updated_at` |
   | 8 (230–241) | **INSERT: the garage row is minted at scan time** | `garage` : `id, user_id, make, model, year_estimate, color, rarity, card_number, image_url, horsepower, top_speed_kmh, city, country, latitude, longitude, xp_awarded, caption, image_hash` |
   | 9 (250–259) | UPDATE | `profiles` : `xp, level, total_spots, rarest_find, updated_at` |
   | 10 (264–270) | INSERT | `scan_receipts` : `user_id, card_id, make, model, rarity, xp_earned, client_ip, ai_confidence, image_hash` |
   | 10 (272–276) | INSERT | `economy_ledger` : `user_id, currency_type ('xp'), amount, reason ('car_scan'), reference_id (card id), balance_after` |

   - **Returns:** `success, card_id, card_number, rarity, global_rarity, rarity_score, xp_earned, local_bonus_xp, local_modifier, confidence_state, coarse_area, new_xp, new_level`.
   - **Not done, contrary to the docs:** it does **not** increment `profiles.daily_scans_count` and has **no cooldown**. `v_last_scan_time` and `v_daily_scans` are declared but never used. See B-6.
   - **Dead client branch:** the client's local-rarity branch in `addCardToGarage` reads `local_rarity_tier`, `local_xp_modifier`, … which are never returned, so it never runs.

   **Where the duplicate check lives:**
   - Only in step 5 above: a per-user, 24-hour, `garage.image_hash` count.
   - The only unique hash index is `sighting_contributions (user_id, image_hash)` (partial, length > 8), and it is only written for local-rarity-eligible scans.
   - `garage` has `PRIMARY KEY (id)` and `FOREIGN KEY (user_id)` only, so nothing at the table level stops duplicate rows with different ids (for example the direct client upserts in B-3 and B-4).

   **Schema drift: the function probably fails on every call (see B-5, HIGH).** The live `garage` columns the owner pasted (22: `id, user_id, make, model, year_estimate, color, rarity, image_url, city, country, latitude, longitude, horsepower, top_speed_kmh, xp_earned, is_minted, card_number, scanned_at, year, confidence, specs, body_style`) do **not** include `image_hash`, `xp_awarded` or `caption`.

   **Does this change the recommendation? The UI design does not; the priorities do.**
   - The reveal still branches on the real result: "Saved to your garage" + "View in garage" when recorded, "Add to garage" otherwise (D1).
   - Until the drift is fixed, practically every scan takes the "Add to garage" path, which matches the product intent.
   - The client duplicate guard (2a) is the only dedupe that actually runs today, so it is high priority.
   - Option A (scanner-side, with the cofounder) should start by fixing the drift.

   **Also found (pre-existing; not changed):**
   - There is **no client-side duplicate guard**. The `alreadyInGarage` guard claimed in `docs/program/TRACK_F_FUNCTIONAL_AUDIT_REPORT.md:27` does not exist, and nothing compares `imageHash`. Repeated "Add to Garage" taps prepend the card again (same id) and re-apply client XP and quests.
   - Client XP and quests are applied twice per added card: once in `onScanCompleted` and once in `addCardToGarage`.

   **Options (owner to choose; none touch a protected file without your approval):**
   - **A. Server change, scanner-owner task (recommended if "user decides" is firm).** Change `record_car_scan`, or add a second RPC, so the scan records only the receipt, daily count, dedupe and XP. A separate `add_card_to_garage(scan_id)` then creates the `garage` row when the user taps "Add to garage", idempotent per scan id. This needs a migration plus edits to the protected `useApexStore.ts` and the RPC. It is outside the UI work and needs your explicit approval and someone with the schema.
   - **B. Keep the server behaviour; make the UI honest.** The reveal says the card is already saved and shows **"View in garage"** (the brief's default). "Add to garage" disappears; a **"Remove"** action uses the existing soft delete (`scheduleCardDeletion`, 3-day grace). No protected file changes, but it departs from "the user decides".
   - **C. Hide un-added cards on the client only.** Keep a local "claimed" list and hide server rows the user never claimed. Not recommended: there is no `claimed` column, so the list is lost on reinstall or another device, the XP and daily count are already awarded, and it still needs store changes.

   **Owner to confirm the drift (read-only SQL in the Supabase editor):**
   ```sql
   SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'garage' ORDER BY ordinal_position;
   SELECT count(*), max(created_at) FROM scan_receipts;
   SELECT count(*), max(created_at) FROM economy_ledger WHERE reason = 'car_scan';
   ```
   If `image_hash` / `xp_awarded` / `caption` are absent and the two counts are zero (or stale), the RPC is failing in production.

1b. **What happens today to a scanned card the user does NOT add** (read-only; nothing changed):
   - **In this session:** the card exists only in React state (`createdCard` in `useScannerStateMachine.ts:69`). "Continue Scanning" and closing the scanner (`ScannerModal.tsx:672-676` → `resetScanner()` → `setCreatedCard(null)`) discard it. It is not written to localStorage or IndexedDB and is not in `state.garage`, so it is gone from the UI.
   - **Already persisted anyway:**
     - daily-quest progress (localStorage, always);
     - when the RPC succeeded (signed in, online): client XP and `totalSpots`, plus on the server the `garage` row, `profiles` XP/level/total_spots/rarest_find, `scan_receipts`, `economy_ledger` and (if eligible) the local-rarity rows. The daily count is **not** incremented (B-6).
     - Per B-5, the RPC probably fails on every call today, so in practice this branch rarely, if ever, happens.
   - **Signed-in users:** on the next app launch `initializeSession` loads all `garage` rows, so the card **most likely reappears in the Garage** even though the user never added it.
   - **Guests / offline / RPC failure:** `serverRecorded = false` and nothing is saved except quest progress, so the card is lost for good.
   - **Related fake-data defaults:** when server rows are merged, missing values are filled with invented defaults (`useApexStore.ts:1935-1955`: market value 30,000–45,000 USD, 0–100 = 3.8 s, rarity `rare`, XP 250). The P3 adapter (`toCardModel`) must not trust them and must show "Unavailable" instead.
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
- **OQ-11 Profile access from Feed. RESOLVED 2026-11-13 → DECISIONS D3.** The design removes the profile icon from Feed (fix brief F04). Where should Profile be reachable from?
- **OQ-12 Push deep links into the notifications drawer (main prompt 8.6; 2026-11-14). RESOLVED 2026-11-14 → DECISIONS D6: no push in this update; in-app notifications only; push is a later backend task with the cofounder.** The app uses the push-notifications plugin only to ask for permission during onboarding; nothing receives or routes a push payload, and there is no server that sends pushes or a payload format. The new drawer is ready to be opened (`setNotificationModalOpen(true)`) and could select a tab or entry. Needs a backend decision: who sends pushes and with what payload (for example `{ kind: 'hunt' | 'community', id }`). Not blocking item 2.

- **OQ-13: RESOLVED 2026-11-16 → DECISIONS D10** ((a) accepted, (b) changed: shown when set, (c) accepted, (d) accepted). Correction to (a) below: the old window also edits favourite class, showcase card and featured badge. The original text is kept for reference.
- **OQ-13 Profile: old functions the mockup does not show (2026-11-16; DECISIONS D9). Not blocking.** The new Profile follows `png/Profile.png`. These exist only on the old Feed "Profile" sub-tab, which is left as it is until you decide:
  - **(a) "Customize Profile"** (old `ProfileCustomizationModal`: display name, bio, photo, accent colour, favourite car). Proposed: a "Profile appearance" row in the new Settings (the D2 pattern), restyled later. Or do you want a mockup for it?
  - **(b) Display name, bio, city and "Dream Machine"** are not on the mocked Profile. Keep them off (proposed, 1:1 with the mockup), or add a line under the title?
  - **(c) Badge showcase** (`BadgesModal`, 100+ badges) has no mockup; the new badge chips open the old one. Restyle it in the style audit (item 18), or will there be a mockup?
  - **(d) "Post Media"** on the old profile: the Feed header's Upload does the same. Proposed: no button on Profile.
  - Once (a)–(d) are answered, the old Feed "Profile" sub-tab is pointed at the new Profile.
- **OQ-14 Rank number for a new user (2026-11-16). RESOLVED 2026-11-16 → DECISIONS D10: show "Unranked" for a user with no XP or spots; handled in item 5.** The app's own leaderboard (`computeLeaderboard`, protected store) puts a brand-new user with 0 XP at "#1" in the offline fixture, so the Profile button reads "Rank · #1". The number is what the old Ranks tab shows too. To be looked at with Rank (item 5): where the list comes from and whether a rank should be shown before it is loaded from the server.

- **OQ-15: RESOLVED 2026-11-17 → DECISIONS D12** ((a) new item 14b, (b) item 11, (c) item 8c, (d) map tiles for item 12's capture only). The original text is kept for reference.
- **OQ-15 Points the new queue (D11, 2026-11-16) leaves open. None blocks item 4b.**
  - **(a) Badge showcase and style audit.** D10 (c) said the badge showcase is restyled "in the style audit (item 18)". The new queue has no style audit (F13). Until you place it, the showcase and the Customize window keep the old style. Add F13 as an item before the release, or leave them old for this release?
  - **(b) Reveal after a scan (D1, Option B).** The old item 11 also rebuilt the reveal's labels ("Saved to your garage" + "View in garage" for a recorded scan; "Add to garage" otherwise). The new item 11 is "fixes 2a / 2b" only. Is the honest reveal labelling part of item 9 (the card shown after a scan), part of item 11, or dropped for now?
  - **(c) Home level card → your Profile (D3).** D3 gave the Home level card this action "with Home (item 13)", which is dropped. Add it to item 8c (one tap handler on the old card, behind `NEW_UI`), or is the Settings avatar enough?
  - **(d) Map before / after (item 12).** The offline capture has no map tiles. Either you allow the capture script to load tiles from the map provider for this one item (free tiles, no paid API), or you take the two screenshots on your phone.

## Known bugs (pre-existing, in protected files; reported, NOT changed)

### B-1 Invented default values (violate "no fake data"; the new card adapter must show "Unavailable" instead)
**Card construction at scan time** (`src/components/scanner/ScannerModal.tsx`, protected):
| Line | Field | Invented value |
|---|---|---|
| 462, 544 | bodyStyle | `'Coupe'` |
| 537, 540 | yearEstimate / releasedYear | `2023` |
| 554 | interestingFact | `'Engineered with precision.'` |
| 561 / 562 | city / country | `'Tokyo'` / `'Japan'` (when the user has no city) |
| 569 | privacyLevel | `'public_blurred'` (fixed) |
| 570 | aiConfidence | `0.95` when the pipeline returns none |
| 571 | identificationStatus | **`'identified'` when the pipeline returns no status**. This presents a guess as an identification (invariant #2). |

**Server garage rows → client cards** (`src/store/useApexStore.ts`, protected; `initializeSession` loader):
| Line | Field | Invented value |
|---|---|---|
| 1929, 1930 | yearEstimate / releasedYear | `'2023'` |
| 1933 | color | `'Standard'` |
| 1934 | bodyStyle | `'Coupe'` |
| 1935 | rarity | **`'rare'`** |
| 1936 | rarityScore | `75` |
| 1940 | zeroToHundredSec | `3.8` |
| 1943 | originCountry | `'Global'` |
| 1944 | interestingFact | `'Precision engineering.'` |
| 1951 / 1952 | city / country | `'Local Area'` / `'Global'` |
| 1953 | xpEarned | `250` |
| 1954 / 1955 | marketValueLowUsd / HighUsd | **`30000` / `45000`** |
| 1960 | aiConfidence | `0.95` |

**Payloads written to the server with defaults** (`src/store/useApexStore.ts`):
- **Guest-card sync** (lines 1981–1997): year `'2023'`, color `'Standard'`, `card_number` random `#APX-xxxxxx` (1985), city/country `'Local Area'`/`'Global'`, `xp_earned` `250`, body style `'Coupe'`, confidence `0.95`.
- **`addCardToGarage` upsert** (lines 2630–2646): the same set (2630–2632, 2634 random card number, 2636–2637, 2642 `xp_earned` 250, 2645, 2646).
- **`record_car_scan` arguments:**
  - `p_scanner_status` falls back to `'identified'` (2425, 3068);
  - `p_ai_confidence` falls back to `0.95` (2426, 3069);
  - city/country fall back to `'Local Area'`/`'Global'` (2415–2416, 3058–3059).
- **Default user card number** (line 663): random `#APX-xxxxxx`. The brief requires the serial to be "derived from the user's garage sequence; never random".
- **Leaderboard profile** (lines 537–538): city/country `'Global'`.

### B-2 (HIGH) Garage delete/restore is broken for signed-in users: `garage.pending_deletion_until` does not exist
**What happens:**
- The live `garage` table has no `pending_deletion_until` column (owner-supplied column list, 2026-11-11).
- `scheduleCardDeletion` (`useApexStore.ts:2782-2784`) and `cancelCardDeletion` (2817-2819) update that column. The update fails, and the error is never checked (`await` without reading `error`), so it fails silently.
- The deletion mark exists only in the local copy. The `initializeSession` loader (1922–1961) lets the server row replace the local copy (1967), so after a relaunch the mark is gone and the card shows as normal.
- `purgeExpiredDeletedCards` (2825, called at 2152) only deletes cards with a local mark, so a "removed" card is **never deleted** and returns after relaunch.

**Decision (owner, 2026-11-11):**
- "Remove" is hidden on the new reveal (D1), and no device-only workaround will be built.
- The fix (add the column, a migration, map it in the loader) is a separate server task with the cofounder.

**Every place that promises "restore within 3 days" (must not be shown as a working promise until fixed):**
| Where | Location | Promise |
|---|---|---|
| Live UI | `src/components/garage/DeleteCardConfirmModal.tsx:50, 56, 76, 92` | "3-DAY GRACE PERIOD DELETION", "72-hour grace period… cancel and restore it anytime", "Expires in 3 days", "Schedule Deletion (3 Days Grace)" |
| Live UI | `src/components/garage/Card3DDetail.tsx:146-192` (Restore button, grace banner "… remaining · Tap Restore to cancel", "Cancel Deletion"), `:158` (button title "3-day grace period") | restore countdown |
| Live UI | `src/components/garage/GarageScreen.tsx:43` | pending-deletion badge on the card tile |
| Design spec (P4) | `design-source/source_dc/Garage.dc.html:54` ("Delete card — restorable for 3 days"), `:84` ("N cards · 3 days to restore"); brief section 8.4 ("Recently deleted… restore") | P4 must not ship this copy until the server fix lands; owner decision at P4 |
| Store/legal docs | `docs/store/PRIVACY_POLICY_DRAFT.md:75` ("held in a 3-day recovery holding state before being permanently erased"); `docs/store/DATA_FLOW_AUDIT.md:99` | **Privacy risk:** server rows of deleted cards are never erased. These docs need review before any store submission. |

### B-3 Guest cards reach the server without server validation
On sign-in, unrecorded local cards are upserted directly into `garage` (`useApexStore.ts:1972–2050`). This bypasses `record_car_scan`, so there is no image-hash dedupe, no daily-count increment and no server rarity/XP. The values are client-calculated or defaulted (B-1). This is for the Option A scanner-side task.

### B-4 No client-side duplicate guard; double XP and quests on add
**What happens:**
- `addCardToGarage` prepends the card without checking id or `imageHash` (2553). The `alreadyInGarage` guard claimed in `docs/program/TRACK_F_FUNCTIONAL_AUDIT_REPORT.md:27` does not exist.
- For a recorded scan it applies `processXpGain` and `processQuestScan` again (2556, 2569). `onScanCompleted` already applied them (3087, 3119).
- For any scan, quests advance in `onScanCompleted` and again on add.

**Effect:** device-only. The server XP is not double-counted, and a re-add upserts the same row id.

**Plan:** app-side guard in new code (planned; see PROGRESS).

### B-5 (HIGH) `record_car_scan` and the live `garage` table have drifted: the RPC probably fails on every call
**What happens:**
- The function reads `garage.image_hash` (duplicate check, SQL lines 84–88) and inserts `garage.xp_awarded`, `garage.caption` and `garage.image_hash` (lines 233–241).
- None of those columns exists in the live table (owner-supplied list of 22 columns).
- `p_image_hash` is always longer than 8 characters: a 64-character SHA-256 from `ScannerModal.tsx:517`, or the `hash_<make>_<model>_<id>` fallback. So step 5 runs on every call and should raise `column "image_hash" does not exist`, which rolls the whole transaction back.

**Effect if confirmed:**
- `serverRecorded` is never true, so the server writes no scan receipts, no economy-ledger entries, no profile XP from scans and no server dedupe.
- Every card goes through the `addCardToGarage` fallback: client-calculated XP plus a direct `garage` upsert. That upsert's 22 columns match the live table exactly, which suggests the table was shaped around the client upsert.

**Confirm:** run the queries under #1. **Fix:** the server task with the cofounder (part of Option A), not UI work.
**CONFIRMED 2026-11-20 on the live database:** the owner's first run of the A2 self-test called `record_car_scan` and got `ERROR 42703: column "image_hash" does not exist` (record_car_scan line 79, the duplicate check). So every scan RPC call fails and every scan is saved by the direct client upsert (no server XP, receipts, ledger or dedupe). This also matters for A3.1 (the daily cap must live where scans really go). The A2 trigger covers the direct-upsert path, so location privacy does not depend on this fix.

### B-6 (HIGH, cost) The per-user daily scan cap is never enforced
- `src/api/analyze.ts:597-604` (protected) enforces `USER_DAILY_SCAN_CAP` against `profiles.daily_scans_count`.
- `record_car_scan` doesn't increment that counter (see #1), and no code in this repo writes it. The repo only reads it: `src/api/analyze.ts:597-604`, `api/analyze.js:41144-41148`, `src/store/useApexStore.ts:1785-1786, 2105`.
- **Not verifiable here:** a database trigger could still increment it. Owner to check:
  ```sql
  SELECT tgrelid::regclass, tgname, pg_get_triggerdef(oid) FROM pg_trigger
   WHERE NOT tgisinternal AND tgrelid IN ('profiles'::regclass, 'garage'::regclass, 'scan_receipts'::regclass);
  SELECT count(*) FILTER (WHERE daily_scans_count > 0) AS users_with_count FROM profiles;
  ```
- If there is no such trigger, the cap never triggers. A user can run unlimited paid AI scans, limited only by the global budget and provider quotas.
- `docs/program/FINAL_REPORT.md:496`, `OWNER_WALKTHROUGH.md:42` and `scripts/dynamic_security_test_runner.mjs` (3-second cooldown) describe behaviour this function version doesn't have.
- Also logged as SECURITY_NOTES S-6. Server-side fix.

### B-7 (MEDIUM) Reveal tier and garage tier can differ; the reveal reads a card that changes later
**What happens:**
- The server tier comes from `derive_authoritative_rarity(...)` (SQL line 77) and is stored in `garage.rarity`.
- `onScanCompleted` ignores `rpcResult.rarity` and keeps the client tier, so the reveal can show one tier and the Garage another after relaunch. This happens only when the RPC succeeds (B-5).
- `ScannerModal.tsx:599` doesn't await `onScanCompleted`. The reveal gets the card object immediately, and `serverRecorded`, `id` and `cloudSyncError` are set on that same object later, without a re-render.

**Handling in the new P3 reveal:**
- It must treat "recording" as pending until those fields settle, and must not claim "Saved" before `serverRecorded === true`.
- It cannot be fixed in the protected file; the approach goes in the P3 plan.

### B-8 (LOW) Map location privacy is not saved
`locationDisplayMode` (`exact` / `radius` / `hidden`) lives only in memory (`useApexStore.ts:1001`, `:1129`, protected): it resets to `radius` on every app start, and it only affects how the user's own live position is drawn on the map. The new Settings shows it honestly (D2). Persisting it, and the delayed-location behaviour the mockup describes, are store/backend tasks.

### B-9 (MEDIUM) Streak freezes do not exist in practice — **RESOLVED 2026-11-15 → DECISIONS D8 (option A: keep the row hidden)**
**What the code does (read-only; all in the protected `src/store/useApexStore.ts` and `src/utils/streak.ts`):**
- `purchaseStreakFreeze` (`useApexStore.ts:1460`) takes 250 coins and adds 1 to `user.streakFreezes`. **Nothing in `src/` calls it**: no screen sells a freeze.
- `getAuthoritativeStreak` supports `options.hasStreakFreeze` (`streak.ts:95`: a missed day is forgiven), but `claimDailyStreak` (`useApexStore.ts:1087`) never passes it, and nothing ever lowers `streakFreezes`. So an owned freeze never protects a streak.
- The streak-freeze count has no column in the `profiles` select list (`useApexStore.ts:1785`), so it is device-only.

**Effect on the new sheet:** the mockup's row "2 streak freezes · Protects your streak if you miss a day · Get more" would promise protection that does not happen and sell something for coins that does nothing. The row is built but hidden behind `featureFlags.streakFreeze` (off) (DECISIONS D7).

**Options (owner):**
- **A. Keep it hidden** until the store uses freezes (pass `hasStreakFreeze`, consume one, sync the count). That is a change to a protected file, for a separate task with your approval.
- **B. Show the count only**, with no "Get more" and no protection sentence. Not recommended: it shows a number that means nothing yet.
- **C. Approve the store change now** (small: about 10 lines in `claimDailyStreak`), then the row goes live as mocked.

### B-10 (MEDIUM) The old Customize window overwrites the dream car with the showcase card on every save — **FIXED 2026-11-17 as proposed (owner-approved; DECISIONS D12)**
Fix: the save writes the stored favourite car / brand; only a showcase card picked in the window sets them (its tap already did). The default showcase card (first garage card) no longer does. Test: e2e `profile (B-10)`.
Found 2026-11-16 while wiring the Settings "Profile appearance" row (D10 a). The file is `src/components/profile/ProfileCustomizationModal.tsx`; it is **not** on the protected list, but it is old-UI code, so it was reported and not changed.
- The showcase card defaults to the first garage card when the user never chose one (`:81`, `:84`).
- On save, when a showcase card exists, `favoriteCar` and `favoriteBrand` are written from that card, not from what the user typed (`:112`, `:113`).
- **Effect:** for anyone with at least one card, every save in that window (even one that only changes the bio) replaces the favourite car with a garage card. Since D10 (b) the new Profile shows that value as "Dream car", so a user can see a dream car they never chose. A user with an empty garage is not affected.
- **Proposed fix (needs your OK, because it changes what an old screen saves):** keep the typed favourite car / brand when present, and only use the showcase card when the user picked one explicitly. About 3 lines, no schema change.

### B-11 (LOW) Old DM window: empty avatar for a user without a photo (found 2026-11-19, item 4b) — **FIXED 2026-11-19 in item 6**
With `NEW_UI` on, every "Message" opens the new Chat, whose header uses the new `Avatar` (the initial when there is no photo). Test: e2e `chat (… B-11)`. The old window is unchanged with `NEW_UI` off.
`DirectMessageModal` renders `<img src={recipient.avatarUrl}>`. The old public-profile modal always passed a stock photo of a person; the new profile passes the real value, which is empty for users without a photo, so the DM header shows an empty image (and React logs a dev warning). Not changed (old UI). Fixed when item 6 (Chat) rebuilds the DM window with initials, like the new `Avatar`.

### B-12 (owner / backend) "Start a hunt" from a post needs server logic (found 2026-11-19, item 7; DECISIONS D16)
Hidden in the composer. Today a hunt is a local mock (`triggerMockHunt` in the store, at scan time only); no server table or call exists. A real one needs:
1. A `hunts` table: id, post_id, card_id (garage), owner, tier, area (approximate centre and a 1–3 km radius, never the exact spot), starts_at, ends_at (5 minutes), status, winner.
2. An RPC `start_post_hunt(p_post_id)` (security definer): the caller owns the post and its tagged card; the card is Uncommon or higher (server rarity, not the client's); the caller's hunt setting is on and their location tier is not hidden; one active hunt per card; a rate limit.
3. An RPC to claim a hunt: a verified scan of the same model inside the area before ends_at; XP paid once, by the existing economy rules (the mockup's "+300 XP" is sample text).
4. RLS: active hunts readable near the reader; only the RPCs write.
5. Notifications (push is the later backend task in D6). When this exists the composer row ("Legendary card: 5-minute countdown, 1–3 km zone…") can be switched on.

### OQ-16 (owner) Posts composer migration: applied? Switch COMPOSER_EXTRAS on? (2026-11-19, item 7) — **RESOLVED 2026-11-19**
Owner, in chat: "the migration is applied; I checked: the 7 new posts columns and post_media exist. Turn COMPOSER_EXTRAS on." Done: the flag is on by default (DECISIONS D16); the extra controls are tested offline (e2e `composer (…)`, 4 tests). Not checked against the live database from here (offline rule).

Commit `4027da9` (made from another session on this branch, not by the item 7 session) says the migration "was applied to the live Apex project through the Supabase connector". This session cannot check the live database (offline rule). `COMPOSER_EXTRAS` stays **off** until you confirm in chat; please run the read-only checks in `db/APPLY_posts_composer.md` and say "apply confirmed".

### OQ-17 (owner, guard tooling) Guard self-test 3/4 after the db/ guard narrowing (2026-11-19) — **RESOLVED 2026-11-19 (owner approved the proposed fix)**
Done in `scripts/ui-migration/test-guard-hook.mjs`: the case now changes the tracked guard file `docs/ui-migration/db/record_car_scan.sql` in the throwaway clone and expects exit 1 (`[guard-tooling] M`), then restores it; a new case checks that a new file under `db/` is no longer flagged. `test:guard`: 107/107 + 5/5.

Since `4027da9` narrowed the guard glob `docs/ui-migration/db/**` to `docs/ui-migration/db/record_car_scan.sql`, the self-test case "check: untracked file under a guard glob" (`scripts/ui-migration/test-guard-hook.mjs:160`, which creates `docs/ui-migration/db/new.sql`) fails: that file is no longer under a guard glob, which is what the narrowing intended. Every guard glob is now an existing file, so the case cannot be pointed at another new file. Proposed: replace it with "untracked file under a guard glob is not possible; a modified guard file fails" (edit `docs/ui-migration/db/record_car_scan.sql` in the clone, expect exit 1). Guard tooling: not changed without your OK. `test:guard` reports 107/107 hook cases and 3/4 checker cases until then.

### OQ-18 (owner) Profile share icon needs a profile link (2026-11-19, item 8; DECISIONS D17)
The queue row for item 8 ends with "show the Profile's share icon". Sharing a profile needs a link that opens without the app, like the post link. Proposed: a second Vercel function `api/u/[handle].js` (same pattern as `api/p/[id].js`: anon key, row-level security, escaped output, avatar from this project's storage only), showing @handle, avatar, level, spots and driver-title-free stats, never a location. Until you approve it, `featureFlags.profileShare` stays off.

### OQ-19 (owner, later) Orphaned post uploads in `social-media` (2026-11-20, media sizing)
Found read-only on 2026-11-20: 2 files, both belong to a post, so nothing to clean today. But deleting a post (`useApexStore.ts` `feed_posts` delete) or an account removes only the row, never the files, and the old composer never removes abandoned uploads (the new one does, best effort). Owner decision: later, in two parts:
- **(a) Orphan job, report-only first.** A SQL function plus a manual or cron run that lists `social-media` files older than 24 h that no `posts.media_url` / `thumbnail_url` or `post_media` row points to (photo thumbnails `*_thumb.*` included). It only reports. Deleting comes after the owner reviews a report, as a separate step with its own approval. Needs a migration (apply and rollback files, like the composer migration).
- **(b) Delete a post's files with the post.** The delete lives in `src/store/useApexStore.ts`, which is a **protected file**: show the exact change and ask the owner first.

Also open: the owner asked for a 25 MB bucket cap for images. Supabase's `file_size_limit` is one value for the whole bucket, so 25 MB would also block 50 MB videos. The cap stays at 50 MB for now. Photos are shrunk to ≤300 KB on the phone anyway. Options: keep 50 MB, or put videos in their own bucket.

### OQ-19 (owner) Location delays and the "Approx." range are not implemented (2026-11-20, item 8b follow-ups)
You asked for the Map's location switch to say "Exact" with a 15-minute delay and "Approx." for 800 m–2.5 km with a 5-minute delay. What the code does today (read-only check):
- The Map switch (`locationDisplayMode`: exact / radius / hidden) only changes how **your own** position is drawn on **your own** map: a pin, a fixed 1,000 m circle around your real position, or nothing. No delay anywhere.
- The scan-time modes are named `exact_delayed_15` / `approx_delayed_5`, but they only set the card's privacy level; no 15- or 5-minute delay runs (only hunt notifications get a 15-minute `dispatchAt`). The 800 m–2.5 km range is not used (hunt text elsewhere says 1.5–2.2 km).
So the switch now reads "Approx." (true) without delay text. To show the delays honestly, the server must hold back other people's positions for 15 / 5 minutes and blur "Approx." to 800 m–2.5 km before anyone else can read them; then the labels can say so. Decide whether that backend work is wanted; until then no label promises a delay.
**Update 2026-11-20 — owner: "Yes, plan it".** Plan: `docs/ui-migration/PLAN_location_delays.md` (private table for the true position; a `garage` insert trigger and a once-a-minute job that publish the point after 15 / 5 minutes; server-side 800 m–2.5 km blur picked once). Waiting on decisions A–D in its section 5; nothing built yet. **Decided 2026-11-20 (DECISIONS D19):** Exact removed from public sharing; A the Map switch is the sharing setting; B step 2 approved (diff shown first); C existing spots left; D pg_cron. Build not started.

### B-14 (HIGH, privacy) Hidden spots are uploaded with coordinates by the direct garage upsert (found 2026-11-20, read-only, A2) — **FIXED in the app 2026-11-21 (protected-change window 1)**: the scan-time call sends no position; Hidden saves send none; in effect once users run the new release (older versions: the server keeps their positions owner-only)
The scan RPC gets no coordinates for a Hidden spot (`useApexStore.ts:2417–2418`), but right after it the store upserts the same card into `garage` directly (`:2625–2668`, and the sync of unrecorded cards `:1989–1990`) with `latitude: latApprox` whatever the privacy mode, so the stored row gets the (phone-blurred) point and everyone who can read `garage` sees it. Protected file, not changed. **Fixed on the server by the A2 migration** (the trigger keeps coordinates of a spot marked `no_hunt_private` owner-only) once applied; old rows: optional `…_legacy_hidden.sql` (OQ-20 b).

### B-15 (HIGH, privacy) The phone-side blur is reversible (found 2026-11-20, A2; checked offline)
`applySpatialOffset` (`src/utils/privacyPipeline.ts`, protected) seeds its offset from the true coordinates themselves (`coord_<lat 4 dp>_<lng 4 dp>`). Anyone with the public code can try every 11 m grid point within 2.3 km of a public point and keep those whose offset lands on it: `node scripts/ui-migration/check-legacy-blur.mjs` recovered 5 of 5 test positions, each among 5–16 candidates with the nearest 2–6 m from the true spot, in about 0.2 s each. So every spot stored before the A2 migration can be narrowed to a few places, one of them almost exact. New spots after the migration are safe (the server adds its own random ring on top). Old spots: optional `…_legacy_reblur.sql` (OQ-20 a). The phone blur itself goes away in A2 step 2 (true position to the server).

### OQ-20 (owner) A2 location sharing: what is waiting on you (2026-11-20)
(a) **Re-blur old spots (B-15)?** D19 C said "leave existing spots", decided before B-15 was known. Recommended: run `…_legacy_reblur.sql` (old pins move once by 0.8–2.5 km; not reversible after).
(b) **Hide old Hidden spots that have coordinates (B-14)?** Recommended: run `…_legacy_hidden.sql`.
(c) **PGlite for offline SQL tests?** `npm install --save-dev @electric-sql/pglite` (a WebAssembly Postgres, no network at test time) would let the migration and its self-test run here before you apply them. Today the SQL has not been run anywhere.
(d) **Step 2 diff** for the 3 protected files: `proposals/A2_step2_protected_diff.md`. Approve as written, or say what to change.
(e) **Switching to Hidden:** today it hides new spots and those still inside their 5 minutes. Should it also hide spots already shown? (Possible: the server keeps every true position, so it can un-publish them; switching back would show them again at the same point.)
(f) **For A4 (audit), noticed here:** `sighting_contributions` stores the scanner's geohash-5 cell (about 5 × 5 km) with `user_id` and the scan time. If other users can read that table, it shows roughly where and when someone scanned, with no delay. Not checked (needs the live RLS); listed for the audit.

### OQ-21 (owner) One-time XP back-fill for scans the server never recorded (B-5) — PROPOSAL, not built (2026-11-21)
**Measured on the live database (read-only, owner's request, aggregates only):** 11 profiles; 13 garage cards owned by
3 users; **0** `economy_ledger` rows with reason `car_scan` ever (the scan RPC has never succeeded); server XP total
1,743, all from daily missions. Per user, the XP the phone showed for their cards (`garage.xp_earned`) vs server XP:
180 / 0, 360 / 198, 3,210 / 245 (3,750 shown in total). After a restart the app shows the server value, so those
users lost what the phone showed. Possible back-fill amounts (server base XP: mythic 1000, legendary 600, epic 350,
rare 200, uncommon 100, else 50):
- by the card's stored rarity: **6,000** (users 400 / 550 / 5,050). The stored rarity is written by the phone (the
  direct upsert), so anyone can write a "mythic" card: not safe to pay from;
- by the server's own rarity rule (`derive_authoritative_rarity(make, model, …)`, what the RPC would have used): 4,400;
  9 of 13 cards differ (mostly rare → common, 5; one mythic → rare);
- the same, without the 1 duplicate (same user and car within 24 hours): **4,350** (users 50 / 100 / 4,200; levels
  1→1, 1→1, 1→5) — **recommended**;
- what the phone showed: 3,750 (also phone-written).
**Proposed migration (after B-5, you apply; tested in PGlite first):** one `economy_ledger` row per eligible card
(`currency_type 'xp'`, reason `car_scan_backfill`, `reference_id` = card id, `amount` = server base XP by the server
rarity, `balance_after` running per user); `profiles.xp += sum`, `level = calculate_level_from_xp`, through the same
`apex.internal_authorized_call` flag as the RPC. Eligible = cards with no `car_scan` or `car_scan_backfill` ledger row,
skipping later duplicates (same user, make and model within 24 hours of an earlier card). **Idempotent:** a partial
unique index on `economy_ledger (reference_id) where reason = 'car_scan_backfill'` plus the "no ledger row yet" rule, so
a second run pays nothing. A read-only dry-run query (per-user amounts, aggregates) first; rollback deletes the
`car_scan_backfill` rows and subtracts them. **Decide:** the amount rule (recommended: server rarity, no duplicates)
and whether to build it. Most of these accounts may be test accounts; the totals are small.
**Owner, 2026-11-21: all three accounts are the owner's own.** So no real user lost XP. The back-fill is optional
(only for the owner's accounts); not built. Decide later whether to drop it or run it for those accounts.

### B-13 (HIGH, privacy) The record path can upload an exact, unblurred position (found 2026-11-20, read-only, while planning OQ-19)
In the store's record path (`addCardToGarage`, about lines 2355–2370; protected), if the scanner fell back to its built-in sample location, the card is given the user's exact GPS coordinates, and those go to `record_car_scan` without the 1.5–2.2 km blur, so every Feed reader can see them. Rare: it needs the location to arrive between the scan and the save. The fix touches the protected scan path; proposed as part of step 2 of the plan above (blur on the server). Not changed.
**Update 2026-11-20 (A2):** the migration fixes it on the server without touching the protected path: whatever position arrives is kept owner-only and only a random 0.8–2.5 km point is published after 5 minutes. Until the owner applies it, B-13 stays open.

### OQ-A3 (owner) Cost guards: apply the migration, then window 2 (2026-11-21)
1. ~~Apply `db/migrations/2026-11-21_cost_guards.sql`~~ **Done 2026-11-21** (owner; the service-role key is set in
   Vercel; verified read-only, see the update below). It made the existing `/api/analyze` limits real and added the
   profile guard, write and upload limits.
2. Protected-change window 2 (`proposals/PROTECTED_WINDOW_2.md`): the per-user daily cap (free 10 / Pro 30) and the
   global budget in `/api/analyze`, the phone gate 3 → 10, the busy text. Lift the guard by the exact text in its
   section 5. **Update (D26):** the window also retires `/api/scans/ingest` (an open AI endpoint, review fix 1) and
   passes the client IP for the guest caps (fix 2).

**Update 2026-11-21 (owner): `SUPABASE_SERVICE_ROLE_KEY` (the legacy service_role key) is set in Vercel and the
project was redeployed.** Re-check (code + read-only live checks, same day):
- `/api/analyze` reads it first (`src/api/analyze.ts:54`, `api/analyze.js:40733`: `SUPABASE_SERVICE_ROLE_KEY ||
  VITE_SUPABASE_ANON_KEY`), so its database calls run as service_role once the deployed function has the value.
- ~~The A3 limits are not server-enforced yet~~ (true at the first check). **Later the same day the owner applied
  step 1** (cost guards, security fixes, legacy avatars, read limits; PROGRESS session log). Verified read-only:
  `check_and_consume_rate_limit`, the 8-argument `consume_scan_quota`, every trigger and policy are live,
  `client_ip_source` = `cf-connecting-ip`, the pre-request hook is on. So `/api/analyze`'s per-user / per-IP limits
  (30 a minute, 120 an hour, 300 a day; guests 5,000 a day in total) now count across all instances; the daily cap
  (10 / 30) and the global budget still need window 2 (step 2).
- **First use not seen yet:** the counters table was still empty at the check (no scan and no limited write since the
  apply), and the API logs showed no request with the service-role key. One scan from the app confirms both: Supabase →
  Logs → API shows `/rest/v1/rpc/check_and_consume_rate_limit` with status 200 and key role `service_role`, and
  `select split_part(bucket, ':', 1), sum(hits) from public.apex_rate_counters group by 1;` shows an `rl` row.
- Side effects of the key being set, already true now: `/api/account/delete` takes its service-role branch (SECURITY_AUDIT
  L1: it can answer "removed" while removing nothing; the store's own `delete_user_account()` call still does the
  deletion); `/api/admin/ai-control` checks `ADMIN_API_KEY`, which was already set, so its fallback to the
  service-role key was never in use (owner rotated `ADMIN_API_KEY` to a new random value and redeployed, 2026-11-21;
  the code fallback itself goes in OQ-26); the deployed `/api/missions/claim` is the pre-fix-9 version until a build with
  fix 9 is deployed, so its race (R9) stays until then. Supabase's logs record `cf_connecting_ip` at its edge, which
  makes `cf-connecting-ip` the likely answer in the "Client IP" self-test (the self-test confirms it reaches the database).
- Key migration (legacy keys deprecated): OQ-26.
3. Vercel firewall rule and billing alerts (`COSTS.md` sections 3 and 5).

### OQ-A4 (owner) Data-leak fixes from SECURITY_AUDIT.md (2026-11-21)
**Update 2026-11-21: L0, L2, L5 and L8 are applied** (owner: main file, both optional files, then the legacy-avatars
file). Verified read-only: both triggers live, own-folder list policy live, public list policy gone, chat check answers
only about the caller, parser not callable by anon / authenticated; `apex_photo_metadata_report()`: 13 of 13 card
photos clean; profile photos: 11 of 11 empty (no outside link left, none stored inside a profile). Still open below:
L1, L4, L6, L7.
- **L0 (CRITICAL):** apply `2026-11-21_security_fixes.sql` (metadata stripped from new card photos) and the optional
  `…_legacy_exif.sql` for the 13 stored cards (changes stored photos; not reversible). Later: card photo to storage
  (protected store).
- **L1 (CRITICAL):** account-deletion endpoint fix (it deletes the user's uploaded files; your OK), and look at the 13
  sign-in accounts without a profile in Supabase → Authentication.
- **L2, L8 (HIGH / MEDIUM):** in the same main migration.
- **L5 (HIGH):** optional `…_storage_list.sql` (stops listing the public bucket).
- **L4 (HIGH, anti-cheat):** server-signed scan results + a "photo of a screen?" check: protected scanner and AI
  engine, a larger piece of work. Decide whether and when.
- **L6, L7 (MEDIUM):** last sign-in / last scan times readable on every profile; a card's city shown at once. Both need
  the protected store (own profile read through a function; city delayed with the point).

### OQ-22 (owner) Children and age: what to ask at sign-up, and teen defaults (A5) — PROPOSAL, nothing built (2026-11-21)
**Why now:** car spotting attracts teenagers; Apex has public profiles, DMs from anyone, a map of spots and (soon)
creator links. Today the app asks nothing about age, and the privacy-policy draft only says "not for children under
13" without any check. UK users fall under the ICO Age Appropriate Design Code (the "Children's Code": high-privacy
defaults for under-18s, location off by default, no nudging to weaken privacy); Hong Kong's PDPO has no age code, but
the same care applies. The legal points are for the lawyer; this is the product proposal.

**(a) What to ask at sign-up, pick one:**
1. **Month and year of birth (recommended).** Under 13: sign-up stops ("Apex is for people aged 13 and over").
   13–17: teen account with the defaults below. 18+: today's defaults. Stored on the server in an owner-only column,
   never shown to others. Needed if the teen defaults are to apply automatically.
2. **"I am 13 or older" checkbox.** Simplest; blocks only self-declared under-13s. Teen defaults cannot apply (no age
   known), so either everyone gets them or nobody does.
Existing accounts are asked once on the next app start (same screen), before the Map and Feed.

**(b) Proposed defaults for 13–17 (only after you confirm):**
- Location sharing **Hidden** by default (they may switch to Approx.; the server rule stays the same).
- **DMs only from friends** (accepted friend requests); messages from others are not delivered. Needs a server rule on
  `messages` / `get_or_create_direct_conversation` (migration).
- **Profile not searchable** (not in spotter search or Rank lists for non-friends); the profile still opens from their
  own posts. Needs a server column, and the search and rank queries must respect it.
- No hunts started from their spots (hunts are not live yet, B-12).
- Apex Pro: Google Play handles purchases by minors (family and parental rules); no change in the app.
- Creator codes: allowed (no personal data), or off for under-18s: your call.

**(c) Build plan once decided:** additive migration (owner-only birth month / year, a teen flag computed by the
server, a `searchable` flag, the DM rule); age screen in onboarding (new UI); teen defaults applied by the server at
sign-up and when the age is first given; honest labels in Settings ("Teen account: Hidden by default …"). Tests:
under-13 blocked, teen defaults, DM rule, search exclusion.

### OQ-27 (later) Fix 8 follow-up: new users lose their Google photo — PROPOSAL, nothing built (2026-11-21)
Found in the security review of `bab47ac..HEAD` (owner: "log it, later"). Since the profile guard is live
(`2026-11-21_cost_guards.sql`, review fix 8), `handle_new_user` still copies the Google `picture` link at sign-up, and
the guard blanks it because it is not a file in our bucket. Live check (counts only): all 11 profiles have no photo.
**Proposal (safe server-side copy; not a protected file):**
- New endpoint `POST /api/account/import-avatar`, called by the app once after sign-in with the user's session.
- It ignores the request body: the user id comes from the verified token, and the picture link is read with the
  service role from that user's own `auth.users` record (identity data), never from the client.
- Only `https://lh3.googleusercontent.com/…` is fetched, with no redirects followed, a 1 MB cap, a 5 s timeout, and only
  JPEG / PNG / WebP by the bytes (not the label). Anything else: no photo, no error shown.
- Server-side re-encode to 400 px with no metadata, upload with the service role as
  `social-media/<uid>/avatar_google_<ts>.jpg`, then set `profiles.avatar_url` with the service role (passes the guard).
- Once per user: only while `avatar_url` is empty, and recorded in a new owner-only table `apex_avatar_imports`
  (`user_id` primary key, `status`, `at`; additive migration, no app access). Existing users get it on their next
  sign-in.
- Privacy: Google sees only Vercel's IP address, never a viewer's. The privacy policy draft should mention the copy.
- Tests offline: stubbed fetch for host / redirect / size / type refusals, once-only, guard passes the stored URL.

### OQ-26 (owner) Supabase API keys: legacy JWT keys → publishable / secret keys — PLAN ONLY, nothing changed (2026-11-21)
**Why:** the app and the Vercel functions use the legacy JWT keys (`anon`, `service_role`). Supabase's docs (read
2026-11-21, `docs/guides/api/api-keys`, `…/migrating-to-new-api-keys`): "deprecating the anon and service_role keys by
the end of 2026", no removal date given; your notice says they retire in 2027. The new keys:
- **publishable** `sb_publishable_…` → role `anon` (or `authenticated` with a user session); safe in the app;
- **secret** `sb_secret_…` → `service_role` (bypasses RLS); server only; Supabase answers 401 when a secret key comes
  with a browser User-Agent. Several secret keys can exist (one per backend part) and be rotated one at a time.
- Neither is a JWT; both belong in the `apikey` header. User sessions are unchanged (users still get their own JWT).
  Legacy keys can be re-activated if a missed client shows up after they are turned off.

**Where each key is used today** (repo search, 2026-11-21):
| Where | Runs on | Key today | Value from | After the move |
|---|---|---|---|---|
| `src/lib/supabase.ts` (protected) | the app (web bundle, Android copy) | anon | `VITE_SUPABASE_ANON_KEY` at build, else a hard-coded legacy anon JWT | publishable |
| `src/services/aiVisionService.ts` (protected) | app → `/api/analyze` | anon, as an `apikey` header Vercel ignores | env, else hard-coded | publishable, or drop the header |
| `src/api/analyze.ts` + `api/analyze.js` (protected) | Vercel | service_role (`SUPABASE_SERVICE_ROLE_KEY`, set since 2026-11-21), else **falls back to anon** | Vercel env | a secret key of its own; no anon fallback |
| `src/api/account/delete.ts` + `api/account/delete.js` | Vercel | anon (user check) + service_role (admin delete) | env; anon hard-coded fallback | publishable + a secret key of its own |
| `src/api/missions/claim.ts` + `api/missions/claim.js` | Vercel | anon + the caller's session (review fix 9: no service key) | env; hard-coded fallback | publishable |
| `api/p/[id].js` | Vercel | anon, sent as `apikey` **and** `Authorization: Bearer` | env; hard-coded fallback | publishable, in `apikey` only |
| `api/admin/ai-control.js` (protected) | Vercel | `ADMIN_API_KEY` (set; rotated by the owner 2026-11-21). The code would use the service_role key as its admin password if that value were ever missing | Vercel env | `ADMIN_API_KEY` only: remove the service-role fallback (a missing value should refuse) |
| `api/scans/*`, `api/verifyIntegrity.js` | Vercel | none | — | — |
| `android/app/src/main/assets/public/assets/index-*.js` | phones | anon, baked into the bundle | release build | new release |
| live scripts (never-run list), `.env.local` | dev machine | anon / service_role | `.env*` | update `.env.local` |
| Part C webhook (not built) | Vercel | — | — | a secret key of its own |

**What changes in code (when you decide; protected parts in their own window, exact diffs first):**
1. Servers read a new env value first (`SUPABASE_SECRET_KEY`, one per function where useful), then the old one, for one
   deploy; the app reads `VITE_SUPABASE_PUBLISHABLE_KEY` first, then the old name.
2. The hard-coded legacy anon JWT fallbacks go (5 files, 2 protected): a missing env value must fail loudly, not fall
   back to a key that will stop working.
3. `api/p/[id].js` sends the key only as `apikey`. `/api/analyze` drops its fallback to the anon key (with the A3
   functions that fallback silently turns the limits off; window 2 already fails closed). `/api/admin/ai-control` drops
   its fallback to `SUPABASE_SERVICE_ROLE_KEY`: if `ADMIN_API_KEY` were ever missing, the admin password would quietly
   become the database's master key, sent as an HTTP header; without the fallback a missing value just answers 500.
4. supabase-js is 2.112.0; the docs give no minimum version, so test on a branch / staging project first: REST, sign-in,
   Storage upload, Realtime chat, `auth.admin.deleteUser` with a secret key.
5. Protected files touched: `src/lib/supabase.ts`, `src/services/aiVisionService.ts`, `src/api/analyze.ts` +
   `api/analyze.js`, `api/admin/ai-control.js`.

**Order:**
1. Create the keys (Supabase → Settings → API Keys): one publishable; secret keys "analyze", "account" (later
   "webhook"). `ADMIN_API_KEY` needs nothing: it was already set, and the owner rotated it to a new random value and
   redeployed on 2026-11-21.
2. **New app release first**, with the publishable key. Legacy keys stay active, so installed old versions keep working.
   Watch the version spread in Play Console.
3. **Then switch the server:** add the secret keys in Vercel, deploy the code that reads them first, check Supabase →
   Logs → API that server requests arrive with the new keys, then remove `SUPABASE_SERVICE_ROLE_KEY` from Vercel.
4. **Then disable legacy:** first query the API logs for any request still using a legacy key (they record the key's
   role and issuer per request), then deactivate; re-activate at once if something breaks.
5. Separate and optional: JWT signing keys (asymmetric) for user sessions — not needed for this move.

**Decision needed before step 4:** every installed app older than step 2 carries the legacy anon key and stops working
(no sign-in, no Feed) once it is disabled. Either add a minimum-version check with an "update the app" screen in step 2
(the app has none today), or wait until those versions are gone.

### OQ-25 (owner) Card photos out of the database — the real egress fix (review fix 10, 2026-11-21)
Every card keeps its full scan photo (~1 MB) as text in `garage.image_url`, so every Feed / profile read downloads it
(database egress) and the database grows ~1 MB per card. Requests cannot be counted in the database (PostgREST reads
are read-only), so the lasting cut is structural: the scanner / store upload a re-encoded ≤300 KB photo plus a 400 px
thumbnail to storage (as the composer does) and keep only the URL. Touches the protected store and scanner
(`useApexStore.ts` record path, `cardImageStorage.ts`, `ScannerModal.tsx`), so it needs its own protected-change
window with exact diffs first. Your call on when; until then: spend cap, egress alert, and the switches in
`db/APPLY_read_limits.md`.
**Owner, 2026-11-21: agreed; planned for the next protected window, after the release.** Exact diffs first for the
three files above; an additive migration with a one-off move of the existing cards (re-encode, upload, keep only the
URL); scanner suite 12/15. It also removes most of the database-growth risk from the security review (6 MB photos in
`garage`).

### OQ-24 (owner, guard tooling) Guard self-test 106/107 since window 1 (2026-11-21)
`scripts/ui-migration/test-guard-hook.mjs`, case "Bash: sanctioned revert to base", runs
`git checkout 91ba2d0 -- src/store/useApexStore.ts` and expects "allow". The hook allows a revert only to the current
`BASE_COMMIT`, which window 1 moved to `18319fc` (owner-approved, D23), so the case now gets "deny". The hook is right;
the test is stale. Proposed: the case reads `BASE_COMMIT` from `BASELINE.md` instead of the fixed hash. Not changed
without your OK (guard tooling).

### OQ-28 (owner) XP has two meanings (found 2026-11-26 from the Leaderboard)
Server `claim_mission_reward` treats `profiles.xp` as TOTAL XP and sets `level = calculate_level_from_xp(xp)` (500 / 1200 / 2200 / ... thresholds). The app (protected store, `getProgressToNextLevel`, Rank `totalXp`) treats `xp` as XP INSIDE the level with `getXPRequired` thresholds (295 for level 1). Live rows are mixed (level 1 with xp 1300; level 3 with xp 198; 9 cards worth 3,210 XP not counted, OQ-21), so Rank (level, then xp) shows a lower total above a higher one. Fix needs one decision: (A) total XP everywhere (server functions as they are; app display and Rank switch to total; one-time recompute of level), or (B) XP-in-level everywhere (server functions changed). Then a one-time data correction (migration, owner applies). Feed: posts intact on the server (2); the "feed disappeared" report needs a screenshot.

### OQ-29 (owner, protected store) Three store paths found while building "Wrong car?" (2026-11-28)
1. **`updateCardUserMetadata`** (`useApexStore.ts:1696-1732`, the old correction form) writes `garage.specs = { ...card.specs, userCorrectionReport }`. App cards carry no `specs` object, so this probably replaces the whole `specs` JSON (generation, trim, engine, `privacyLevel` / `locationSharing`).
   - With `VITE_CARD_CORRECTIONS=on` the new UI no longer calls it.
   - The old path is still reachable with the flag off.
   - Fix in the next protected-store window: merge into the stored `specs` on the server, or retire the action.
2. **`scheduleCardDeletion` / `cancelCardDeletion`** (`:2785`, `:2820`) save the garage with raw `JSON.stringify` (full photos) to localStorage. That is a quota risk; photos are restored either way since `fix/card-photos`. Fix: use `persistLightweightGarage` (same window).
3. **Age data (OQ-22)** gates the "Share this photo" option of "Wrong car?" (`apex_is_adult()` returns false, and the app hides the box). Change `apex_is_adult()` and `canOfferPhotoShare()` when the age work lands.

### OQ-30 (owner) Plain light redesign, open points (D49, 2026-11-29)
1. **Manrope 700 file.** Only 400/500/600 are in the repo (`src/ui/fonts/`); 700–900 use the 600 file (no faux bold). For a true bold, add `manrope-latin-700-normal.woff2` (Fontsource, SIL OFL) to `src/ui/fonts/`. No download was made from here.
2. **Protected screens keep the old look.** `ScannerModal.tsx` and `AiControlCenterModal.tsx` are protected: their own colours and fonts stay until the owner approves a protected-change window (only the inline font names now render Manrope through the aliases in `src/ui/fonts.css`).
3. **Android status bar.** `index.html` sets `theme-color` per theme. The native status-bar style (Capacitor config, not touched) may still be "dark"; check on the phone.
4. **Font aliases stay for now.** The protected `src/App.tsx` sets an inline `'DM Sans'`; `src/ui/fonts.css` maps that name (and the other old names) to Manrope, so it renders Manrope. Remove the aliases only after App.tsx is changed in an approved protected window.
5. **Still dark on purpose:** `ImageCropModal` (photo editor), the camera overlays (white on the camera image), admin and dev panels, and the protected `ScannerModal` / `AiControlCenterModal`.

### OQ-31 (owner, before release) Car shapes in the Pro looks (D62, 2026-12-19)
- Several Pro banners and decorations draw retro cars whose outlines echo real models (wedge supercar, pop-up-lamp
  coupe, 80s dashboards). No names, badges or logos are drawn.
- Question: is the owner comfortable shipping these shapes, or should the closest ones be made more generic first?
  Files: `scripts/looks/source/premium.mjs` (rebuild with `node scripts/looks/build-looks.mjs`).

### OQ-32 (owner, before applying window 10) The extra "GT-R" spelling row (D64, 2026-12-21)
- `model_rarity_overrides` has one row the owner did not list: Nissan "GT-R", 1989–2002, epic. CarNET may name an R32–R34
  Skyline "GT-R" rather than "Skyline GT-R"; without the row such a card gets the server's own model rule for "GT-R", if it has one,
  else the Nissan make tier (common).
- A 2007+ GT-R (R35) is outside the window and is not affected.
- Question: keep the row, or drop it? (Remove its line from the seed in `2026-12-21_carnet_outside.sql` before applying,
  and the self-check still passes.)
- **Answered (owner, 2026-12-21): keep it.** No change to the migration. See D64.

### OQ-33 (owner, protected registry) 67 catalogue records have filler specs (2026-12-22)
- 67 of the 226 records in the scanner's registry say "OEM Verified Spec", 450 hp, 290 km/h, "2015–present", whatever
  the car: Kia Forte, Hyundai Elantra, Ford F-150, Honda CR-V, Toyota RAV4, BMW M4 and others. The phone has no own specs for them.
- `/api/analyze` returns these numbers, and the scanner uses the server's numbers when the phone has none, so such a card can show 450 hp.
- The Haiku path never shows them (estimates or blank). Today's scanner still can.
- Question: blank them in the registry in the next protected window?

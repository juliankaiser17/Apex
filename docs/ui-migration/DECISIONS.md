# Decisions log: UI migration

Each entry records what was decided, why, and whether the owner needs to confirm it.

## Phase 0 (2026-11-11)

### D0-1 Repository and base
The owner's working folder was a GitHub ZIP with no `.git`. At the owner's choice, the real repo was cloned to `C:\Dev\apex-new`. The base is `91ba2d0` on `main` and the work branch is `ui/replace-v1`. The ZIP folder is a read-only reference only.

### D0-2 Design pack location
The brief and `CLAUDE.md` expect `docs/ui-migration/design-source/`. The pack arrived as `apex_design_source/apex_design_source/`, so it was copied byte-identically to `design-source/` and the original was left in place.
The logo set in `apex_logo/` has the same vector paths as `design-source/logo/`, but the design-source SVGs and PNGs carry an embedded C2PA provenance block. **Owner to confirm in P11** which set ships. Proposed: the metadata-free `apex_logo/` files, because the artwork is identical.

### D0-3 Protected set is wider than the brief's minimum
`PROTECTED_FILES.md` also protects these files (rule: if unsure, protect):
- `src/store/useApexStore.ts`: the only caller of `record_car_scan`, plus dedupe and the scan cap. It was already frozen in `scripts/frozen-paths.U.txt`.
- `src/components/scanner/ScannerModal.tsx`: capture, preprocessing, inference and minting logic live in this component.
- `src/types/apex.ts`: `CarCard` is the resolved scan result.
- `vite.config.ts`: it contains the `/api/analyze` Gemini dev proxy.
- `src/lib/supabase.ts` and `cardImageStorage.ts`.
- `src/utils/{vehicleSpecs,marketValuation,scanLimit,privacyPipeline,localRarityEngine,localRarityCache,mastery}.ts`.
- `src/hooks/useLocalRarity.ts`.
- The native camera plugins and generated Android assets.
- `docs/ai/**`, `OWNER_DECISIONS.md`, `POSTPONED_ISSUES.md`.
- 77 scanner scripts.

Consequence: the new UI reads the store through selectors and changes state only through **existing store actions**. New UI state lives in new stores (see OQ-1).

### D0-4 Brief vs. repo conflicts (not resolved silently)
| Brief says | Repo actually has | Handling |
|---|---|---|
| State machine `SEARCHING → TARGET_LOCKED → CAPTURING → ANALYZING → RESOLVED / FAILED` | `ScannerPhase` in `src/hooks/useScannerStateMachine.ts` has 17 states: `IDLE, SEARCHING, CAR_DETECTED, POTENTIAL_DISCOVERY, TRACKING, TARGET_LOST, LOCKING, LOCKED, CAPTURING, CAPTURED, ANALYZING, IDENTIFYING, VERIFYING, REVEALING, DISCOVERED, ALREADY_COLLECTED, ERROR` | P6 maps every real state to the chip/panel. The mapping table is written in P6 and approved by the owner. |
| Preprocessing "up to 1600 px, JPEG 0.90" or "768 px / 82%" | Client and native: 1280 px / JPEG 0.85. Server downscale: 1280 px / 600 KB. 1600/0.90 and 768/82 appear only in scripts. | Documentation only; nothing changes. |
| Paper-throw 120 fps feed physics, LRU preload | The feed is a plain scroll list (`FeedScrollList.tsx`) | P7 restyles what exists. Building physics is new scope; raised as OQ-6. |
| Synthesised soundboard | `utils/audio.ts` synthesised SFX plus an on/off toggle | Reuse as-is. |
| 7 selectable accent themes | 6 live `THEME_COLORS` in `ProfileCustomizationModal`; 7 unused `THEME_ACCENT_PALETTES` in `utils/theme.ts`, where "Apex Red" has the same hex as Apex Gold | OQ-7 |
| 11-phase unboxing reveal is live | `UnboxingReveal.tsx` exists but is never rendered; the live reveal is `DiscoveryReveal.tsx` | P3 layers the reveal pop on the live path. Whether to resurrect the 11 phases is OQ-8. |
| `index.html` boot splash with a 7 s watchdog | `index.html` has no splash or watchdog; the splash is React (`App.tsx`) | P11 restyles the React splash only. |
| "AUTH: GUEST" chip over the bottom bar | It is `AuthDiagnosticPanel`, which renders only in DEV builds | Guest information moves to Settings in the new UI. The DEV diagnostic stays DEV-only. |
| Avatar cropper, AI Control Center entry | Both components are orphans (never rendered) | Parity matrix rows 47–48. Not reintroduced without owner approval. |
| `APEX_HANDOFF.md`, `APEX_SCAN_STATE_MACHINE.md`, `APEX_SCANNER_UI_STATE.md`, `APEX_MOTION_SYSTEM.md`, `APEX_VEHICLE_DATA_SCHEMA.md`, `README.md` | None exist in the repo | The brief's text and the code are the spec. |
| An earlier "Track U" redesign (`docs/ui-redesign/`) describes `src/styles/tokens.css`, `QuestsScreen`, `Slab`, `REVEAL_TIER_TIMINGS` | None of these exist in `src/` | That log is historical; ignored. |
| `npm test` is the regression suite | It calls 3 scripts that don't exist, so it fails at step 6 | A new `npm run test:scanner` runs 15 offline scanner tests (D0-5). `npm test` is recorded as-is. |
| `check:protected` should run in CI | There is no CI (`.github/` absent; `.gitignore` lists `ci.yml`) | Local git hooks only; OQ-9. |

### D0-5 Offline scanner regression definition
`npm run test:scanner` (`scripts/ui-migration/run-scanner-tests.mjs`) runs 15 scanner tests that need no network:
- It strips provider and Supabase credentials and preloads a stub that makes any non-local network call throw.
- It does not stop at the first failure.
- **Baseline:** 12 of 15 pass. 3 fail on the untouched base: `test_m4_csl_collapse_prevention`, `test_registry_and_prompt_invariants` and `test_fine_grained_regression`. These are pre-existing scanner issues and out of scope; the UI work must not change this set.
- `engineIntegration` (`runTests`) always exits 0, so its PASS/FAIL line counts are compared too.

### D0-6 Baseline screenshots are offline
`capture-baseline.mjs` aborts every non-localhost request. Production Supabase, map tiles, Google Fonts, the GSI script and geocoding are therefore unavailable in the baseline shots, so old-UI fonts that load from Google Fonts show fallbacks. A tiny labelled fixture garage (F40, Jesko Absolut, using the design pack's matched photos) is seeded through localStorage. No app file was changed for this.

### D1 Mint timing: Option B now, Option A later (owner decision, 2026-11-11; resolves OPEN_QUESTIONS #1)
- **Reveal, scan recorded** (signed in, online; `card.serverRecorded === true` after `onScanCompleted`):
  - show "Saved to your garage";
  - only a primary **"View in garage"** button.
  - The reveal must **not** call `addCardToGarage` for a recorded scan.
  - **"Remove" is hidden** (owner, 2026-11-11): `garage.pending_deletion_until` doesn't exist, so the 3-day soft delete never persists (OPEN_QUESTIONS B-2, HIGH). No device-only workaround will be built. It returns after the server fix (column, migration, loader mapping) done with the cofounder.
  - "Saved" may only be shown once `card.serverRecorded === true`; that value is set asynchronously (B-7).
- **`record_car_scan` confirmed from the live definition** (`docs/ui-migration/db/record_car_scan.sql`): it mints the `garage` row at scan time and writes `profiles`, `scan_receipts` and `economy_ledger` (plus the local-rarity tables when eligible). Its duplicate check is a per-user, 24-hour `garage.image_hash` count. It probably fails on every call because of schema drift (B-5), so in practice most scans take the "Add to garage" path.
- **Reveal, scan not recorded** (guest, offline, or RPC failure): keep the existing `addCardToGarage` path with an honest label. The behaviour found (read-only, 2026-11-11):
  - `addCardToGarage` calls `record_car_scan` again; it fails for guests.
  - The card is then added on the device only (localStorage), with client-calculated XP and quest progress.
  - For signed-in users, it also directly upserts the `garage` row.
  - A guest's cards are uploaded to their account on the next sign-in by a direct `garage` upsert (`useApexStore.ts:1972-2050`). That upload bypasses `record_car_scan`, so it skips the server dedupe and daily count.
  - Proposed label for guests: **"Add to garage"** plus the note "Saved on this device. Sign in to keep it in your account." For a signed-in user whose recording failed: **"Add to garage"** (retries the RPC).
- **App-side fixes:** planned first, separate commits, offline tests, no protected files.
  - (a) duplicate guard on card id / image hash;
  - (b) no repeated XP or quests on add for recorded scans.
  - **Confirmed (read-only):** the double XP and quests are **device-only**. The client never writes `xp/level/coins` to `profiles` (`useApexStore.ts:1844`: protected by `protect_profile_stats_trigger`). Quests are local only. Missions are verified server-side by counting `garage` rows (`src/api/missions/claim.ts`), and a re-add upserts the same row id, so no second row is created.
  - **One server write does occur:** a re-add of a recorded card upserts its `garage` row and overwrites the server's `xp_earned` with the client value (`useApexStore.ts:2642`). This is reported, not a count.
- **Fake defaults:** the loader is not changed now. The new card adapter shows "Unavailable" for every missing or defaulted value. The defaults are listed as bugs in OPEN_QUESTIONS (B-1).
- **Option A:** split `record_car_scan` so the garage row is created only on tap. This is a later, separate scanner-side task; it needs `supabase/schema.sql` committed and the cofounder's review. **Not started.**

### D0-7 Line endings
The clone uses `core.autocrlf=true`. Checksums hash text files with CRLF→LF normalisation, so a checkout cannot cause false alarms. Binary files are hashed raw.

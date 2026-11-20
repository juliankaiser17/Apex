# Protected-change window 1: A2 step 2 + the scan RPC fix (B-5) — PLAN, NOT APPLIED

Owner request (2026-11-20): one protected-change window covering A2 step 2 (true position to the server; Hidden
sends no coordinates) and the B-5 `record_car_scan` fix as a migration the owner applies, tested in PGlite first.
After applying: scanner suite 12/15, a log check for coordinates, re-protect with new checksums in a separate
owner-approved commit. Nothing below is applied. The guard stays on until the owner lifts it.

> **Owner decisions, 2026-11-20 (DECISIONS D23):** approved as recommended: 2b included; **the quest double-count fix
> (4.2 e) included** (same guarded code); **release first, then B-5**. Guard lift: section 5a. An XP back-fill is
> proposed separately (OPEN_QUESTIONS OQ-21), not built.

## 1. In five lines
1. **Scanner** (`ScannerModal.tsx`, protected): sends the position the phone measured, no phone blur; the server
   (live since 2026-11-20) keeps it owner-only and publishes only a random 0.8–2.5 km point after 5 minutes.
2. **Scan-time call** (`useApexStore.ts` `onScanCompleted`, protected): sends **no** coordinates. The card is minted
   at scan time, before you choose Approx. or Hidden, so the position now goes up only with the save.
3. **Save** (`useApexStore.ts` `addCardToGarage` + the background sync of unsaved cards, protected): a Hidden spot is
   saved with **no** coordinates (B-14); an Approx. spot sends its position plus `specs.locationSharing`.
4. **Post-a-spot screen** (`components/scanner/PostComposer.tsx`, not protected): two choices, Approx. / Hidden,
   honest labels, default = your saved setting; Exact removed (D19).
5. **B-5**: an additive migration adds the three garage columns the scan RPC needs, so it works again. Because it
   then succeeds, the store's second XP award for the same scan must go (2b, part of item 11), or XP doubles.

## 2. What is true after the window (the owner's four conditions)
| Condition | After the window | How it is checked |
|---|---|---|
| True positions only in the owner-only table | Yes. Every garage write passes the live trigger: incoming coordinates go to `spot_locations` (owner-only RLS, no client writes); `garage.latitude/longitude` hold only the published public point. The scan RPC's own insert passes the same trigger. | PGlite: the scan RPC (now working) and the app's upsert, read as another user and as anon. Live: one-row check `c7_true_point_public = 0`. |
| Nothing exact in public columns or logs (B-13) | Public columns: as above. Logs: no `console.*` in `src/` or `api/` prints coordinates (searched 2026-11-20); the local-rarity tracer keeps its geohash cell in memory and sends nothing. The DEV-only scan diagnostic log prints ids, no position. | `grep` over `src/` and `api/` again after the edit (part of the gate below); the one-row check. |
| No coordinates sent for Hidden (B-14) | Yes for this app version: the scan-time call sends none for any spot; the save sends none for Hidden. **Old app versions on the Play Store keep sending them** until users update; the server keeps those owner-only and never shows them (live, verified). | e2e test with stubbed REST: the `record_car_scan` call has `p_latitude: null`; a Hidden save's garage upsert has `latitude: null`; an Approx. save has the position. |
| Scanner suite stays 12/15 | To be run after the edit (offline, as every gate). | `npm run test:scanner -- --compare …` = baseline. |

## 3. Things you should know before deciding
- **B-5 changes what the server counts.** Today every scan RPC call fails (confirmed live), so the server never
  adds scan XP, receipts or ledger entries, and the app shows `profiles.xp` from the server after every restart
  (`useApexStore.ts:2079`). Once the RPC works, scans add server XP from then on. XP earned before the fix is not
  back-filled (a separate decision; check query below shows how far server XP is behind).
- **The repeat XP (2b) must be fixed in the same window.** With the RPC working, `onScanCompleted` awards the scan's
  XP on the phone, and `addCardToGarage` awards it again (line 2556) when you add the card. Server XP is counted
  once, so after a restart the phone would drop back. Fix: skip the second award when the card was recorded by the
  server. Quest progress is already counted twice today (both functions run `processQuestScan`, even while the RPC
  fails): **optional** in this window (one more guarded line), otherwise it stays in item 11.
- **Order matters for old app versions.** Applying B-5 also makes the RPC work for phones on the current Play Store
  version, which send coordinates at scan time and award XP twice on the phone. Privacy: safe (server keeps them
  owner-only, hides Hidden spots on their next save). XP: those phones show double XP until restart. Recommended
  order: release the new app version first, then apply B-5. Or apply B-5 now and accept the XP display issue on old
  versions.
- **Scan cap (A3.1)** needs the scan RPC to work; this window is its prerequisite.

## 4. Exact diffs

### 4.1 `src/components/scanner/ScannerModal.tsx` (protected), around line 483
```diff
       const locationSample = await sampleCoarseLocation();
-      const userLat = user.latitude || 35.6762;
-      const userLng = user.longitude || 139.6503;
-      const offset = applySpatialOffset(userLat, userLng);
+      // A2 step 2 (D19 B): the server applies the location rules (migration 2026-11-20_location_sharing.sql, live),
+      // so the measured position goes up and the server keeps it owner-only, publishing a random 0.8–2.5 km point
+      // after 5 minutes. No position: 0 (the store records "Location Unavailable"), never a sample city.
+      // The old phone-side blur stays only if the server part is switched off (before a rollback).
+      const offset = isServerLocationSharingLive()
+        ? { latApprox: user.latitude || 0, lngApprox: user.longitude || 0 }
+        : applySpatialOffset(user.latitude || 35.6762, user.longitude || 139.6503);
```
plus one import: `import { isServerLocationSharingLive } from '../../ui/flags';`

### 4.2 `src/store/useApexStore.ts` (protected)
(a) `onScanCompleted`, the scan-time call, around line 3060:
```diff
-        p_latitude: card.latApprox !== 0 ? (card.latApprox || null) : null,
-        p_longitude: card.lngApprox !== 0 ? (card.lngApprox || null) : null,
+        // A2 / B-14: no position at scan time. The card is minted before you pick Approx. or Hidden; the position
+        // goes up only with the save (addCardToGarage), which knows your choice.
+        p_latitude: null,
+        p_longitude: null,
```
(b) `addCardToGarage`, the garage upsert, around line 2638:
```diff
-          latitude: authoritativeCard.latApprox || null,
-          longitude: authoritativeCard.lngApprox || null,
+          // A2 / B-14: a Hidden spot is saved without a position
+          latitude: cardPrivacyLevel === 'no_hunt_private' ? null : (authoritativeCard.latApprox || null),
+          longitude: cardPrivacyLevel === 'no_hunt_private' ? null : (authoritativeCard.lngApprox || null),
```
and in the same payload's `specs` (around line 2648):
```diff
           specs: {
             imageHash: authoritativeCard.imageHash || null,
+            // A2 (D20): the spot's own choice; the server uses it over the profile default
+            locationSharing: cardPrivacyLevel === 'no_hunt_private' ? 'hidden' : 'approx',
             generation: authoritativeCard.generation,
```
(c) the background sync of unsaved cards, around line 1989:
```diff
-            latitude: c.latApprox || null,
-            longitude: c.lngApprox || null,
+            // A2 / B-14: a Hidden spot is saved without a position
+            latitude: c.privacyLevel === 'no_hunt_private' ? null : (c.latApprox || null),
+            longitude: c.privacyLevel === 'no_hunt_private' ? null : (c.lngApprox || null),
```
(d) 2b, no second XP award for a scan the server already recorded, around line 2556:
```diff
-      const xpResult = processXpGain(state.user, authoritativeXp, `${authoritativeRarity.toUpperCase()} Discovery`);
+      // 2b (item 11; needed once B-5 is fixed): onScanCompleted already awarded this scan's XP when the server
+      // recorded it; award it here only for a scan the server did not record
+      const alreadyAwarded = (newCard as any).serverRecorded === true;
+      const xpResult = processXpGain(state.user, alreadyAwarded ? 0 : authoritativeXp, `${authoritativeRarity.toUpperCase()} Discovery`);
```
(e) quests counted once (they are counted at scan time by `onScanCompleted`, always, recorded or not), lines 2562–2570:
```diff
-      // Process 3-Tier Quests with real progress tracking
-      const questScanContext = {
-        card: authoritativeCard,
-        scanTimestamp: Date.now(),
-        city: authoritativeCard.city,
-        country: authoritativeCard.country
-      };
-      const questEval = processQuestScan(state.dailyQuests as any, questScanContext);
-      const updatedQuests = questEval.updatedQuests;
+      // item 11: onScanCompleted already counted this scan for the daily quests at scan time (always, recorded or
+      // not); counting it again here doubled every quest step
+      const updatedQuests = state.dailyQuests;
```
Read 2026-11-21: the timed-quest block below (lines 2712–2727) only copies `currentCount` / completion from
`updatedQuests` into the active timed quest, so it then copies the scan-time count, which is right. Nothing else in
`addCardToGarage` uses `questEval`. `processQuestScan` stays imported (still used by `onScanCompleted`, line 3119).
(**included**, owner 2026-11-20; only if the timed-quest block at line ~2714 keeps working with it, which is read and
tested before the commit; if it does not, this part is left out and reported)

### 4.3 `src/components/scanner/PostComposer.tsx` (not protected; a store caller with the same arguments)
```diff
-export type LocationPrivacyOption = 'approx_delayed_5' | 'exact_delayed_15' | 'private_hidden';
+// D19: Exact is not offered; the store still accepts the old value from older callers.
+export type LocationPrivacyOption = 'approx_delayed_5' | 'private_hidden';
@@
-  const [privacyMode, setPrivacyMode] = useState<LocationPrivacyOption>('approx_delayed_5');
+  // default = your saved setting (Map switch / Settings › Privacy)
+  const saved = useLocationSharing(s => s.mode);
+  const [privacyMode, setPrivacyMode] = useState<LocationPrivacyOption>(saved === 'hidden' ? 'private_hidden' : 'approx_delayed_5');
```
Option 1: `1km Approximate Radius` → `Approx. · 0.8–2.5 km, after 5 min`; the `Default` badge only when it is your
saved setting; `Creates a 1km zone on radar for community hunters.` → `Others see a point 0.8–2.5 km from where you
spotted it, 5 minutes after it is saved.`
Option 2 (`Exact Location` · `Pins the precise coordinates directly on the live map.`): removed.
Option 3: `Private Only` → `Hidden`; `Only saved in your private garage collection.` → `Others never see where you
spotted it.`
Import: `useLocationSharing` from `../../features/privacy/locationSharing`.

### 4.4 `src/ui/flags.ts` (not protected)
`isServerLocationSharingLive()`: on by default (the server part is live and verified); off with build env
`VITE_SERVER_LOCATION_SHARING=false`, to be set **before** any rollback of the location migration (otherwise the
measured position would go into the public columns after the rollback).

### 4.5 The B-5 migration (you apply it; not protected)
`db/migrations/2026-11-21_record_car_scan_columns.sql` (+ rollback, apply guide, checks): adds `garage.image_hash
text`, `xp_awarded integer`, `caption text` (nullable, no default), an index for the RPC's 24-hour duplicate check,
and a small trigger that fills `xp_earned` (what the app reads) from `xp_awarded` (what the RPC writes) when empty.
Its step 0 stops with "nothing changed" if anything else the RPC uses is missing (scan_receipts / economy_ledger
columns, helper functions) or if a NOT NULL garage column without a default would block the RPC's insert. The RPC
itself is not edited. Tested in PGlite on your live garage shape (22 columns): see the test list in section 6.

## 5a. Lifting the guard for exactly these two files (owner, before the window)
The guard has three layers; removing only the deny lines is not enough (the PreToolUse hook refuses every edit to a
path in the protected list, whatever the deny list says).
1. `.claude/settings.json`, in `permissions.deny`: delete **line 18** `"Edit(/src/store/useApexStore.ts)",` and
   **line 32** `"Edit(/src/components/scanner/ScannerModal.tsx)",`.
2. `docs/ui-migration/PROTECTED_FILES.md`, in the `protected` block: put `# ` in front of **line 32**
   (`src/store/useApexStore.ts …`) and **line 48** (`src/components/scanner/ScannerModal.tsx …`). The hook re-reads
   this list on every call. No other line covers these two files (checked).
3. Restart Claude Code (permission rules are read at session start), then say "guard lifted".
4. **Put them back** afterwards: `git checkout -- .claude/settings.json docs/ui-migration/PROTECTED_FILES.md`. I do
   this inside the window (you approve the prompt), before any commit; please check afterwards that
   `git diff .claude/settings.json docs/ui-migration/PROTECTED_FILES.md` prints nothing.
The Stop hook still runs `check:protected` at the end of each turn and blocks the turn from ending while a protected
file differs. So the window runs in **one turn**: edit → checks → put the guard back → commits A–C. If any check
fails, I revert the two files (`git checkout -- <file>`), put the guard back, and stop and report instead.

## 5. Order of the window
1. You answer section 3 (order; 2b required; quests optional; back-fill no/later).
2. PGlite tests of the B-5 migration pass (done before showing you this, section 6).
3. You lift the guard: remove the two `Edit(...)` deny lines for `src/store/useApexStore.ts` and
   `src/components/scanner/ScannerModal.tsx` in `.claude/settings.json` (a local change, not committed).
4. I apply 4.1–4.4 exactly as above, nothing else.
5. Checks: scanner suite 12/15 = baseline; the coordinate-log search; tsc, lint, build, e2e both halves (with new
   tests: scan-time call without position, Hidden save without position, Approx. save with position and
   `specs.locationSharing`, the post-a-spot labels and default, no second XP award for a recorded scan), guard
   tests, post-link, SQL tests.
6. You put the two deny lines back (`git checkout .claude/settings.json`).
7. Commit A (code), staged list shown. The pre-commit hook will refuse it (protected files changed): committed with
   `--no-verify` only on your explicit OK, as with X3.
8. Commit B (re-protect, your OK): `node scripts/gen-protected-checksums.mjs` (the two files' new SHA-256), and
   `BASELINE.md` BASE_COMMIT moved to commit A (the checker compares every protected file with the base commit, so
   new checksums alone would still fail). `--no-verify` again (the checksum file is guard tooling).
9. Commit C: `BASELINE.md` GUARD_COMMIT → commit B, as after X3. Then `check:protected` must say OK.
10. You apply the B-5 migration (before or after the release, your choice in section 3), run its checks and the
    location self-test (its T12 then says "scan RPC works, its card has no coordinates").

## 6. PGlite tests for the B-5 migration (offline; live garage shape) — **run 2026-11-20: 18/18 pass** (whole file 69/69)
`node scripts/ui-migration/test-location-sql.mjs`, section 9. Apply guide: `db/APPLY_record_car_scan_columns.md`.
- step 0 stops with "nothing changed" when a needed column is missing;
- after applying: `record_car_scan` returns a card; the garage row has no public coordinates; `spot_locations` has
  none either when the call sent none (scan-time call); a later upsert with a position creates the owner-only row;
- `xp_earned` = `xp_awarded` on the RPC's row; profile XP up by that amount once;
- the same image hash within 24 hours returns `duplicate: true` and writes nothing;
- the location self-test passes and T12 reports "scan RPC works";
- rollback leaves the location migration working (self-test still passes) and the RPC failing again as today.

## 7. Superseded
`proposals/A2_step2_protected_diff.md` (2026-11-20) is replaced by this file: it still sent coordinates at scan time
and for Hidden spots, and had no B-5 or 2b part.

## 8. Read-only checks you can run now (no change)
```sql
-- How far behind is server XP? (scans never added XP on the server while B-5 was broken)
select count(*) as profiles, sum(p.xp) as server_xp, sum(g.cards) as garage_cards
from public.profiles p
left join (select user_id, count(*) cards from public.garage group by 1) g on g.user_id = p.id;
```

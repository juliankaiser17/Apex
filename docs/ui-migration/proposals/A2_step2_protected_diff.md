# A2 step 2 — proposed change to protected files (NOT APPLIED; needs the owner's OK on this exact diff)

DECISIONS D19 B approved the idea ("the phone sends the true position and the server applies the blur"); the
rule is still to show the exact diff first. Nothing below has been edited. After the OK: apply, run the scanner
regression (must stay 12/15 = baseline), `check:protected` (it will report these 3 files as changed: the owner
then updates `PROTECTED_CHECKSUMS.txt` for them, as for any approved protected change), the full gate, commit.

## What step 1 (the migration) already fixes without this diff
- **B-13** (exact GPS uploaded in a rare fallback) and **B-14** (the direct garage upsert sends coordinates for
  Hidden spots): the server trigger now keeps every incoming position owner-only and publishes only a random
  0.8–2.5 km point after 5 minutes, or nothing for Hidden. The phone may keep sending what it sends today.
- **B-15** for new spots: the server's random ring sits on top of the phone's (reversible) blur, so the true spot
  cannot be recovered from the public point.

## What this diff adds
1. **Accuracy:** the phone sends the true position, so the public point is 0.8–2.5 km from the real spot (today's
   phone blur plus the server ring gives up to ~4.7 km). Only when the server part is live
   (`isServerLocationSharingLive()`, a new flag in `src/ui/flags.ts`, off until you confirm the migration):
   before that, sending the true position would publish it.
2. **Honest post-a-spot screen:** today it offers "1km Approximate Radius · Creates a 1km zone on radar" (not what
   happens: 1.5–2.2 km, no zone) and "Exact Location · Pins the precise coordinates directly on the live map"
   (not what happens either; and Exact is removed by D19). With the flag on: two choices, "Approx. · 0.8–2.5 km,
   after 5 min" and "Hidden", defaulting to your saved setting. With the flag off: the same two choices with
   today's true behaviour ("Approx. · 1.5–2.2 km").
3. **Per-spot choice reaches the server:** the record path's garage upsert adds `specs.locationSharing`
   (`approx` / `hidden`), so a spot set to Approx. on this screen is shown even if your profile default is Hidden
   (the server otherwise uses the most private of the two; D20).

## The diff

### `src/components/scanner/ScannerModal.tsx` (about line 483)
```diff
       const locationSample = await sampleCoarseLocation();
-      const userLat = user.latitude || 35.6762;
-      const userLng = user.longitude || 139.6503;
-      const offset = applySpatialOffset(userLat, userLng);
+      // A2 (D19 B): once the server applies the location rules (migration 2026-11-20_location_sharing.sql), the
+      // true position goes up: the server keeps it owner-only and publishes a random 0.8–2.5 km point after
+      // 5 minutes. No position → 0 (the store treats it as "Location Unavailable"), never a sample city.
+      const offset = isServerLocationSharingLive()
+        ? { latApprox: user.latitude || 0, lngApprox: user.longitude || 0 }
+        : applySpatialOffset(user.latitude || 35.6762, user.longitude || 139.6503);
```
plus one import line: `import { isServerLocationSharingLive } from '../../ui/flags';`

### `src/store/useApexStore.ts` (record path, garage upsert `specs`, about line 2647)
```diff
           specs: {
             imageHash: authoritativeCard.imageHash || null,
+            // A2 (D20): the spot's own choice from the post-a-spot screen; the server uses it over the profile default
+            locationSharing: cardPrivacyLevel === 'no_hunt_private' ? 'hidden' : 'approx',
             generation: authoritativeCard.generation,
```
No other store line changes. B-13's fallback (lines ~2367–2371, exact GPS when the scanner fell back) stays: with
the server rules live, sending the true position is the intended behaviour.

### `src/components/scanner/PostComposer.tsx`
```diff
-export type LocationPrivacyOption = 'approx_delayed_5' | 'exact_delayed_15' | 'private_hidden';
+// D19: Exact is not offered any more; the store still accepts the old value from elsewhere.
+export type LocationPrivacyOption = 'approx_delayed_5' | 'private_hidden';
@@
-  const [privacyMode, setPrivacyMode] = useState<LocationPrivacyOption>('approx_delayed_5');
+  // default = your saved setting (Map switch / Settings › Privacy, profiles.location_sharing)
+  const savedSharing = useLocationSharing(s => s.mode);
+  const [privacyMode, setPrivacyMode] = useState<LocationPrivacyOption>(savedSharing === 'hidden' ? 'private_hidden' : 'approx_delayed_5');
+  const serverLive = isServerLocationSharingLive();
```
Option 1 (Approx.): title `1km Approximate Radius` → `Approx. · {serverLive ? '0.8–2.5 km, after 5 min' : '1.5–2.2 km'}`;
badge `Default` shown only when it is your saved setting; description `Creates a 1km zone on radar for community
hunters.` → `Others see a point {serverLive ? '0.8–2.5 km' : '1.5–2.2 km'} from where you spotted it{serverLive ? ', 5 minutes after you post' : ''}.`

Option 2 (`Exact Location` … `Pins the precise coordinates directly on the live map.`): **removed** (the whole
`<div onClick={() => setPrivacyMode('exact_delayed_15')}>` block, lines 172–190).

Option 3: title `Private Only` → `Hidden`; description unchanged (`Only saved in your private garage
collection.`, true).

Two imports: `useLocationSharing` from `src/features/privacy/locationSharing.ts` (new, not protected: the saved
setting, read from and written to `profiles.location_sharing`) and `isServerLocationSharingLive` from
`src/ui/flags.ts`. Nothing else in the screen changes (hunt toggle, comments, buttons).

## Not in this diff (unprotected, step 3–5, after you confirm the migration)
- `src/features/privacy/locationSharing.ts`: load `profiles.location_sharing` at sign-in, save through
  `set_location_sharing`, keep a local copy for guests (fixes B-8).
- The Map switch and Settings › Privacy: two choices, Approx. / Hidden, saved there; honest labels per D19.
- Your own spots on the Map at their true position from `spot_locations` (owner-only read).
- The composer's location line: "visible after 5 minutes" only (no 15-minute exact).

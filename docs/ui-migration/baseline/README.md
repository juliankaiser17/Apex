# Phase 0 baseline (base `91ba2d0`, branch `ui/replace-v1`, 2026-11-11)

## Commands
Raw output is in this folder. The summary is `commands-summary.txt`.

| Command | Exit | Result |
|---|---|---|
| `npm run test:scanner` (`scanner/summary.json`, `scanner-run.txt`) | 1 | **12/15 pass**, 0 network calls attempted. Failing on the base: `test_m4_csl_collapse_prevention` (43 PASS / 9 FAIL lines), `test_registry_and_prompt_invariants` (64/3), `test_fine_grained_regression` (2/2). |
| `npm test` (`npm-test.txt`) | 1 | Steps 1–5 pass (including "109/109 Cloudflare provider tests" and "all production accuracy gates passed"). Step 6 fails with `ERR_MODULE_NOT_FOUND`: `scripts/test_release_forensic_gates.ts` does not exist (nor do steps 7–8). |
| `npx tsc -b` (`typecheck.txt`) | 0 | clean |
| `npm run lint` (`lint.txt`) | 0 | oxlint warnings only: about 3,049 lines from the generated `android/app/src/main/assets/public` bundle and 200 from source. `lint-boundaries` PASSED. |
| `npm run build` (`build.txt`) | 0 | Main chunk 1,447.92 kB (gzip 399.41 kB), with a >500 kB chunk warning. `check-client-bundle` PASSED. |
| `src/utils/__tests__/executeTests.ts` with the no-network preload (`utils-tests.txt`) | 1 | **Not an offline suite.** It made 176 attempts to read production Supabase (`/rest/v1/garage`), all blocked. With network blocked: 15 PASS lines, 1 FAIL ("Test C: existing profile is restored…"). Not part of the regression gate; it would need production Supabase. |

## Guard proofs
- `checker-proof.txt`: `check:protected` fails on a committed edit, an uncommitted edit, a rename, a deletion and an untracked file, then passes after the revert.
- `guard-hook-tests.txt`: 45/45 PreToolUse cases pass; the Stop hook blocks on a protected change.

## Screens (`screens/`, `compare/`, `screens-manifest.json`, `screens-run.txt`)
- **Capture conditions:**
  - 30/30 captured at 390×844 @2x (Chromium, mobile, touch).
  - All external hosts were blocked: Google Fonts, Google GSI, OpenStreetMap tiles, Unsplash. Fonts loaded from Google therefore show fallbacks, and the map has no tiles and says "Location unavailable" (geolocation not granted).
  - The fixture garage holds the Koenigsegg Jesko Absolut (Mythic) and the Ferrari F40 (Legendary), using the design pack's matched photos.
- **Not captured:**
  - The post-scan reveal: it needs a real scan, and the shutter is never pressed.
  - Comments, public profile and DM sheets: they need feed posts, which are unavailable offline.
- **Device:** no emulator or AVD is installed, so device runs are "Not verified on device".
- **Reviewed by eye:**
  - all 30 tiles on a contact sheet;
  - full-size side-by-sides: Home, Garage, Settings, Card detail and Scanner against `Main.png`, `Garage.png`, `Settings.png`, `CardTears.png` and `Scanner.png`;
  - auth at full size.
- **Old-UI elements still present that the brief says must go:**
  - "L1 BEGINNER 0/295 XP" strip;
  - white pill "Open scanner";
  - "AUTH: GUEST" chip;
  - old logo tile in the Garage/Feed headers;
  - pill tab bar with a camera button;
  - "Settings & Preferences" old screen;
  - dashed "Card #003 Scan a car to unlock" slot in Garage.
- **Card detail History tab:** it shows an *estimated* market value range for a fixture with no verified value. The new UI must show "Unavailable" unless the value is verified (brief section 5.1).

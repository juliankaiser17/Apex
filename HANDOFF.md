# HANDOFF (2026-11-29)

## Where things are
- **Branch:** `ui/redesign-light`, created from `feature/card-corrections` at `2b6a687`. That commit carries the photo fix and the "Wrong car?" corrections, and the full e2e passed 70/70 on it.
- **Redesign plan:** approved by the owner. It is in `docs/ui-migration/redesign/PLAN.md`, so read it first.
- **Done:**
  - Phase 0, commit `b7b094d`: D49, rules, `card-samples.html`, before screenshots.
  - Phase 1, commit `dbbcd16`:
    - `src/ui/themeMode.ts` with a Settings → Appearance "Theme" switch, light by default;
    - light and dark tokens in `src/ui/theme.css` and `tokens.ts`, plus app-wide `--apex-*` variables in `src/index.css`;
    - Manrope everywhere through `src/ui/fonts.css`, where the old family names are aliases;
    - the font CDN removed from `index.html`.
  - Phase 2, commit `3e82786`: Home plain and light, flat carousel; `THEME` (CSS-variable colours) in `src/utils/designTokens.ts`.
  - Phase 3, commit `983d0c1`:
    - solid camera button in `TabBar.tsx`;
    - plain `ProgressiveAnalysisOverlay`, `ScanningReticle` and `HunterOverlay`;
    - a dev-only `src/dev/ui/mountScanOverlay.tsx` for screenshots.

    Gate: tsc, lint and build OK; e2e 36/36 + 35/35; scanner 12/15 = baseline.
  - Phase 4, commit `4113ece`: plain `RelicCard` (sample A); Home carousel uses the compact card, about 12% smaller.
    - Gate: e2e 35/36 + 35/35. The one failure was the streak countdown, which passed 2/2 on rerun (timing flake).
    - Scanner 12/15 = baseline.
  - Phase 5a, commit `c1cdcae`: Garage, reveal (`DiscoveryReveal`), card detail (`Card3DDetail`) and the old `HeaderBar`, light and plain.
- **Next: Phase 5b**, the remaining dark screens, one commit each.
  - **How:**
    1. Run `node scripts/ui-migration/redesign-theme-convert.cjs <file>` (`COLORS.*` → `THEME.*`).
    2. Run `node scripts/ui-migration/redesign-class-convert.cjs <file>` (dark Tailwind classes → `var(--apex-*)`; removes blur, shadows and gradients).
    3. Fix leftover hex colours by hand.
    4. Screenshot with `redesign-shots.mjs`.
  - **Done in 5b and 5c** (commits `701be33`, `4d8490d`):
    - 5b: Feed, Map, the Home modals and `UnboxingReveal`;
    - 5c: 20 old modals and sheets (corrections sheet, streak, delete, paywalls, shops, composer, comments, DMs, notifications, vehicle selector, city search, hunts, moderation, old Home header).
  - **Phase 5d**, commit `322ac4e`: old profile modals, onboarding and sign-in, hunts, media composer and confetti.
  - **Fix**, commit `4011fd5`: inline font names changed to Manrope.
  - **Redesign phases 0–5 are done.**
  - **Still dark on purpose:**
    - `ImageCropModal` (photo editor);
    - the camera overlays (white on the camera image);
    - admin and dev panels;
    - the protected `ScannerModal` and `AiControlCenterModal`.

    See OQ-30 in `OPEN_QUESTIONS.md`.
- **What's left for the owner:**
  1. Review on a phone (light and dark; Settings → Appearance → Theme).
  2. Measure Home scrolling on the A54.
  3. Decide whether to restyle the protected scanner screens (needs a protected window).
  4. Optionally add the Manrope 700 file.
  5. Merging and release are the owner's call.
  - **Known flaky e2e tests** (pass on rerun): the streak countdown tick, the composer draft restore, the dev-gallery scan-button page load.

  Grep list: `gradient|glow|blur|drop-shadow|sparkle|italic|#F2C14E|#E8B84B|COLORS\.`. After that, remove the alias faces in `src/ui/fonts.css` once no component names an old font.
- **Screenshots:** `node scripts/ui-migration/redesign-shots.mjs <label> [light|dark]`, saved to `docs/ui-migration/visual-diff/redesign/<label>-<theme>/`.

## Exact next commands
```
git status --short                 # expect only the "leave alone" files below
npm run check:protected            # must say OK
npm run dev                        # dev server for screenshots (use the browser preview, not a shell)
```

## Rules (all still apply)
- **Protected, never edit, format or move:**
  - `src/ai-engine/**`, `api/analyze*`, `api/scans/**`, `api/verifyIntegrity*`, `api/admin/ai-control*`, `eval/**`, `vehicleDatabase.ts`;
  - the scanner state machine and scene engine, and the scan RPCs;
  - `ScannerModal.tsx`, `useScannerStateMachine.ts`, `AiControlCenterModal.tsx`, `src/store/useApexStore.ts`.

  The exact list is `docs/ui-migration/PROTECTED_FILES.md`. If a change would need one of these: **stop and ask the owner.**
- **Never push, deploy, merge, release or open PRs.** Commit locally only.
- **Never** `git reset --hard`, `git clean`, `rm -rf`, force-checkout or restore from backups.
- **Staging:** never `git add -A` or `git add .`. Stage explicit paths. Never commit `.env*`, `.vercel/`, APKs or AABs, keystores or `scratch/`. Never read or print `.env*` or keystore secrets.
- **Keep every `data-testid`** used by the scanner contract (`PROTECTED_FILES.md`) or `scripts/ui-migration/test-ui-e2e.mjs`.
- **Leave these uncommitted files alone** (not ours, do not stage, revert or delete):
  - `.gitignore`, `docs/ui-migration/visual-diff/legal/*.png` and `docs/ui-migration/visual-diff/pro/*.png`, `ios/App/CapApp-SPM/Package.swift`;
  - untracked: `docs/store/ios/`, `docs/ui-migration/apex_design_source/`, `apex_logo/`, `apex_rarity_tiers.xlsx`, `apex_scan_animation.mp4`, `design-source/`, `test-runs/`, `scripts/scan-verify/window6/replay-v6.ts`.
- **Never delete or alter** `public/google296317389459e1cb.html`. Don't touch RevenueCat, Google Sign-In, `ApexCameraPlugin`, Android or iOS config, Gradle, signing or version numbers.
- **No live-network or paid-API scripts.** Scanner tests run offline only.
- **API copies:** `api/*.js` are hand-kept copies of `src/api/*.ts`. Edit both, and don't run the API build script.

## Verification, every phase (show real output; never claim a pass without running it)
```
npx tsc -b
npm run lint
npm run build                      # never while e2e is running
UI_E2E_PART=1 node scripts/ui-migration/test-ui-e2e.mjs
UI_E2E_PART=2 node scripts/ui-migration/test-ui-e2e.mjs
node scripts/ui-migration/check-contrast.mjs
npm run test:scanner               # must equal the 12/15 baseline
npm run check:protected            # must be OK; protected diff must be empty
```
After running the checks:
- Take "after" screenshots in light and dark, next to the "before" ones in `docs/ui-migration/visual-diff/redesign/`.
- Update `PROGRESS.md`.
- Make one local commit per phase.

## Known issues
- **Windows:** starting a process sometimes fails (fork, EPERM). Retry with single commands and no pipes.
- **Guard hook:** it blocks commands containing the words `stash` or `merge` (including `merge-base`). Avoid them.
- **e2e:** it fails if a build runs at the same time.
- **Protected screens keep the old dark look:** `ScannerModal` and `AiControlCenterModal` can't be restyled without owner approval. Log this in `OPEN_QUESTIONS.md`.
- **Owner steps still open (theirs, not ours):**
  - apply the corrections migration (`docs/ui-migration/db/APPLY_card_corrections.md`);
  - set `CARD_CORRECTIONS=on` in Vercel;
  - build the AAB with `VITE_CARD_CORRECTIONS=on`;
  - send the `decision_v6` logs after about a week.
- **Not decided:** replacing `VITE_CARD_CORRECTIONS` with a server-driven flag.
- **Pre-commit hook:** `.git/hooks/pre-commit` runs `check:protected`, but it is **local and not tracked**. A fresh clone or a git bundle on another PC doesn't have it, so run `npm run check:protected` by hand before every commit there.

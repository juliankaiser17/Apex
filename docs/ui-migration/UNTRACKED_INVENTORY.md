# Untracked and ignored files (Phase 0 inventory, 2026-11-11)

Source: `git status --porcelain --ignored` on `ui/replace-v1` at base `91ba2d0`. Nothing listed here was deleted, moved, stashed or cleaned.

## In the clone (`C:\Dev\apex-new`)
| Path | State | Scanner-related? | Notes |
|---|---|---|---|
| `docs/ui-migration/apex_design_source/` | untracked (placed by the owner) | no | Original design pack upload. It was copied byte-identically to `docs/ui-migration/design-source/`. Left in place. |
| `docs/ui-migration/design-source/` | untracked (**owner decision: not committed**) | no | Working copy of the design pack at the path `CLAUDE.md` expects. Kept local only. Every session must have it on disk; restore it from `apex_design_source/apex_design_source/` if it is missing. |
| `docs/ui-migration/apex_logo/` | untracked (placed by the owner) | no | Same artwork as `design-source/logo/`, without the C2PA metadata block. |
| `docs/ui-migration/apex_scan_animation.mp4` | untracked (placed by the owner) | no | Not committed; it is a binary reference. |
| `docs/ui-migration/apex_rarity_tiers.xlsx` | untracked (placed by the owner) | no | Not committed. To be read during the card phase (P2). |
| `docs/ui-migration/**` (all other files) | untracked, new in Phase 0 | no | Phase 0 docs. Committed with explicit paths. |
| `CLAUDE.md` | untracked (copied from the ZIP) | no | Project rules file. |
| `scripts/check-protected-diff.mjs`, `scripts/gen-protected-checksums.mjs`, `scripts/ui-migration/*` | untracked, new in Phase 0 | guard tooling | Guard block in `PROTECTED_FILES.md` |
| `.claude/settings.json` | untracked, new in Phase 0 | guard tooling | Deny rules plus hooks |
| `node_modules/` | ignored | no | Copied offline from the ZIP folder |
| `dist/` | ignored | no | Created by the baseline `npm run build` |

**No protected file is untracked in the clone.** `eval/`, `scratch/`, `api/` and `src/ai-engine/` are all tracked, so `git diff` sees every protected path. The checksum manifest (`PROTECTED_CHECKSUMS.txt`, 693 files) is a second, independent check.

## Only in the owner's ZIP folder (not in git at all)
`C:\Users\DELL\Downloads\apex-new-main\apex-new-main` also contains files that the GitHub repo does not track:
- **A full local Android native project** (`android/` gradle wrapper, `settings.gradle`, `variables.gradle`, `local.properties`, `capacitor-cordova-android-plugins/`, `app/src/main/AndroidManifest.xml`, `app/src/main/res/**`, `app/proguard-rules.pro`, and **`app/src/main/java/org/juliankaiser/apex/MainActivity.java`**). That last file registers the protected `ApexCameraPlugin`, so it is **scanner-related**. Treat it as protected if this project is ever brought into the repo.
- **Build outputs:** `android/app/build/` (188 MB), `android/.gradle/`, `dist/`, and `Apex-debug.apk` / `Apex-release.apk`. Never commit these.
- **No keystores or `.env*` files were found** in either folder.

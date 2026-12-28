# Baseline for the UI migration

BASE_COMMIT: `b70f54ae48b551608f8b39f1a9a6f692f3fdb43f`

**Base moves (owner-approved).** `check:protected` compares every protected file with this commit, so after an approved
protected change the base moves to that change's commit (together with new checksums), and anything changed after it
is flagged again.
- 2026-11-21, protected-change window 1 (DECISIONS D23, `proposals/PROTECTED_WINDOW_1.md`): from the Phase 0 base
  `91ba2d02e635b4027c38df5b6c26f5cfb17e93ed` to commit A `18319fc` (`ScannerModal.tsx`, `useApexStore.ts`). The table
  below still describes the original Phase 0 base.
- 2026-11-22, protected-change window 2 (DECISIONS D27, `proposals/PROTECTED_WINDOW_2.md`): from `18319fc` to
  commit A `c66f192` (`api/analyze.js`, `api/scans/ingest.js`, `src/api/analyze.ts`, `src/services/aiVisionService.ts`,
  `src/utils/scanLimit.ts`).
- 2026-11-22, protected-change window 3 (DECISIONS D31, `proposals/PROTECTED_WINDOW_3.md`): from `c66f192` to
  commit A `acc35ff` (`src/store/useApexStore.ts`).
- 2026-11-22, owner's `npx cap sync android` for the internal-testing build (DECISIONS D32): from `acc35ff` to
  `07c2686` (the Android web bundle and Capacitor files; the manifest now lists 746 files).
- 2026-11-24, owner's second Android sync with the new UI switched on (DECISIONS D33): from `07c2686` to `e29dbc4`.
- 2026-11-24, owner's `capacitor.config.ts` edit (new Google Web client ID, DECISIONS D34): from `e29dbc4` to `1022d91`.
- 2026-12-13, owner's Android sync for the Update 1 build 1.1.0 (monetization on; adds filesystem and
  local-notifications): from `3c5eedc` to `7e7bebe` (the manifest now lists 781 files).
- 2026-12-13, owner's Android sync for the 1.1.0 rebuild ("~1.5 km area" location copy, D56): from `7e7bebe` to
  `b56af59`.
- 2026-12-15, D60 sign-in fix (owner: "Guard lifted, go"; `proposals/PROTECTED_D60_session.md`): from `1d05016` to
  `38a462b` (`useApexStore.ts` only).
- 2026-12-15, owner's Android sync for 1.1.0 / 35 (D60 + feed fix): from `38a462b` to `50d9093` (web assets only).
- 2026-12-16, owner's Android sync for 1.1.0 / 36 (D61 Pro confirmation): from `50d9093` to `7cc5c5e` (web assets only).
- 2026-12-17, owner's Android sync for the 1.1.1 / 37 release candidate (purchase safety, sign-in timeline, Google
  photo app side): from `7cc5c5e` to `1d73e4c` (web assets only).
- 2026-12-28, window 13 (owner: "Lift the guard"; `proposals/PROTECTED_WINDOW_13.md`): from `78b56a1` to
  `b70f54a` (`useApexStore.ts` only).

| Item | Value |
|---|---|
| Base commit | `91ba2d02e635b4027c38df5b6c26f5cfb17e93ed`: "fix(cards): distressed edge texture + stats row column/bar width mismatch" (2026-11-07 23:33 UTC) |
| Source branch | `main` (tracks `origin/main` of the owner's GitHub repo `apex-new`) |
| Work branch | `ui/replace-v1` (created 2026-11-11T13:13Z from the base commit) |
| Clone path | `C:\Dev\apex-new` (cloned by the owner on 2026-11-11) |
| Recorded | 2026-11-11 |
| Node / npm | v24.19.0 / 11.17.0 |
| git | 2.55.0.windows.5, `core.autocrlf=true` (working tree is CRLF, index is LF) |
| TypeScript / Vite / tsx | 6.0.3 / 8.1.5 / 4.21.0 |
| Playwright | 1.63.0 (Chromium 1243 installed in the user cache) |
| oxlint | 1.76.0 |
| `node_modules` | Copied offline from the owner's ZIP folder (`package-lock.json` is byte-identical apart from line endings), not `npm ci` |

## Clone vs. the owner's ZIP folder
The ZIP folder is `C:\Users\DELL\Downloads\apex-new-main\apex-new-main`. Both trees were compared by content (CRLF normalised), excluding `node_modules`, `dist`, `.git`, `*.apk` and Android build outputs:
- **Identical:** 1,047 files, covering all of `src/`, `api/`, `eval/`, `scripts/`, `scratch/`, `docs/` and `ios/`.
- **Only in the ZIP:** `CLAUDE.md` and a full local Android native project (about 1,360 files: `MainActivity.java`, `AndroidManifest.xml`, res, gradle wrapper, `capacitor-cordova-android-plugins/`). That project is **not tracked in git**.
- **Different:** only the generated web bundle in `android/app/src/main/assets/public/` (a different build hash).

## Guard commit
GUARD_COMMIT: `c86796a8f2d3f037b6004bc702f4a9a61b7ea2f4`

Moved 2026-12-13 from `602d77b` to `bf3d4f0` (re-protect after the owner's Android sync for the 1.1.0 rebuild with the
grid location copy), with the owner's approval.

Moved 2026-12-13 from `559d2ff` to `602d77b` (re-protect after the owner's Android sync for the Update 1 build 1.1.0),
with the owner's approval.

Moved 2026-11-24 from `f511aa2` to `549f10f` (re-protect after the owner's `capacitor.config.ts` client ID change),
with the owner's approval (DECISIONS D34).

Moved 2026-11-24 from `d63236b` to `f511aa2` (re-protect after the owner's new-UI Android sync), with the owner's
approval (DECISIONS D33).

Moved 2026-11-22 from `a9c7248` to `d63236b` (re-protect after the owner's Android sync for the internal-testing build),
with the owner's approval (DECISIONS D32).

Moved 2026-11-22 from `aede16e` to commit B `a9c7248` (re-protect after protected-change window 3: new checksum for
`src/store/useApexStore.ts`), with the owner's approval (DECISIONS D31).

Moved 2026-11-22 from `47c90b6` to commit B `aede16e` (re-protect after protected-change window 2: new checksums for
the 5 window files), with the owner's approval (DECISIONS D27).

Moved 2026-11-21 from X3 `4027da9` to commit B `47c90b6` (re-protect after protected-change window 1: new checksums for
`ScannerModal.tsx` and `useApexStore.ts`), with the owner's approval (DECISIONS D23).

Moved from the Phase 0 commit `a6126030f19a832c023956c4fe785ff561c4bb8b` to commit X `f368701` (the guard change) with the owner's approval, 2026-11-12, then to commit X2 `d4f18cc` (fail-safe hook, untracked guard files, pre-commit bypasses, option-prefixed git denies) with the owner's approval, 2026-11-13, then to commit X3 `4027da9` (guard glob `docs/ui-migration/db/**` narrowed to `record_car_scan.sql`, so migrations can live there; committed with `--no-verify` on the owner's explicit OK) with the owner's approval, 2026-11-19.

Originally this was the Phase 0 commit (2026-11-11, author Julian). From here on, `check:protected` also fails if any file in the `guard` block of `PROTECTED_FILES.md` differs from this commit. Changing the guard tooling needs the owner's approval, plus a new GUARD_COMMIT recorded here.

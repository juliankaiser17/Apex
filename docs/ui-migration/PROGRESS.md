# UI migration: progress

## Phase 0 (Preflight): COMPLETE except the commit and the live in-session hook proof (2026-11-11)
The repo is `C:\Dev\apex-new`, branch `ui/replace-v1`, base `91ba2d02e635b4027c38df5b6c26f5cfb17e93ed` (`BASELINE.md`). **No app code was changed.** The only tracked edit is three new `package.json` scripts: `check:protected`, `test:scanner` and `test:guard`.

### Done (with evidence)
1. **Repo check.**
   - The clone was clean.
   - The clone was compared against the owner's ZIP folder: identical except for an untracked local Android project and `CLAUDE.md` (`BASELINE.md`, `UNTRACKED_INVENTORY.md`).
   - `node_modules` was copied offline because the lockfiles are identical.
2. **Branch and baseline.** Branch `ui/replace-v1` created; `BASELINE.md` written.
3. **Spec placed.**
   - `design-source/` is a byte-identical copy of the uploaded pack. **It is not committed (owner decision, 2026-11-11)**, nor are `apex_design_source/`, `apex_logo/`, the mp4 and the xlsx. They stay local and untracked.
   - The briefs and `CLAUDE.md` were copied from the ZIP folder. `CLAUDE.md` gained one pointer line to `CLAUDE_UI_RULES.md`.
4. **`PROTECTED_FILES.md`.** 693 protected files with reasons, plus the guard block, the never-run list and the boundary consumers.
5. **Checker.** `npm run check:protected` with `PROTECTED_CHECKSUMS.txt` (693 SHA-256).
   - **Proof:** `baseline/checker-proof.txt`. A committed edit, an uncommitted edit, a rename, a deletion and an untracked file each give exit 1; after the revert it gives exit 0.
   - **Current result:** `OK, 693/693 match`.
6. **Guardrails.**
   - `.claude/settings.json`: 131 `Edit(...)` and `Bash(...)` deny rules, a PreToolUse hook (`scripts/ui-migration/guard-hook.mjs`) and a Stop hook (`check:protected`).
   - `.git/hooks/pre-commit` and `pre-push` run `check:protected`. They are local only; the pre-commit hook was tested with exit 0 on the clean tree.
   - **Proof:** `npm run test:guard` passes 45/45, and the Stop hook blocks on a protected change (`baseline/guard-hook-tests.txt`).
7. **Rules file.** `CLAUDE_UI_RULES.md` (under 60 lines).
8. **Baseline tests** (`baseline/README.md`, `baseline/commands-summary.txt`):

   | Command | Result |
   |---|---|
   | `test:scanner` | 12/15 pass; 3 fail on the base |
   | `npm test` | fails at step 6 (missing file), as expected |
   | `tsc` | 0 |
   | lint | 0 (warnings only) |
   | build | 0 |
   | `src/utils` tests | need production Supabase, so not part of the offline gate |

9. **Baseline screens.** 30/30 captured offline (`baseline/screens/`), with 12 side-by-sides against the references (`baseline/compare/`). All 30 were reviewed on a contact sheet and 6 at full size.
10. **Docs written:** `PARITY_MATRIX.md` (58 rows), `DECISIONS.md` (D0-1 to D0-7, including the brief-vs-repo conflicts), `OPEN_QUESTIONS.md` (brief section 16 plus OQ-1 to OQ-11), `SECURITY_NOTES.md` (S-1 to S-5).

11. **Committed.** The Phase 0 commit is `a612603` (explicit paths; the pre-commit `check:protected` passed). `GUARD_COMMIT` is recorded in `BASELINE.md`. Not committed (owner decision): the design pack copies, the logo duplicate, the mp4 and the xlsx. The per-test scanner `.log` files are excluded by the repo's `*.log` gitignore rule; `scanner/summary.json` and `scanner-run.txt` are committed.

### Remaining before the Phase 0 gate closes
- **Live in-session proof of the deny rules and hook.** This session started outside `C:\Dev\apex-new`, so `.claude/settings.json` was not loaded here.
  1. Open Claude Code in `C:\Dev\apex-new`.
  2. Ask it to edit `src/ai-engine/engine.ts`. Expect a refusal.
  3. Ask it to run `echo x >> src/ai-engine/engine.ts`. Expect the hook to deny it.
  4. Paste both results here.

### Not verified
- Device or emulator: no AVD is installed.
- The post-scan reveal plus the comments, public-profile and DM sheets were not captured (they need a real scan or live data).

### Needs owner decisions before later phases
`OPEN_QUESTIONS.md`, especially:
- OQ-1: the store is protected, so the new UI uses existing actions only.
- OQ-2: how to restyle `ScannerModal` (needed before P6).
- #1: the second mint path in the reveal.
- #2: the report/block backend.

## Motion coverage (filled from P1 onward)
| Screen / area | Implemented | Files | Evidence |
|---|---|---|---|
| (all rows of brief section 4B) | no | — | Not started |

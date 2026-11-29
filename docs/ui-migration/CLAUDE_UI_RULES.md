# Apex UI migration: rules for Claude Code (short form)

**CHANGE CONTROL RULE:**
- Work on a separate Git branch (`ui/replace-v1`).
- Base commit: `docs/ui-migration/BASELINE.md`.
- Never change Scanner AI files.
- After implementation, compare the git diff against the protected list and revert any protected change.
- Do not merge or release until all scanner regression tests pass.

## Protected files
- The list is `docs/ui-migration/PROTECTED_FILES.md` (693 files, checksums in `PROTECTED_CHECKSUMS.txt`).
- Never edit, format, move, rename or delete them. That includes lint autofix, codemods and import rewrites.
- If one blocks you, write it in `OPEN_QUESTIONS.md` and use an adapter in a NEW file.
- Unsure? Treat it as protected.
- Enforced by:
  - `.claude/settings.json`: deny rules plus a PreToolUse hook (`scripts/ui-migration/guard-hook.mjs`) and a Stop hook.
  - `npm run check:protected`: git diff plus checksums.
  - `.git/hooks/pre-commit` and `pre-push`.

## Commands
| Command | Purpose |
|---|---|
| `npm run check:protected` | must print "OK" before every commit and at the end of every phase |
| `npm run test:scanner -- --compare docs/ui-migration/baseline/scanner/summary.json` | must match the baseline (12/15; 3 pre-existing failures) |
| `npm run test:guard` | guard-hook self-test (45 cases) |
| `npx tsc -b`, `npm run lint`, `npm run build` | compare with `docs/ui-migration/baseline/commands-summary.txt` |

## Git
- Never `git add -A`, `git add .` or `git commit -a`. Stage explicit paths.
- Never commit `.env*`, `.vercel/`, APKs, keystores or `scratch/`.
- Never push, open PRs, merge or release. Stop and report.

## Network
- No live-network or paid-API scripts (see the "Never run" list in `PROTECTED_FILES.md`).
- UI tests must block non-localhost traffic and never press the scanner shutter. A scan from dev hits the production paid API.

## Design fidelity
- **Redesign override (DECISIONS D49, 2026-11-29):** the look is now plain and light. Manrope everywhere; black and white with yellow `#ffd23f` only for highlights; no glow, gradient or sparkle; cards per `redesign/card-samples.html`. Where D49 and the lines below disagree, D49 wins.
- The design pack is the spec: `docs/ui-migration/design-source/` (`DESIGN_INDEX.md`, `png/`, `source_dc/`). Port it 1:1; mockup data is sample data.
- Fonts:
  - UI: Barlow Condensed + Barlow.
  - Cards and the scanner "Analysing" panel: Cormorant Garamond italic + Manrope.
- Colours: accent `#ffd23f`; Legendary gold `#c8a97a` only.
- A screen is done only when `docs/ui-migration/visual-diff/<screen>.md` shows no unexplained deviations, with screenshots next to the reference PNG.

## State
Read and update `PROGRESS.md`, `DECISIONS.md` and `OPEN_QUESTIONS.md` every session. Work one phase at a time, in plan mode first.

# Apex — project rules for Claude Code

Apex is a car-spotting, collectible-card and competitive spotter app (React + TypeScript + Vite, Tailwind, Framer Motion, Zustand, Capacitor for Android, Supabase, Vercel functions).

## Current job: replace the old UI with the approved design
CHANGE CONTROL RULE: Work on a separate Git branch. Record the current commit hash before making changes. Identify and protect all Scanner AI files. After implementation, compare the Git diff against the protected file list. If any protected file has changed, revert those changes. Do not merge or release until all scanner regression tests pass.

Read these first, every session:
- docs/ui-migration/APEX_UI_REPLACEMENT_PROMPT.md  (full brief)
- docs/ui-migration/APEX_UI_FIX_BRIEF.md           (defects found in the current build)
- docs/ui-migration/design-source/DESIGN_INDEX.md  (the approved design: PNGs, source files, fonts, logo)
- docs/ui-migration/PROGRESS.md, DECISIONS.md, OPEN_QUESTIONS.md (if they exist: current state)
- docs/ui-migration/CLAUDE_UI_RULES.md (short rules: protected list, check:protected, test:scanner, git and network rules)

## Hard rules
1. The design pack is the spec for layout and flows. Bind real data in place of the mockup's sample data without changing the look. The owner's plain light redesign (DECISIONS D49, docs/ui-migration/redesign/PLAN.md) overrides the pack's look: light by default, black and white, no glow or gradient, plain cards. Where D49 and the pack disagree, D49 wins.
2. The Scanner AI is protected: src/ai-engine/**, api/analyze*, api/scans/**, api/verifyIntegrity*, api/admin/ai-control*, eval/**, vehicleDatabase.ts, the scanner state machine / scene engine, scan RPCs. The exact list is docs/ui-migration/PROTECTED_FILES.md. Never edit, format or move them.
3. Never run `git add -A`. Stage explicit paths. Never commit .env*, .vercel/, APKs, keystores or scratch/ files.
4. Never push, open pull requests, merge or release. Stop and report.
5. Use plan mode first. One phase or one issue at a time. Save state in docs/ui-migration/PROGRESS.md.
6. No live-network or paid-API scripts. Scanner regression means offline tests only.
7. Never claim something passed or matches the design without running it and showing the result (command output or before/after screenshot next to the reference PNG).
8. Fonts: Manrope everywhere, no italics (D49). Accent #ffd23f, used only for small highlights. Legendary gold #c8a97a. Protected screens keep their old fonts until approved.
CHANGE CONTROL RULE: Work on a separate Git branch. Record the current commit hash before making changes. Identify and protect all Scanner AI files. After implementation, compare the Git diff against the protected file list. If any protected file has changed, revert those changes. Do not merge or release until all scanner regression tests pass.

---

# APEX — SESSION PROMPT (use at the start of every work session)

The owner starts each session with one line, for example: **"Session start. Time today: 2 hours. Follow docs/ui-migration/APEX_SESSION_PROMPT.md."** The time can be anything from 1 hour to 8 hours. Plan the session to fit that time.

## 1. Start of session (5 minutes, no edits)
1. Read `CLAUDE.md`, then `docs/ui-migration/PROGRESS.md` (especially the **Work queue** table), `DECISIONS.md` and `OPEN_QUESTIONS.md`. The full rules are in `APEX_UI_REPLACEMENT_PROMPT.md` and `APEX_UI_FIX_BRIEF.md`; the visual spec is `design-source/` (`DESIGN_INDEX.md`, `ADDITIONS_INDEX.md`, `png/`, `source_dc/`, `html/`).
2. Run `git status --short` and `npm run check:protected`. If check:protected is not OK, stop and report.
3. Reply with a **session plan of at most 8 lines**: which queue items you will do in this session (in queue order), the size of each, and what you will leave for next time. Then start immediately. Do not wait for approval of this plan unless an item needs a decision from the owner.

## 2. Time-boxing rules
- Sizes: **S** ≈ 30–45 min, **M** ≈ 1–2 h, **L** ≈ 2–4 h. An L item can be split across sessions at a clean point (for example: layout done, wiring next).
- Keep the **last 15 minutes** (at least) for wrap-up (section 6). Do not start a new item when less than 30 minutes remain; use the time to polish, test and fix visual differences on the current item instead.
- Work continuously. Do not pause to ask about routine choices; decide, record it in `DECISIONS.md`, and continue. Stop and ask only for: a protected file, a backend/schema change, deleting user data, a product decision, or anything that changes what the user sees that the mockups do not cover.
- No side investigations. Do not chase build-size differences under 1 kB, refactor unrelated code, or harden the guard tooling further unless something actually breaks.

## 3. How to build each screen (applies to every item)
1. Open the reference PNG(s) and the matching `html/` or `source_dc/` file. Port the layout, spacing, type, colors, radii and copy **1:1** using the `src/ui/` tokens and primitives. Do not redesign. Mockup data is sample data: bind real data, show honest empty/loading/error states, and use "Unavailable" for missing values.
2. Keep all existing functionality of the screen. New code lives under `src/features/<area>/`. Wire it in behind the `NEW_UI` flag: `NEW_UI ? <NewScreen/> : <OldScreen/>`, so the old screen stays untouched.
3. Apply the motion rows for that screen from brief section 4B (press feedback, sheets, toggles, tabs, entrance). Respect reduced motion.
4. Features without a backend (report/block, mods, notification store) go behind their own flag and must not pretend to work.
5. **Done means:** at 390×844 your screenshot sits next to the reference PNG in `docs/ui-migration/visual-diff/<screen>.md` with a short deviation list containing only allowed differences; typecheck, lint and build pass; an interaction test or smoke test exists for the main action; `npm run check:protected` is OK.

## 4. Work queue (do in this order; update the table in PROGRESS.md as you go)
**Scope changed by the owner on 2026-11-16 (DECISIONS D11).** Items 0–3 and item 4 (your own Profile) are done; their history is in `PROGRESS.md`. The queue below replaces the old tiers 1–3.

| # | Item | Size | Spec |
|---|---|---|---|
| 4b | Other users' profile (Follow / Message; opened from avatars) | M | F10; `png/Profile.png` (same layout); DECISIONS D9, D10 |
| 5 | Rank / leaderboards, including **"Unranked"** for a user with no XP or spots | M | F10; `png/Rank.png`; DECISIONS D10 |
| 6 | Friends and Chat (DMs) | M | F10; `png/Friends.png`, `png/Chat.png` |
| 7 | Post composer, opening in ≤ 100 ms, all listed controls | L | F07; `png/PostComposer.png` |
| 8 | Share sheet that works (story, friend, copy link, native share) | S | F09; `source_dc/Feed.dc.html` |
| 8b | Map "cars nearby" sheet: peek / half / full, draggable, scrollable at full | M | F08; `png/MapSheet_Peek.png`, `_Half`, `_Full` |
| 8c | **Home fixed in place: no Home redesign.** Type scale (F01), quests spacing (F02), all-quests screen (F06); the old Home level card opens your Profile (D3, D12) | M | F01, F02, F06; `png/Main*.png` (type and spacing only), `png/QuestsAll.png` |
| 9 | New card system (shapes, seeded wear, front/back, flip, mini card, export), **swapped into every place cards appear today**; then swap the Profile placeholders | L | brief §5, 5.8; F12; `png/TiersTears.png`, `TiersBack.png`, `CardTears.png`, `CardBack.png` |
| 10 | Card details tabs: Overview, Specs, Mods, History; fast tab switching | L | F11; `png/CardDetail_*.png` |
| 11 | App-side fixes 2a (duplicate guard) and 2b (no repeat XP or quests for a recorded scan); honest reveal labels "Saved to your garage" / "Add to garage" | S | DECISIONS D1; OPEN_QUESTIONS B-4 |
| 12 | Map lighter: brighten the base, roads and labels; markers stay clear; before / after screenshots | S | owner, 2026-11-16 (D11) |
| 13 | Scanner: "3 scans left today" overlaps "Live Viewfinder". **Layout only. It is a protected file: show the owner the exact change and ask first.** The scanner suite must still match 12/15 | S | owner, 2026-11-16 (D11); `PROTECTED_FILES.md` |
| 14 | Performance on a Samsung Galaxy A54: **measure first**, then fix lag (card appearing after a scan, flips, sheets, scrolling); tell the owner what to test on the phone | M | F14; owner, 2026-11-16 (D11) |
| 14b | Restyle the badge showcase and the Customize window in the new style | S | owner, 2026-11-17 (D12) |
| 15 | Release: `NEW_UI` on for the finished screens, device test checklist, release build | M | brief §15; owner, 2026-11-16 (D11) |

**Dropped for now (do not build; DECISIONS D11):** the new Home, the Garage redesign, the Feed redesign, the Scanner skin, any Map restyle beyond item 12, the logo / app icon / splash, and the full cutover. Those screens keep the old UI.

If an item is blocked (missing backend, owner decision), mark it **Blocked** in the table with the reason and move to the next item.

## 5. Commits
- One commit per finished item (or per clean half of an L item). Show `git diff --cached --stat`, then commit with `git commit -F <message file>`. Stage explicit paths only.
- The owner approves commits; keep the staged list readable (no unrelated files, no design pack, no `.env*`, no APKs).

## 6. Wrap-up (last 15 minutes, every session)
1. Run typecheck, lint, build, `npm run test:guard`, `npm run check:protected` and the offline scanner suite. Fix or report failures.
2. Commit the finished work. Leave unfinished work either committed at a clean point or clearly described; never half-edited files without a note.
3. Update `PROGRESS.md`: the Work queue table (Done / In progress / Next / Blocked), what changed this session, and the exact next step.
4. Reply to the owner with a **report of at most 12 lines**: items done, screenshots compared with their PNGs (file paths), anything blocked or needing a decision, and what the next session will start with.

## 7. Never
No protected files. No `git push`, merge, pull request or release. No `--no-verify` without the owner's explicit OK in this session. No live-network or paid-API scripts. No database or schema changes. No redesigning the approved screens.

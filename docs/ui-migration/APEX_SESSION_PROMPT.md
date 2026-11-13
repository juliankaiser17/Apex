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
**Tier 1: screens that do not match the rest of the app (do these first)**
| # | Item | Size | Spec |
|---|---|---|---|
| 0 | Finish P1 commit (d): `test:ui:e2e`, contrast check, gallery visual-diff | S | brief §13 P1, 4A |
| 1 | Header icons and Settings: one shared header; gear on Home opens the **new** Settings; remove the profile icon from Feed; delete routes to the old settings | M | Fix brief F04; `png/Settings.png`, `Settings_full_length.png` |
| 2 | Notifications and hunts drawer | M | F03; `png/Notifications.png` |
| 3 | Streak sheet | S | F05; `png/StreakModal.png` |
| 4 | Profile | M | F10; `png/Profile.png` (use a sized placeholder for the mini cards until item 9 lands; swap afterwards) |
| 5 | Rank / leaderboards | M | F10; `png/Rank.png` |
| 6 | Friends and Chat (DMs) | M | F10; `png/Friends.png`, `png/Chat.png` |
| 7 | Post composer, opening in ≤ 100 ms, all listed controls | L | F07; `png/PostComposer.png` |
| 8 | Share sheet that works (story, friend, copy link, native share) | S | F09; `source_dc/Feed.dc.html` |
| 8b | Map "cars nearby" sheet: peek / half / full, draggable, scrollable at full | M | F08; `png/MapSheet_Peek.png`, `_Half`, `_Full` |
| 8c | Home typography and quests spacing; all-quests screen | M | F01, F02, F06; `png/Main*.png`, `png/QuestsAll.png` |

**Tier 2: the card system and what depends on it**
| # | Item | Size | Spec |
|---|---|---|---|
| 9 | P2 card system (shapes, seeded wear, front/back, flip, mini card, export); then swap item 4's placeholders | L | brief §5, 5.8; `png/TiersTears.png`, `TiersBack.png`, `CardTears.png`, `CardBack.png`; F12 |
| 10 | Card details: Overview, Specs, Mods, History; fast tab switching | L | F11; `png/CardDetail_*.png` |
| 11 | P3 scan → card adapter and reveal (Option B, fixes 2a/2b, reveal wiring) | L | brief §6, 8.3; DECISIONS D1 |

**Tier 3: the remaining screens and the switch-over**
| # | Item | Size | Spec |
|---|---|---|---|
| 12 | Garage | M | brief 8.4; `png/Garage*.png` |
| 13 | Home (new hero carousel, cockpit, spotlight, nearby, hub) | L | brief 8.1; `png/Main*.png`, `source_dc/Main.dc.html` |
| 14 | Feed (posts, like, follow, sheets) | L | brief 8.5; `png/Feed*.png` |
| 15 | Scanner skin (presentation only) | M | brief 8.2; `png/Scanner.png` |
| 16 | Map restyle | S | brief 8.9; `png/Map.png` |
| 17 | Logo, app icon, splash | S | brief 8.11; `design-source/logo/` |
| 18 | Style audit and performance pass | M | F13, F14 |
| 19 | Switch-over: `NEW_UI` on by default, old UI kept one version as fallback, full test run, release build | M | brief §13 P12, §15 |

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

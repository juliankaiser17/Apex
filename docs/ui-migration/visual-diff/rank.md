# Visual diff: Rank (work queue item 5; fix brief F10; `png/Rank.png`, `html/Rank.html`)

Script: `node scripts/ui-migration/capture-rank.mjs` (offline; signed-in FIXTURE user, level 24, London; Supabase REST
answered by a local stub: ten FIXTURE spotters named as in the mockup, "213 ahead of you"; opened with real taps,
Profile → Rank, then City as in the mockup).

| File | What |
|---|---|
| `rank/rank-screen.png` | `png/Rank.png` next to the app at 390 × 844 @2x (Feed › Ranks) |
| `rank/rank-board.png` | the mockup below its title row next to the board alone |

**Measured (390 px wide):** segmented control 20 / 350 wide, items 81 × 44; pinned row 20 / 350 × 66 (mockup 66);
list rows 350 × 64 (mockup `min-height: 64px`); avatars 40 × 40 after a 30 px rank column and a 14 px gap, as in the mockup's rows (the
mockup's pinned card adds its 16 px padding, as the app's does). Rank numerals Barlow Condensed 22 px (pearl, gold, rare blue for 1–3), handle 14 px, sub line
11 px muted, score Barlow Condensed 18 px, hairline dividers, no card backgrounds per row.

## Deviations (all allowed)
1. **No title row ("‹ RANK"):** the board is the Feed's "Ranks" sub-tab (DECISIONS D14), so the Feed header and the
   Activity / Ranks / Friends tabs stand where the mockup has its back button and title. The board below them is the
   mockup's.
2. **Segmented control is 54 px tall** (44 px items, the shared `Segmented` "fill" layout that F10 asks for: "44 px
   tall"); the mockup draws 40 px items (48 px).
3. **Caption:** "London · all-time XP" instead of "Local area · this week · resets Monday": there is no weekly score
   and nothing resets (D14). Global: "All spotters · all-time XP"; Friends: "You and your friends · all-time XP".
4. **No ▲ / ▼ rank change:** no rank history is stored anywhere (D14).
5. **Sub line of other spotters:** "L41 · 140 spots" instead of "Legendary Spotter · L41": other users' titles are not
   readable (D13). Your own pinned row shows your title, as in the mockup.
6. **Scores are total XP** from the app's level table (every full level plus the XP in the current one), so the sample
   numbers differ from the mockup's.
7. **Old tab bar and the DEV-only "AUTH: GUEST" chip** at the bottom (as on every Feed screen; the new bottom bar was
   dropped with the new Home, D11). Since item 6 the board no longer paints its own background over the old Feed's
   `#0f1012` (no darker box); screenshots re-taken, positions unchanged.
8. **States not mocked:** "Unranked" (pinned rank "—", score "Unranked", "Scan a car to get ranked"), a guest ("Sign in
   to appear in the rankings", rank "—"), no city / country set ("Your city is not set, so there is no city ranking
   yet."), empty list, a failed read with Retry. Tested in `test:ui:e2e` (`rank (…)`).

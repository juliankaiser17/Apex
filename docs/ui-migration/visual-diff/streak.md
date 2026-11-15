# Visual diff: Daily streak sheet (item 3; fix brief F05)

**Captured:** 2026-11-15, at 390×844 @2x, offline, real app at `/` with `NEW_UI` on, opened by tapping the header streak pill. Regenerate with `node scripts/ui-migration/capture-streak.mjs`.
- [streak/streak.png](streak/streak.png): the sheet vs `png/StreakModal.png`.
- [streak/streak-claimed.png](streak/streak-claimed.png): the sheet after pressing Claim (this state is not mocked), next to the same reference.

**State shown (FIXTURE, labelled in the script):** a 12-day streak last claimed yesterday, so today's bonus is claimable, like the mockup. The capture ran on a Sunday.

## Deviations (all allowed, except 4, which needs the owner)
1. **"Day streak"** without "· best 19": no best streak is stored anywhere (DECISIONS D7).
2. **Week strip** shows the real calendar week: Mon–Sat claimed and Sunday as today's ring (the mockup's sample day is Saturday).
3. **Bonus values** "+1,000 XP · 200 coins" and the live "Resets in" countdown: the app's real reward for streak day 13 (`STREAK_REWARDS`, track day 6) and the real time to local midnight. The mockup's "+60 XP · 20 coins" and "05:12:40" are sample data.
4. **No "2 streak freezes · Get more" row.** Freezes cannot be bought anywhere in the app and are never used to protect a streak (OPEN_QUESTIONS B-9), so the row is built but hidden behind `featureFlags.streakFreeze` (off). Everything below it sits 74 px higher than in the mockup. **Owner decision needed** (see B-9).
5. **Milestones** are the app's six real streak badges (3, 7, 14, 30, 60, 100 days) with the badge name on the right. The mockup's four rows with "×1.10 XP" multipliers are sample data: the app has no streak XP multiplier (D7). Row layout, check, ring and "Next · 12 / 14" follow the mockup.
6. **Glass panel** uses the `--surface-glass` token (α .78; the mockup's `.glass` is α .82).
7. **Header behind the scrim** shows the fixture's real values (12d, one unread notification).

## Matches
Sheet top at 120 px, radius 16, accent hairline, handle; "DAILY STREAK" 22 px display with the 20 px close icon in a 44 px target; 44 px flame in `--streak` with its glow; 64 px count; caps label; seven 34 px day circles (accent fill + check, accent ring with glow, hairline circle), 9 px caps labels with today's in text colour; bonus panel (padding 16/18, accent border, caps accent label, muted countdown, 22 px display value, 52 px primary Claim); "MILESTONES" caps; 56 px hairline rows with the 18 px green check / accent ring / hairline ring. Title, flame, count, strip and bonus panel are at the same pixel positions as the reference.

## After Claim (not mocked; D7)
The count becomes 13, today's circle fills with its check, the panel switches to "Tomorrow's bonus" with tomorrow's real reward and "Available in hh:mm:ss", and the button passes loading → success ("Claimed", green, held 1.4 s) and then stays disabled as "Claimed today". "Next" becomes 13 / 14.

## Fixed because of this comparison
- Caps labels and the countdown were 2–3 px short: the mockup's base line height is 1.4, the new UI's is `normal`. The sheet body now uses 1.4.
- The count used tabular digits, which made "12" wider than the mockup's; removed.
- The first "after Claim" capture was covered by the old Level Up modal (the fixture user's first 1,000 XP raises a level; existing behaviour, old UI). The capture dismisses it for the picture.

# Visual diff: Profile (work queue item 4, fix brief F10)

Reference: `design-source/png/Profile.png` (full length, 390 px @2x) and `design-source/html/Profile.html`.
Captured by `node scripts/ui-migration/capture-profile.mjs` on 2026-11-16: the real app at `/`, offline, `NEW_UI` on,
opened with real taps (Home gear → Settings avatar). The data is a labelled FIXTURE shaped like the mockup's sample
data (level 24, 12 cards, a 12-day streak, 4 badges, 6 posts; the photos are the design pack's own sample photos).

| Pair | File |
|---|---|
| Top 844 px | `profile/profile-top.png` |
| Full page | `profile/profile-full.png` |
| New user, empty states (not mocked) | `profile/profile-empty.png` |
| With display name, bio and dream car (D10, not mocked) | `profile/profile-about.png` |
| Settings "Profile appearance" row and the window it opens (D10 a, not mocked; both sides are the app, there is no reference) | `profile/settings-appearance.png` |

## Measured positions (CSS px, left / top / width / height)
| Element | Mockup (from the HTML) | New UI |
|---|---|---|
| Gear | 334 / 52 / 44 / 44 | 334 / 52 / 44 / 44 |
| Avatar | 151 / 90 / 88 / 88 | 151 / 90 / 88 / 88 |
| Stats strip | 20 / 291 / 350 / 65 | 20 / 291 / 350 / 65 |
| Edit profile / Rank row | 20 / 368 / 350 / 44 | 20 / 368 / 350 / 44 |
| Rarest cards row | 20 / 464 / 350 / 152 | 20 / 464 / 350 / 152 |
| Badge chips | 20 / 668 / 350 / 72 | 20 / 668 / 350 / 72 |
| Posts grid | 20 / 792 / 350, 3 columns, 3 px gap | 20 / 792 / 350, 3 columns, 3 px gap |

Both columns were measured with `getBoundingClientRect` in the same offline browser (the mockup from
`html/Profile.html`, the new UI from the running app); they are identical. The @handle (176 / 192 / 38 / 22) and the
title's top and height (218 / 23) are identical too.

## Deviations (all allowed)
1. **Mini cards are sized placeholders** (99 × 152 px, the mockup's box): tier, photo, make, model and XP in the card
   fonts, with a tier-coloured hairline. The tier shapes, wear and stat bars come with the card system (item 9); the
   placeholders are then swapped for `MiniCard` (session prompt, item 4).
2. **Followers tile is not shown** in these captures: the fixture user is a guest, and the count is only shown when
   it could be read for a signed-in account (DECISIONS D9). The strip then has three equal tiles.
3. **Share icon is not shown**: profiles have no link or share target yet (`featureFlags.profileShare`, off; it comes
   with the share sheet, item 8). The gear keeps its position.
4. **Bottom bar and the green "AUTH: GUEST" chip** are the old tab bar and the DEV-only diagnostic. The new bottom bar
   comes with Home (item 13). In the full-page capture the fixed bar covers the "Posts" label.
5. **Sample data vs real data:** title ("Hypercar Hunter" is one of the app's real titles), XP needed for level 24
   (the app's level table), rank number (the app's own leaderboard), badge names and icons (the app's badges with
   the icons the old screen used).
6. **Stats strip background** uses the `--surface-glass` token (alpha .78; the mockup's `.glass` is .82).
7. **Button label** sits about 1 px higher than in the mockup (the shared `Button` primitive's line box).
9. **Display name, bio and dream car (owner decision D10, not mocked):** shown small under the handle and title,
   above the level bar, each only when the user has set it. They push the rest of the screen down by their own
   height (`profile-about.png`). With none set, nothing is rendered: after this change the top, full and empty
   captures were re-taken and are byte-identical to the earlier ones.
10. **"Profile appearance" (owner decision D10 a, not mocked):** a row in the mockup's row style in the new Settings,
    below the mocked sections (`settings.png` and `settings-scrolled.png` re-captured byte-identical). It opens the
    old Customize window, which keeps the old look (in the offline capture its web font and avatar image are blocked).
8. **Empty states (not mocked):** "No cards yet. Scan a car to start your garage.", "No badges yet." with an
   "All badges" chip, "No posts yet."; video posts get a small play mark.

## Other users' Profile (work queue item 4b, 2026-11-19)
Script: `node scripts/ui-migration/capture-public-profile.mjs` (offline; a FIXTURE post in the Feed whose `@handle` is
tapped; Supabase REST answered by a local stub on the page; the design pack's sample photos).

| File | What |
|---|---|
| `profile/public-top.png` | `png/Profile.png` (top 844 px) next to another user's profile, FIXTURE data |
| `profile/public-full.png` | the same, full length |
| `profile/public-notfound.png` | a name with no profile: "Profile not found" (not mocked) |

**Positions (390 px wide, measured in the app):** avatar 151 / 90 / 88 × 88 (same box as your own Profile); level bar
20 / 277 / 350; stats strip 20 / 313 / 350 × 65; Follow / Message 20 / 390 / 350 × 44 (the mockup's Edit profile /
Rank row); rarest cards 20 / 540; posts grid 20 / 744, 3 columns. Everything below the handle sits lower or higher
than on your own Profile only by the lines that differ (deviations 11–13).

### Deviations (all allowed)
11. **Icon row:** a back chevron on the left (the screen is a layer over the Feed, as F10 asks) and "Report or block"
    (⋯) on the right, in the place of the share icon and the gear. Both 44 px.
12. **No driver title line, no streak tile, no badges row:** another user's title, streak and badges are not readable
    (title is stored in their account metadata; the server streak has no "last claimed" date to tell if it is still
    running; badges are device-only). Shown instead, small, only when known: their display name and "Joined Mon
    YYYY" (D10 rule). The strip has Spots, Garage (their total number of cards) and Followers (when the count could
    be read).
13. **Friend request row** under Follow / Message (not mocked; the old window had it): one 44 px outline button,
    "Add friend" / "Request sent · Cancel" / "Accept friend request" (accent border) / "Friends".
14. **Follow** uses the primary (accent) button until followed, then the outline button "Following".
15. Deviations 1 (mini-card placeholders) and 5 (sample data) apply too. Deviation 4 does not: the layer covers the old
    tab bar, as the mockup's screen has none of its own.

# Visual diff: Friends and Chat (work queue item 6; fix brief F10; `png/Friends.png`, `png/Chat.png`)

Script: `node scripts/ui-migration/capture-friends.mjs` (offline; signed-in FIXTURE user; Supabase REST answered by a
local stub: the mockup's 7 friends with its follow state, 2 requests, and the mockup's chat lines; opened with real
taps: Feed › Friends, then Message on @nightdrive, who has no photo).

| File | What |
|---|---|
| `friends/friends-screen.png` | `png/Friends.png` next to the app at 390 × 844 @2x (Feed › Friends) |
| `friends/friends-board.png` | the mockup below its title row next to the board alone |
| `friends/friends-requests.png` | the Requests tab (no mockup; the app only) |
| `friends/chat-screen.png` | `png/Chat.png` next to the app's Chat |

**Measured (390 px wide).**
- **Friends:** search 20 / 350 × 44 (mockup 44); segmented control 20 / 350 (items 44); banner 350 × 56 (mockup 56), on one line; rows 350 × 64; avatars 40; pills 30 px tall (mockup `.pill` 30) inside a 44 px tap target, 8 px apart; caption 10 px, letter-spacing 0.2em; hairline dividers.
- **Chat:** header 104 tall with a hairline below; avatar 40 at x 56 (back button 44 + gap); bubbles from x 20, max 76 %, radius 16 / 16 / 16 / 4 (theirs, surface + hairline) and 16 / 16 / 4 / 16 (yours, accent); day label 10 px; "Seen" 9 px; input 44 px pill (radius 22); send 44 px accent circle; bar padding 12 / 12 / 30.

## Deviations (all allowed)
1. **No title row ("‹ FRIENDS"):** the board is the Feed's "Friends" sub-tab (DECISIONS D15, as Rank in D14), so the
   Feed header and the Activity / Ranks / Friends tabs stand where the mockup has its back button and title.
2. **Segmented control is 54 px tall** (the shared `Segmented` "fill" layout, 44 px items as F10 asks); the mockup
   draws 40 px items (48 px). Its Requests count is the mockup's accent badge (new `badge` option on `Segmented`).
3. **No online dot, "Online" or "Last seen":** the app stores no presence (D15). Sub line: "L33 · London" (level,
   and the city when set). Chat header: "Level 33".
4. **Order and counts are real:** friends sorted by handle; "Friends · 7" counts the FIXTURE friends (the mockup says
   48); the banner names the first request by handle.
5. **Chat: no shared-card bubble and no "+" button** (messages carry text only), so the input starts at x 12.
6. **Chat: "Seen 00:02" sits under your last message** (when the other person has read it; "Sent" before). The mockup
   draws it under their last message.
7. **Send button with an empty input** is drawn as in the mockup (full accent) but marked unavailable; a press sends
   nothing.
8. **Old tab bar and the DEV-only "AUTH: GUEST" chip** at the bottom (as on every Feed screen, D11). The page
   background is the old Feed's `#0f1012` until the Feed is restyled; the board no longer paints its own darker box.
9. **States not mocked:** search results and "No spotters called …", no friends, no requests, a guest ("Sign in to add
   friends and send messages."), a failed read with Retry; Chat loading, empty ("No messages yet. Say hello …"),
   failed send ("Not sent · Tap to retry"), error with Retry, the "…" menu (View profile, Report or block). Tested in
   `test:ui:e2e` (`friends (…)`, `chat (…)`).

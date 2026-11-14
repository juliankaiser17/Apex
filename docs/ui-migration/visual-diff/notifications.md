# Visual diff: Notifications & hunts drawer (item 2; fix brief F03)

**Captured:** 2026-11-14, at 390×844 @2x, offline, real app at `/` with `NEW_UI` on, opened by tapping the header bell. Regenerate with `node scripts/ui-migration/capture-notifications.mjs`.
- [notifications/notifications.png](notifications/notifications.png): the drawer vs `png/Notifications.png`.

**State shown (FIXTURE, labelled in the script):** two live hunts like the mockup's (a Legendary Ferrari F40 1.2 km away with the design pack's `f40_card.jpg`; a Rare Porsche 911 Carrera 0.8 km away with no photo), one unread hunt notification for the F40, plus the store's two real seeded notifications.

## Deviations (all allowed)
1. **Headline** "Ferrari F40" instead of "Ferrari F40 spotted": the real hunt's `carName`; the mockup's wording is sample copy.
2. **Countdown** 04:27 instead of 04:32: a live countdown from `expiresAt` (the capture takes a few seconds to load).
3. **Community rows** are the store's real notifications (OPEN_QUESTIONS #2: a local store, no table). They have no actor, avatar or post thumbnail, so the 38 px circle shows the type icon (reward / system / social / spot) and the bold lead is the title. The mockup's `@user` rows, thumbnails and **Follow back** pill are sample data. Follow back shows only for follow events, and none exist yet (DECISIONS D5).
4. **Clear all** (muted caps, end of the list): the old drawer's function, kept (D5). Not in the mockup.
5. **Drawer colours on tokens:** `--surface` `#14161a` (mockup `#121214`) and `--sheet-border` α .35 (mockup .4), as brief 8.6 asks ("`--surface`, accent hairline"). Radius 18 and the 96 px top follow the mockup.
6. **Tabs** sit 1 css px lower (the primitive's 44 px row); the underline is 1.5 px as in the mockup.
7. **Header behind the scrim** shows the real bell badge; the mockup's dimmed header has none.

## Matches
Handle; "NOTIFICATIONS" 28 px with accent "2 NEW"; accent Mark all read; ALL / HUNTS / COMMUNITY with the selected tab in text colour and the accent underline; LIVE HUNTS label; hunt cards (padding 14, 68 px thumbnail plus border = 70, tier-tinted borders, tier + distance caps, 19 px display headline, accent tabular countdown, accent 44 px Join, glowing unread dot outside the card); the no-photo silhouette; COMMUNITY label, hairline rows ≥ 68 px, 38 px avatar circle, unread dot.

## Fixed because of this comparison
- The thumbnail and avatar were 2 px small: the mockup's border sits outside the box (content-box), and the new UI uses border-box.
- The first capture showed a focus ring on "Mark all read" (opened programmatically, no user input); the capture now opens the drawer with a real tap, as users do.

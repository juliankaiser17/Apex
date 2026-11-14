# Visual diff: Settings (item 1, first half; fix brief F04)

**Captured:** 2026-11-13, at 390×844 @2x, offline. Regenerate with `node scripts/ui-migration/capture-screen.mjs settings Settings.png Settings_full_length.png`.
- [settings/settings.png](settings/settings.png): top of the screen vs `png/Settings.png`.
- [settings/settings-scrolled.png](settings/settings-scrolled.png): scrolled to the end vs the bottom 844 px of `png/Settings_full_length.png`.

**State shown:** the store's default guest user (no username, title "Apex Spotter", 0 blocked users); mockup data is sample data.

## Deviations (all allowed)
1. **Privacy descriptions** are honest copy for what the setting does today ("How your live position shows on the map"; "Exact pin on the map", "About a 1 km zone", "Your position is not shown") instead of the mockup's delay promises. Owner decision D2.
2. **"Allow comments" is hidden** (`featureFlags.commentSettings`, off): no backend stores it. Owner decision D2.
3. **Driver title list:** the app's real 8 titles, without the mockup's level requirements (sample data; titles have no level gates in the app). D2.
4. **Values:** real data (empty guest username, initial instead of "Y", "Apex Spotter", 0 blocked users) instead of sample data.
5. **Scrolled view:** the header (Back + SETTINGS over a fade) stays on top while scrolling, as in the mockup's own layout; the full-length reference export has no header, so its crop shows the content only.
6. **Extra sections (item 1, second half; 2026-11-14):** the old screen's functions are now rows in the mockup's style, placed below the mocked sections so the top of the screen is unchanged (`settings.png` re-captured byte-identical): Local rarity (two switches), Coins & membership, Stats (3×3 grid in the display face; units lowercase as in the mockup's spec rows), About (Privacy Policy, Terms of Use, Clear cache), and Email + Session at the top of Account. Account stays last, as in the mockup. The scrolled view therefore shows these sections where the reference shows Privacy. D2.
7. **"Session: Checking…"** in the gallery capture: the gallery never runs the auth boot. In the app it resolves ("This device only" or "Signed in, synced").
8. **Shared header and gear routing:** see [header.md](header.md).

## Fixed because of this comparison
- The profile avatar showed a broken-image icon when its URL fails to load (offline, or a dead link); it now falls back to the initial.

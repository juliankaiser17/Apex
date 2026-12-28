# Window 13: the app stops writing cards of its own

**Status (2026-12-28): landed on branch `security/garage-server-only`, not pushed, not released.** Owner: "Work out the
fix", then "Lift the guard" (for `src/store/useApexStore.ts` only: apply the patch, lock it again, install the packages,
run the build and scanner tests; push nothing).

**Why:** on 2026-12-28 07:43 UTC one user's Mercedes C-Class was saved twice. `record_car_scan` was called twice
(07:43:12.96 and 07:43:14.56) and made the real card (receipt, 100 XP); 2 seconds later the app's garage upsert added a
second card with the phone's own id (no receipt, no XP, no photo hash). The upsert in `addCardToGarage` writes with
whatever id the card has, so when the scan did not hand back a card id it creates a new card. The sign-in sync in
`initializeSession` does the same for every card on the phone the server never recorded.

The database half is `db/migrations/2026-12-28_garage_server_only.sql` (not protected): the app can then no longer add a
card at all, only update one the scan made, and only its display columns. That half works on its own with the app that is
installed today. This window is the app half, so the app stops trying and tells the player plainly.

**What players notice:** nothing on a normal scan. When the scan did not save (offline, error, same photo twice), the card
stays on that phone with the note "Not saved to your account. Scan the car again to add it." Today such a card was saved
as a common, 0 XP card the server never checked. Offline scans therefore no longer reach the account by themselves.

## The one protected file: `src/store/useApexStore.ts`
The exact diff is `PROTECTED_WINDOW_13_store.patch` (applies cleanly on `scan/haiku-specs` at 25bfeeb).
1. `addCardToGarage` remembers whether the server holds the card (`serverHasCard`: recorded at scan time, or this save's
   `record_car_scan` returned a `card_id`).
2. With a server card: `update(...).eq('id').eq('user_id')` instead of `upsert`, with only the columns the reward lock lets
   the app change (no `id`, `user_id`, `make`, `model`, `rarity`, `xp_earned`, `scanned_at`). An update can never add a card.
3. Without one: nothing is written; the card is marked "not saved" (existing `cloudSyncError` notice in Garage, card
   detail and the reveal).
4. `initializeSession`: the background upsert of unrecorded cards is removed; those cards are marked the same way.

Checked after the lift (`npm ci --ignore-scripts`): `tsc -b` OK, `npm run build` OK (bundle audit passed), `npm run lint`
OK (warnings only, the same ones as before in this file), `test:scanner` 12/15 = baseline, `test:guard` OK,
`check:protected` OK after re-protect. `test-ui-e2e.mjs` (save-flow section) updated to expect a PATCH on the scan's
card and no garage insert for an unrecorded scan; **not run** here (needs a Playwright browser download).

## Order
1. Any time: apply the database file (see `db/APPLY_garage_server_only.md`). No app change needed first.
2. The owner lifts the guard for `src/store/useApexStore.ts` (deny line in `.claude/settings.json`, the line in
   `PROTECTED_FILES.md`). Claude applies the patch, runs every check, re-protects.
3. Ships with the next app release.

## Not in this window (still open, SECURITY_AUDIT L4)
`record_car_scan` is callable straight from the app with any make and model, and its rarity and XP come from the name.
So a modified app can still mint a legendary card with XP and rank points without a photo. The real fix is L4 (a): the
scan server signs its answer and `record_car_scan` creates a card only with a valid signature. Protected scanner files.

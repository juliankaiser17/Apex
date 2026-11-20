# Plan: location delays and blur on the server (OPEN_QUESTIONS OQ-19)

> **Owner decisions, 2026-11-20 (DECISIONS D19) — these override the text below where they differ:**
> - **Exact is removed from public sharing.** Public modes are only **Approx.** (800 m–2.5 km, after 5 minutes) and
>   **Hidden**. Ignore every "Exact … 15 minutes" mode below; you still see your own spots at their true position.
> - **A:** the Map switch becomes the sharing setting (`profiles.location_sharing`: `approx` / `hidden`).
> - **B:** step 2 approved (true position to the server, server-side blur, fixes B-13); the exact diff of the
>   protected files is still shown to the owner before editing; scanner regression must stay 12/15.
> - **C:** existing spots are left as they are.
> - **D:** `pg_cron`; the owner enables the extension.
>
> **Status 2026-11-20:** step 1 written, not applied (`db/APPLY_location_sharing.md`; how it applies D19: DECISIONS
> D20). The trigger runs on INSERT **and UPDATE** of `garage` (the store's direct upserts also write coordinates,
> B-14). Step 2's exact diff: `proposals/A2_step2_protected_diff.md` (waiting for the owner's OK). New: B-15 (the
> phone blur is reversible) and OQ-20.

Owner request (2026-11-20): "Exact" is shown to others after **15 minutes**; "Approx." is an area of **800 m–2.5 km**,
shown after **5 minutes**; "Hidden" is never shown. This plan says what exists today, what has to change, in which
order, and which steps touch protected files. Nothing here is built yet. Written from a read-only look at the code and
`docs/ui-migration/db/record_car_scan.sql`; nothing was checked against the live database.

## 1. What happens today
| Where a location lives | Who can read it | Delay | Blur |
|---|---|---|---|
| Your live position (`user.latitude/longitude`) | Only your phone. `profiles` stores city and country, never coordinates. The Map switch (Exact / Approx. / Hidden) only changes how *you* see yourself. | — | — |
| A spotted car (`garage.latitude/longitude`, written by the scan RPC `record_car_scan`) | Everyone, at once: the Feed reads `posts` with `garage (*)`, also for signed-out readers. The Map shows them as pins. | **None** | 1.5–2.2 km, done on the phone before upload (`ScannerModal` → `applySpatialOffset`); the offset is fixed per spot (seeded from the coordinates) |
| A post's location (composer, `posts.location_label` + `location_visible_at`) | Anyone who can read the post, at once (only the city name; no app screen shows it yet) | Stored, **not enforced** | City only |
| Hunts | Local mock hunts on one phone (`triggerMockHunt`); no server | — | — |

**Two things to fix whatever you decide** (found while looking):
- **Exact position can be uploaded unblurred.** In the store's record path (`useApexStore.ts` ~2355–2370, protected), if the scanner fell back to its built-in sample location, the card gets the user's *exact* GPS coordinates, and those are sent to `record_car_scan` without the blur. Rare (needs the location to arrive between the scan and the save), but it is a raw position leak.
- **The privacy choice is not stored on the server.** `privacyMode` (`exact_delayed_15` / `approx_delayed_5` / `private_hidden`) only decides whether coordinates are sent at all ("Hidden" sends none). The garage row has no column for it, so other phones assume `public_blurred`.

## 2. Target behaviour
- **One setting** (Settings › Privacy, brief 8.8: "Who can see where you spotted a car"), stored in `profiles.location_sharing` (`exact` / `approx` / `hidden`, default `approx`), used as the default for every new spot and post; the post-a-spot screen and the composer can override it per spot or post.
- **Exact:** others see the real spot position **15 minutes** after the scan.
- **Approx.:** others see a point **800 m–2.5 km** away from the real spot (random direction, uniform over that ring, picked **once** on the server and stored, so repeated reads cannot be averaged back), **5 minutes** after the scan.
- **Hidden:** never shown; no pin (city name only, as today).
- **You always see your own spots** at once, at their true position.
- **Map switch:** decide (decision A below) whether it stays "how you see yourself" or becomes this sharing setting. The live position itself stays on the phone in every case.
- **Labels** (once it works, not before): "Exact · others see it after 15 min", "Approx. · 0.8–2.5 km, after 5 min", "Hidden".

## 3. Design (additive; existing readers keep working)
**With Exact removed (D19):** the trigger handles two modes only. `approx` gets the 800 m–2.5 km ring point and `publish_at` = `captured_at` + 5 minutes; `hidden` gets no public point. An incoming `exact` value is treated as `approx`. The `mode` check constraint allows only `approx` and `hidden`.

**Private table for the true position.** New table `spot_locations` (`card_id` primary key → `garage.id`, `user_id`, `lat`, `lng`, `mode`, `captured_at`, `public_lat`, `public_lng`, `publish_at`, `published_at`). RLS: the owner reads and writes their own rows; nobody else reads it. Without a public read, the true position never leaves the owner.

**The public columns stay where readers already look.** `garage.latitude/longitude` stay the public coordinates, but they are filled only when the delay is over:
- A **`BEFORE INSERT` trigger on `garage`** moves the incoming coordinates into `spot_locations`, computes `public_lat/lng` (exact: the same point; approx: the 800 m–2.5 km offset; hidden: null) and `publish_at` (`captured_at` + 15 / 5 minutes), and leaves `garage.latitude/longitude` **null**. The scan RPC itself is not edited.
- A **job every minute** (`pg_cron`, available on Supabase) copies `public_lat/lng` into `garage.latitude/longitude` for rows whose `publish_at` has passed and stamps `published_at`. So the delay is real and enforced on the server, accurate to about a minute.
- The Feed, Map and public profile need no change to read: a spot simply has no pin until its time comes.

**Posts.** The composer writes the location label to a new owner-only table `post_locations` instead of `posts.location_label`; the same job copies it to `posts.location_label` at `location_visible_at`. Today nothing displays it, so this changes nothing visible.

**Existing data.** Existing `garage` rows keep their coordinates (already blurred 1.5–2.2 km on the phone, older than any delay). Optionally re-blur them to the 800 m–2.5 km ring; recommend leaving them.

**Hunts** stay out of scope here (B-12); when hunts move to the server they read the public columns, so they inherit the delay.

## 4. Steps and approvals
| # | Step | Touches | Approval |
|---|---|---|---|
| 1 | Migration: `profiles.location_sharing`, `spot_locations`, `post_locations`, RLS, the `garage` insert trigger, the `pg_cron` job, plus rollback, apply guide and read-only checks | New SQL in `docs/ui-migration/db/migrations/` | You apply it (as with the composer). **The trigger changes what the scan RPC's insert stores** (coordinates go to the private table first), without editing the RPC: needs your OK |
| 2 | Scanner sends the **true** position (no phone-side blur) plus the chosen mode; the server blurs. Fix the unblurred-GPS fallback at the same time | `ScannerModal.tsx`, `useApexStore.ts` record path, `PostComposer.tsx` (**protected**) | Your explicit OK on the exact diff; scanner regression must stay 12/15 = baseline |
| 3 | Settings › Privacy radios and (decision A) the Map switch read and write `profiles.location_sharing`; the composer and post-a-spot default to it | `src/features/settings`, `MapScreen.tsx`, composer | Routine |
| 4 | Your own spots: the Map shows yours at the true position from your phone's copy (already local), others' from the public columns | `MapScreen.tsx` | Routine |
| 5 | Labels switch to the delay wording, behind a flag until steps 1–2 are live | Map, Settings | Routine |
| 6 | Tests: offline app tests with stubbed REST (no pin before `publish_at`, a pin after; labels); a SQL check script you run read-only (trigger output, ring distances 800–2500 m, job timing); a two-account check on phones | `scripts/ui-migration`, `docs/ui-migration/db` | — |

**Without step 2** (protected files untouched), steps 1 and 3–6 still give real **delays** for all modes and the **Hidden** mode. But "Exact" would publish the phone-blurred point, not the true one, and "Approx." would be blurred twice: 1.5–2.2 km on the phone, then 0.8–2.5 km on the server. That's acceptable for privacy, but the labels would have to say "approximate" for both.

## 5. Decisions (answered 2026-11-20, D19: A = the Map switch becomes the sharing setting; B = step 2 approved, diff shown first; C = leave existing spots; D = pg_cron; and Exact removed from public sharing)
- **A. The Map switch:** (1) it becomes the sharing setting, with the same three choices as Settings (recommended: one setting, one place to understand it); or (2) it stays "how you see yourself" and only Settings sets sharing.
- **B. Step 2 (protected scan path):** approve sending the true position to the server, so "Exact" can be exact. Without it, Exact is approximate too.
- **C. Existing spots:** leave as they are (recommended) or re-blur them to the new ring.
- **D. `pg_cron`:** confirm it may be enabled on the project (Database › Extensions). The alternative is a scheduled Vercel function with the service key, which means more parts.

## 6. Risks
- A job outage delays pins (it fails safe: late, never early). A read-only check lists rows past `publish_at` that are still unpublished.
- The trigger runs on every scan insert. It is small (one insert into `spot_locations`), but scan latency should be measured once.
- Clocks: delays use the database clock (`now()`), never the phone's.
- Rollback: drop the job, trigger and tables, and restore `garage` coordinates from `spot_locations.public_lat/lng` (the rollback script does this before dropping).

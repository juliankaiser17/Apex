# Apply guide: CarNET cards outside the catalogue (window 10, D59 / D64)

**Applied by the owner on 2026-12-22** (check: 113 makes, 14 overrides, f308 epic, countach legendary, nsx_2016 epic,
rpc_branch, rpc_source, 2 garage columns, 1 lock). The 2016 NSX is epic, not common as first written here: outside its
override window it goes through the normal rule, and the live `derive_authoritative_rarity` (not in the repository; the
offline test uses a stand-in) rates the NSX epic. That is the approved rule (R4: "outside its window … the normal
rule"), not a defect. **The owner then chose common** (2026-12-22): apply the follow-up below.

**Follow-up, not applied yet:** `migrations/2026-12-22_carnet_nsx_common.sql` adds one override, Honda NSX 2006
onwards → common (final). Paste it in the SQL Editor → Run → "Success". It checks itself before commit (2016-2022 and
"2016 - Now" common, 1990-2005 still epic) and stops with "nothing changed" otherwise. Check:
`select public.apex_outside_rarity('Honda', 'NSX', '2016-2022');` → common. Undo: `2026-12-22_carnet_nsx_common_rollback.sql`.

**Originally: not applied. The owner applies it, in the window 10 guard-lift window** (it changes `record_car_scan`, a protected
scan RPC). Rules approved on 2026-12-20: `proposals/PROTECTED_WINDOW_10.md`, "Owner answers" and "Final rarities".

| File | What it does | Needs |
|---|---|---|
| `migrations/2026-12-21_carnet_outside.sql` | seeds `make_rarity_tiers` (113 makes) and `model_rarity_overrides` (13 approved rows + 1 spelling row), adds `apex_outside_rarity(make, model, years)`, lets `carnet_answers` keep outside answers (`mapped_canonical_id` null) through `carnet_record_outside`, counts the path `outside`, adds the view `carnet_unmapped_weekly`, adds `garage.recognition_source` / `garage.in_catalogue` with the lock `ab_apex_garage_source_lock`, and gives `record_car_scan` branch 4b (rarity) and 4c (saves the source with the card). Stops with "nothing changed" if window 9 is missing, if the live `record_car_scan` is not the saved copy with the uuid fix, or if the live `derive_authoritative_rarity` gives other rarities than the approved table. | `2026-12-14_carnet_budget.sql` (window 9, live), `2026-12-06_record_car_scan_uuid_fix.sql` (live) |
| `migrations/2026-12-21_carnet_outside_rollback.sql` | undo: `record_car_scan` back to the uuid-fixed text, outside answers deleted, seed tables / rule / view gone, window 9 functions as they were, the two garage columns and their lock gone. Cards already given keep their rarity and XP (their card back says "AI guess" again after a restart). | — |

## The rule (`apex_outside_rarity`)
1. **Override** (`model_rarity_overrides`, normalised make + model; a row with years applies only when CarNET's
   generation lies inside them): that rarity, **final**, no bump.
2. **Server model rule** `derive_authoritative_rarity(make, model, first year, 1.0)`, when it says more than common:
   that tier **+ classic bump**.
3. **Make tier** (`make_rarity_tiers`) **+ classic bump**.
4. Unknown make: **common** (listed in `carnet_unmapped_weekly`).

Classic bump: +1 if the generation ended before 1995, +2 if before 1975 (strict: "1968–1976" is +1). A generation still
built ("2018-", "2016 - Now") gets none. Everything is capped at **legendary**; mythic stays catalogue-only.

**Spelling row (kept, owner 2026-12-21, OQ-32):** `Nissan GT-R 1989–2002 → epic`, next to `Skyline GT-R`, in case
CarNET labels the R32–R34 as "GT-R". The R35 (2007–) is outside the window and unaffected.

## The card's recognition source (owner, 2026-12-21)
`record_car_scan` (4c) saves it with the card, from the server's own rows only:
| `recognition_source` | `in_catalogue` | When |
|---|---|---|
| `carnet` | false | outside card whose rarity came from a confirmed `carnet_answers` row (branch 4b) |
| `ai_guess` | false | `not_in_catalogue` card without such a row |
| `carnet` | true | catalogue card; the photo has a `carnet_answers` row with the same canonical id |
| `pipeline` | true | every other card |

Null = a card from before this migration. Direct app writes to `garage` (anon / authenticated) cannot set or change
either column: an insert saves null, an update keeps the old value. The app reads them back after a restart
(`src/features/cards/cardSource.ts`), so the card back still says "CarNET · Not a catalogue card" or "AI guess".

## How a card gets its rarity
- `/api/analyze` (after the window 10 code edit): CarNET is confident (≥ 0.85), the car is not in the catalogue, and
  the pipeline names the **same make**. Then it calls `carnet_record_outside(hash, make, model, generation, years,
  probability)`, which keeps the answer for this photo and returns the rarity shown on the reveal.
- `record_car_scan` branch 4b: when the phone records a `not_in_catalogue` card whose image hash has such a row and
  the same normalised make, the rarity comes from that row (`apex_outside_rarity` on the server's make, model and
  years). XP, rank points, the receipt and the ledger follow from it as for any card. Anything else: today's rule.

## Steps (owner)
1. Supabase → SQL Editor → paste the whole of `2026-12-21_carnet_outside.sql` → **Run**. Expect "Success".
   - Already applied the first draft (2026-12-21, without 4c)? Running the new file over it is safe: step 7 accepts it.
   - "carnet_outside migration stopped, nothing changed: …" → send me the whole message. The likely one is the
     self-check ("the live derive_authoritative_rarity gives other rarities than the approved table: …"): the live
     server rule's text is not in the repository, so the test used a stand-in.
2. Check (read-only):
   ```sql
   select (select count(*) from make_rarity_tiers) makes,             -- 113
          (select count(*) from model_rarity_overrides) overrides,    -- 14
          public.apex_outside_rarity('Ferrari', '308', '1975-1985') f308,          -- epic
          public.apex_outside_rarity('Lamborghini', 'Countach', '1974-1978') countach, -- legendary
          public.apex_outside_rarity('Honda', 'NSX', '2016-2022') nsx_2016,        -- the live server rule's NSX rating (epic on 2026-12-22)
          strpos(p.prosrc, 'Window 10 (D59)') > 0 as rpc_branch,                 -- true
          strpos(p.prosrc, '4c. Window 10 (D64)') > 0 as rpc_source,             -- true
          (select count(*) from information_schema.columns where table_name = 'garage'
             and column_name in ('recognition_source', 'in_catalogue')) garage_cols,  -- 2
          (select count(*) from pg_trigger where tgname = 'ab_apex_garage_source_lock') source_lock -- 1
     from pg_proc p
    where p.oid = to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)');
   ```
3. Nothing changes for players until `CARNET_OUTSIDE_ENABLED=true` on the server **and** the app is 1.1.3 / 39
   (`CARNET_OUTSIDE_MIN_APP_BUILD`, default 39).

## Weekly review
```sql
select * from carnet_unmapped_weekly limit 20;            -- makes to add to make_rarity_tiers
select by_path from carnet_usage order by day desc limit 7; -- 'outside' = outside answers used (part of 'fallback')
select carnet_make, carnet_model, carnet_years, probability, created_at
  from carnet_answers where mapped_canonical_id is null order by created_at desc limit 50;
```
Add a make: `insert into make_rarity_tiers (make, rarity) values (apex_norm_make('VinFast'), 'common');`

## Privacy
`carnet_answers` stays as in window 9: photo hash, CarNET's answer, probability, time. No user, photo or location.
Kept 180 days. The seed tables and the view are server-only (RLS on, no client grants).

**Tested offline:** `node scripts/ui-migration/test-carnet-outside-sql.mjs` (PGlite): every row of the approved table,
windows, cap, unknown make, bump boundaries, XP for one outside card through the real `record_car_scan`, phone
claims refused, the saved recognition source for each kind of card, the app unable to set or change it, access, the
three stops, rollback and re-apply (101 checks).

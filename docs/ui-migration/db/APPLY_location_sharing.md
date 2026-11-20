# Applying the location-sharing migration (A2 / OQ-19; DECISIONS D19, D20)

Files in `migrations/` (nothing in the app applies them; Claude never applies them):
- `2026-11-20_location_sharing.sql` — apply. `2026-11-20_location_sharing_rollback.sql` — undo.
- `2026-11-20_location_sharing_legacy_hidden.sql` and `…_legacy_reblur.sql` — **optional** (your decisions, steps
  6 and 6b), each with its own `…_rollback.sql`.
- `../checks/2026-11-20_location_sharing_selftest.sql` — a test you run after applying; it saves nothing.

**What it changes on the server**
- `profiles.location_sharing` (`approx` / `hidden`, default `approx` for everyone, new and existing) and the RPC
  `set_location_sharing(p_mode)`. The app will save the Map / Settings switch there (fixes B-8).
- New owner-only tables `spot_locations` (true position of each spot) and `post_locations` (a post's city label
  until it may be shown). Nobody else can read them; no client can write them.
- A trigger on `garage` (insert and update): `garage.latitude/longitude` only ever hold the **public** point —
  800 m–2.5 km from the true spot, picked once, shown 5 minutes after the server received the spot; never for
  Hidden. **This changes what the scan RPC `record_car_scan` stores** (its coordinates go to `spot_locations`
  first) without editing the RPC. It also catches the app's direct garage upserts, which today send coordinates
  even for Hidden spots (D20).
- A trigger on `posts`: `posts.location_label` stays empty until at least 5 minutes after the post.
- A `pg_cron` job `apex-publish-locations`, every minute, publishes what is due.
- Existing spots and posts keep what they show today (D19 C), except as step 6 says.

## Steps
1. **Enable `pg_cron`:** Supabase dashboard → Database → Extensions → search `pg_cron` → enable. (The migration
   stops with "Missing: extension pg_cron" if this is not done; nothing is changed then.)
2. **Before picture (optional, read-only):** run checks 1 and 8 below and keep the output.
3. SQL Editor → New query → paste the whole of `2026-11-20_location_sharing.sql` → **Run**. One transaction: all
   of it is applied or nothing.
   - `location_sharing migration stopped, nothing changed. Missing: …` → a column has another name in your
     database. Send me the message.
4. Run **"All checks in one row"** (at the end of this file) and compare with the expected results. (The numbered
   checks below are the same queries one by one; pasted together the editor would show only the last.)
   A successful step 3 shows one result: `schedule` = a job id (e.g. `1`).
5. **Self-test:** paste and run `checks/2026-11-20_location_sharing_selftest.sql`. It ends with an error message
   **on purpose** (that is what rolls everything back):
   - `APEX SELF-TEST PASSED: 11 checks …` → good (10 if your garage has no `specs` column; the message says so).
   - `APEX SELF-TEST FAILED [Tn] …` or any other error → send me the whole message. Nothing was saved either way.
   It uses your first two profiles as test users A and B, only inside the rolled-back block, and locks the garage
   table for well under a second.
6. **Optional, legacy Hidden spots:** check 8 shows how many old spots were marked Hidden but still have
   coordinates (from the app's direct upsert). If you want them hidden now, run
   `2026-11-20_location_sharing_legacy_hidden.sql` (moves those coordinates into the owner-only table and clears
   the public columns; nothing is deleted). Then check 8 shows 0.
6b. **Required (owner decision 2026-11-20, OQ-20 a; corrects D19 C), re-blur all other old spots (B-15):** old points were blurred on the phone with an
   offset computed from the true position, so they can be turned back into the true spot (to a few metres, among
   5–16 candidates; checked offline). `2026-11-20_location_sharing_legacy_reblur.sql` gives each old spot a new,
   server-random point 0.8–2.5 km from its current one (not reversible). Run it after step 6 if you use step 6.
   Check 9 shows how many rows it touches before, and 0 after. Pins of old spots move once.
7. Tell me it is applied and the self-test passed. Then I wire the app (the Map / Settings switch saves to
   `profiles.location_sharing`, your own spots on the map from `spot_locations`, the honest labels) and test it.
   Until then the app behaves as today; the server already applies the delay and the blur to everything new.

**What you will notice right after applying:** a new spot shows no pin to anyone (you included, on another phone)
for about 5 minutes, then a pin 0.8–2.5 km from where it was spotted. Your own phone keeps the card's local
position until it reloads your garage from the server (sign-in, app restart); from then on, until the app is
wired (step 7), you also see your own spots at the public point. That is less precise for you, never less private.

**Undo:** if you ran step 6b, first run `…_legacy_reblur_rollback.sql`; if you ran step 6, then
`…_legacy_hidden_rollback.sql`. Then run
`2026-11-20_location_sharing_rollback.sql`: it stops the job, puts the public points (never the true ones) and
the post labels back where the app reads them, then removes the tables, functions, triggers and the setting
column. The true positions and everyone's saved setting are deleted by it.

## Read-only checks (run after applying)
```sql
-- 1. The setting column: one line 'approx' with your number of profiles (right after applying).
select location_sharing, count(*) from public.profiles group by 1;

-- 2. The two new tables, RLS on (relrowsecurity = true for both).
select relname, relrowsecurity from pg_class
where relnamespace = 'public'::regnamespace and relname in ('spot_locations', 'post_locations');

-- 3. Policies: exactly spot_locations_owner_select and post_locations_owner_select, both SELECT, role authenticated.
select tablename, policyname, cmd, roles from pg_policies
where schemaname = 'public' and tablename in ('spot_locations', 'post_locations');

-- 4. Table rights: only "authenticated / SELECT" on each table (no anon, no INSERT / UPDATE / DELETE).
select table_name, grantee, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('spot_locations', 'post_locations') and grantee in ('anon', 'authenticated')
order by 1, 2, 3;

-- 5. The triggers: zz_apex_location_guard on garage and on posts, enabled ('O').
select tgrelid::regclass, tgname, tgenabled from pg_trigger where tgname = 'zz_apex_location_guard';

-- 6. The job: one row, schedule '* * * * *', active; and its last runs succeed (status 'succeeded').
select jobid, jobname, schedule, active from cron.job where jobname = 'apex-publish-locations';
select status, return_message, start_time from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'apex-publish-locations')
order by start_time desc limit 5;

-- 7. Health, any time later. Every number should be 0, and the distances between 800 and 2500.
select
  (select count(*) from public.spot_locations
    where mode = 'approx' and published_at is null and publish_at < now() - interval '3 minutes') as overdue_spots,
  (select count(*) from public.garage g join public.spot_locations s on s.card_id = g.id
    where g.latitude = s.lat and g.longitude = s.lng)                                           as true_point_public,
  (select count(*) from public.garage g join public.spot_locations s on s.card_id = g.id
    where s.mode = 'hidden' and g.latitude is not null)                                         as hidden_with_point,
  (select count(*) from public.garage g join public.spot_locations s on s.card_id = g.id
    where s.published_at is null and g.latitude is not null)                                    as early_point,
  (select round(min(public.apex_distance_m(lat, lng, public_lat, public_lng))::numeric) from public.spot_locations where mode = 'approx') as min_m,
  (select round(max(public.apex_distance_m(lat, lng, public_lat, public_lng))::numeric) from public.spot_locations where mode = 'approx') as max_m;

-- 8. Old spots marked Hidden that still show coordinates (step 6). Before the optional file: some number;
--    after it: 0.
select count(*) as legacy_hidden_with_point from public.garage g
where to_jsonb(g) #>> '{specs,privacyLevel}' = 'no_hunt_private' and g.latitude is not null;

-- 9. Old spots with a reversible phone-blurred point (step 6b). Before: some number; after: 0.
select count(*) as legacy_reversible from public.garage g
where g.latitude is not null and not exists (select 1 from public.spot_locations s where s.card_id = g.id);
```

## All checks in one row (the SQL editor shows only the last statement's result)
Paste this alone. Expected right after applying: `c1` = `approx:<your profile count>`; `c2` = both `true`;
`c3` = the two `…_owner_select/SELECT` policies; `c4` = `post_locations:authenticated:SELECT, spot_locations:authenticated:SELECT`
only; `c5` = `garage=O, posts=O`; `c6` = `apex-publish-locations * * * * * active=true`; `c7_*` = 0; `c8`, `c9` =
some number before steps 6 / 6b, **0 after**.
```sql
select
  (select string_agg(location_sharing || ':' || n::text, ', ') from (select location_sharing, count(*) n from public.profiles group by 1) x) as c1_sharing,
  (select string_agg(relname::text || '=' || relrowsecurity::text, ', ' order by relname) from pg_class
    where relnamespace = 'public'::regnamespace and relname in ('spot_locations', 'post_locations')) as c2_rls,
  (select string_agg(tablename::text || '.' || policyname::text || '/' || cmd, ', ' order by tablename) from pg_policies
    where schemaname = 'public' and tablename in ('spot_locations', 'post_locations')) as c3_policies,
  (select string_agg(table_name::text || ':' || grantee::text || ':' || privilege_type::text, ', ' order by table_name, grantee, privilege_type)
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('spot_locations', 'post_locations') and grantee in ('anon', 'authenticated')) as c4_grants,
  (select string_agg(tgrelid::regclass::text || '=' || tgenabled::text, ', ' order by tgrelid::regclass::text) from pg_trigger
    where tgname = 'zz_apex_location_guard') as c5_triggers,
  (select string_agg(jobname || ' ' || schedule || ' active=' || active::text, ', ') from cron.job where jobname = 'apex-publish-locations') as c6_job,
  (select count(*) from public.spot_locations where mode = 'approx' and published_at is null and publish_at < now() - interval '3 minutes') as c7_overdue,
  (select count(*) from public.garage g join public.spot_locations s on s.card_id = g.id where g.latitude = s.lat and g.longitude = s.lng) as c7_true_point_public,
  (select count(*) from public.garage g join public.spot_locations s on s.card_id = g.id where s.mode = 'hidden' and g.latitude is not null) as c7_hidden_with_point,
  (select count(*) from public.garage g join public.spot_locations s on s.card_id = g.id where s.published_at is null and g.latitude is not null) as c7_early_point,
  (select count(*) from public.garage g where to_jsonb(g) #>> '{specs,privacyLevel}' = 'no_hunt_private' and g.latitude is not null) as c8_legacy_hidden,
  (select count(*) from public.garage g where g.latitude is not null and not exists (select 1 from public.spot_locations s where s.card_id = g.id)) as c9_legacy_reversible;
```

**Not verified from here:** Claude cannot reach the database (offline rule) and has no local Postgres, so the SQL
has not been run anywhere yet. The self-test (step 5) is the first run; please send its message whatever it says.

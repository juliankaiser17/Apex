-- Apex: location sharing enforced on the server (NEXT_SESSION_PROMPT A2; OQ-19; DECISIONS D19, D20).
-- NOT APPLIED by the app or by Claude. Apply by hand in the Supabase SQL editor: docs/ui-migration/db/APPLY_location_sharing.md.
-- Undo: 2026-11-20_location_sharing_rollback.sql.
--
-- What other people can see (D19: Exact is removed from public sharing):
--   * approx : a point 800 m - 2.5 km from the true spot, random direction, picked ONCE here and stored (never
--              re-randomised, so repeated reads cannot be averaged back to the real spot); visible 5 minutes after
--              the server first received the spot (database clock, never the phone's).
--   * hidden : no coordinates for anyone else, ever.
--   You always keep your true position (owner-only table below).
--
-- How (additive; the scan RPC record_car_scan and every existing reader are NOT edited):
--   1. profiles.location_sharing ('approx' | 'hidden', default 'approx') + RPC set_location_sharing(p_mode).
--   2. spot_locations: the true position of each spot, owner-only (RLS; no client writes at all).
--   3. A BEFORE INSERT OR UPDATE trigger on garage. Whatever a client or RPC writes into garage.latitude/longitude,
--      the trigger moves it into spot_locations and leaves garage.latitude/longitude = the PUBLISHED public point
--      (null until the delay is over; always null for hidden). So garage.latitude/longitude are never raw
--      coordinates any more: they are the one public door that the Feed (garage(*)), the Map, profiles and the
--      public link pages already read. Covers the scan RPC insert, the store's direct garage upserts (which today
--      send coordinates even for Hidden spots, see D20) and any later update.
--   4. post_locations: the post's location label (city), owner-only, copied to posts.location_label only when its
--      time comes (at least 5 minutes after the post).
--   5. apex_publish_due_locations(), run every minute by pg_cron: publishes what is due. It fails safe: if the job
--      stops, positions are late, never early.
--   6. Existing rows (D19 C): garage rows from before this migration keep their (phone-blurred, long published)
--      coordinates; posts that already show a label keep it. Optional, separate file for legacy Hidden spots that
--      were uploaded with coordinates: 2026-11-20_location_sharing_legacy_hidden.sql (owner decision, D20).
--
-- Mode of a NEW spot (D20), most private wins unless the spot says explicitly:
--   * garage.specs.locationSharing = 'approx' | 'hidden'  -> that (explicit per-spot choice; sent by the app after
--     plan step 2);
--   * else garage.specs.privacyLevel = 'no_hunt_private' (the app's Hidden spot) or the owner's
--     profiles.location_sharing = 'hidden' -> hidden;
--   * else approx.
-- An existing spot changes mode only by an explicit specs.locationSharing or by becoming Hidden (privacyLevel
-- 'no_hunt_private'); a later change of the profile setting applies to new spots only.
--
-- No renames, no drops, no type or default changes on existing columns. One transaction: all or nothing.
-- Requires the pg_cron extension (Database > Extensions > pg_cron) and the posts composer migration
-- (2026-11-19_posts_composer.sql; posts.location_label etc.).

begin;

-- 0. Stop with a clear message if anything this migration relies on is not there. Nothing is changed then.
do $$
declare
  missing text := '';
  c record;
begin
  for c in
    select * from (values
      ('profiles', 'id'),
      ('garage', 'id'), ('garage', 'user_id'), ('garage', 'latitude'), ('garage', 'longitude'),
      ('posts', 'id'), ('posts', 'user_id'), ('posts', 'show_location'), ('posts', 'location_label'),
      ('posts', 'location_precision'), ('posts', 'location_visible_at')
    ) as t(tbl, col)
  loop
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = c.tbl and column_name = c.col) then
      missing := missing || ' ' || c.tbl || '.' || c.col;
    end if;
  end loop;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    missing := missing || ' extension pg_cron (enable it: Database > Extensions > pg_cron)';
  end if;
  if missing <> '' then
    raise exception 'location_sharing migration stopped, nothing changed. Missing:%', missing;
  end if;
end $$;

-- 1. The sharing setting, saved on the server (fixes B-8). New and existing users: 'approx'.
--    NOT NULL with a constant default is a metadata-only change (no table rewrite).
alter table public.profiles
  add column if not exists location_sharing text not null default 'approx';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_location_sharing_check' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_location_sharing_check check (location_sharing in ('approx', 'hidden'));
  end if;
end $$;

-- The app saves the setting through this RPC (works whatever the profiles UPDATE policy allows).
create or replace function public.set_location_sharing(p_mode text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to change location sharing.';
  end if;
  if p_mode is null or p_mode not in ('approx', 'hidden') then
    raise exception 'Unknown location sharing mode: %', p_mode;
  end if;
  -- same flag the scan RPC uses for its own profile update (record_car_scan step 9)
  perform set_config('apex.internal_authorized_call', 'true', true);
  update public.profiles set location_sharing = p_mode where id = auth.uid();
  perform set_config('apex.internal_authorized_call', 'false', true);
  -- Switching to Hidden also holds back your spots that are still waiting for their 5 minutes (a spot you just
  -- scanned and then hid is never shown). Spots already shown stay as they are (D20).
  if p_mode = 'hidden' and to_regclass('public.spot_locations') is not null then
    update public.spot_locations set mode = 'hidden'
     where user_id = auth.uid() and mode = 'approx' and published_at is null;
  end if;
  return p_mode;
end $$;

revoke all on function public.set_location_sharing(text) from public, anon;
grant execute on function public.set_location_sharing(text) to authenticated;

-- 2. True positions, owner-only.
create table if not exists public.spot_locations (
  -- deferred: the trigger writes this row just BEFORE the garage row itself is inserted
  card_id      uuid             primary key references public.garage (id) on delete cascade deferrable initially deferred,
  user_id      uuid             not null,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  mode         text             not null check (mode in ('approx', 'hidden')),
  captured_at  timestamptz      not null default now(),
  public_lat   double precision,
  public_lng   double precision,
  publish_at   timestamptz      not null,
  published_at timestamptz,
  check (mode = 'hidden' or (public_lat is not null and public_lng is not null))
);
create index if not exists spot_locations_user_idx on public.spot_locations (user_id);
create index if not exists spot_locations_due_idx on public.spot_locations (publish_at) where published_at is null and mode = 'approx';

alter table public.spot_locations enable row level security;
revoke all on public.spot_locations from public, anon, authenticated;
grant select on public.spot_locations to authenticated;

drop policy if exists spot_locations_owner_select on public.spot_locations;
create policy spot_locations_owner_select on public.spot_locations
  for select to authenticated
  using (user_id = auth.uid());
-- No INSERT / UPDATE / DELETE policy and no grant: only the trigger and the job (security definer) write here.

create table if not exists public.post_locations (
  post_id      uuid        primary key references public.posts (id) on delete cascade deferrable initially deferred,
  user_id      uuid        not null,
  label        text        not null check (char_length(label) between 1 and 80),
  visible_at   timestamptz not null,
  published_at timestamptz
);
create index if not exists post_locations_due_idx on public.post_locations (visible_at) where published_at is null;

alter table public.post_locations enable row level security;
revoke all on public.post_locations from public, anon, authenticated;
grant select on public.post_locations to authenticated;

drop policy if exists post_locations_owner_select on public.post_locations;
create policy post_locations_owner_select on public.post_locations
  for select to authenticated
  using (user_id = auth.uid());

-- 3. Helpers.
-- A point at a uniformly random place in the ring 800 m - 2.5 km around (p_lat, p_lng): uniform over the ring's
-- area (not over the radius), random bearing, great-circle destination.
create or replace function public.apex_ring_point(p_lat double precision, p_lng double precision,
                                                  out lat double precision, out lng double precision)
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  r_min constant double precision := 800;
  r_max constant double precision := 2500;
  earth constant double precision := 6371008.8;
  d     double precision := sqrt(r_min * r_min + random() * (r_max * r_max - r_min * r_min));
  brg   double precision := random() * 2 * pi();
  phi1  double precision := radians(p_lat);
  lam1  double precision := radians(p_lng);
  delta double precision := d / earth;
  phi2  double precision;
  lam2  double precision;
begin
  phi2 := asin(sin(phi1) * cos(delta) + cos(phi1) * sin(delta) * cos(brg));
  lam2 := lam1 + atan2(sin(brg) * sin(delta) * cos(phi1), cos(delta) - sin(phi1) * sin(phi2));
  lat := round(degrees(phi2)::numeric, 6)::double precision;
  lng := round((mod((degrees(lam2) + 540)::numeric, 360) - 180), 6)::double precision;
end $$;

-- Great-circle distance in metres (used by the checks and the self-test).
create or replace function public.apex_distance_m(lat1 double precision, lng1 double precision,
                                                  lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
as $$
  select 2 * 6371008.8 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

revoke all on function public.apex_ring_point(double precision, double precision) from public, anon, authenticated;

-- 4. The garage trigger: garage.latitude/longitude only ever hold the published public point.
create or replace function public.apex_garage_location_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row      jsonb := to_jsonb(NEW);   -- works whether or not garage has a specs column
  v_explicit text  := v_row #>> '{specs,locationSharing}';
  v_level    text  := v_row #>> '{specs,privacyLevel}';
  v_profile  text;
  v_mode     text;
  v_in_lat   double precision := NEW.latitude;
  v_in_lng   double precision := NEW.longitude;
  v_spot     public.spot_locations%rowtype;
  v_pub_lat  double precision;
  v_pub_lng  double precision;
begin
  -- An upsert on an existing card runs this INSERT trigger on the proposed row first and then the UPDATE trigger
  -- on the stored row. Leave the proposed row alone; the UPDATE trigger decides (nothing is written twice).
  if tg_op = 'INSERT' and exists (select 1 from public.garage g where g.id = NEW.id) then
    return NEW;
  end if;

  -- usable coordinates only
  if v_in_lat is null or v_in_lng is null
     or v_in_lat not between -90 and 90 or v_in_lng not between -180 and 180
     or (v_in_lat = 0 and v_in_lng = 0) then
    v_in_lat := null;
    v_in_lng := null;
  end if;

  select * into v_spot from public.spot_locations where card_id = NEW.id;

  if not found then
    -- A row from before this migration that already shows a point (D19 C): left as it was, unless it is Hidden.
    if tg_op = 'UPDATE' and OLD.latitude is not null and OLD.longitude is not null then
      if v_explicit = 'hidden' or v_level = 'no_hunt_private' then
        NEW.latitude := null;
        NEW.longitude := null;
      else
        NEW.latitude := OLD.latitude;
        NEW.longitude := OLD.longitude;
      end if;
      return NEW;
    end if;

    if v_in_lat is null then
      NEW.latitude := null;
      NEW.longitude := null;
      return NEW;
    end if;

    -- A new spot: decide its mode once.
    if v_explicit in ('approx', 'hidden') then
      v_mode := v_explicit;
    else
      select p.location_sharing into v_profile from public.profiles p where p.id = NEW.user_id;
      if v_level = 'no_hunt_private' or coalesce(v_profile, 'approx') = 'hidden' then
        v_mode := 'hidden';
      else
        v_mode := 'approx';
      end if;
    end if;

    if v_mode = 'approx' then
      select r.lat, r.lng into v_pub_lat, v_pub_lng from public.apex_ring_point(v_in_lat, v_in_lng) r;
    end if;

    insert into public.spot_locations (card_id, user_id, lat, lng, mode, captured_at, public_lat, public_lng, publish_at)
    values (NEW.id, NEW.user_id, v_in_lat, v_in_lng, v_mode, now(), v_pub_lat, v_pub_lng, now() + interval '5 minutes')
    on conflict (card_id) do nothing;

    NEW.latitude := null;   -- published by apex_publish_due_locations() when its time comes
    NEW.longitude := null;
    return NEW;
  end if;

  -- An existing spot. Incoming coordinates never change the stored point (it is never re-randomised).
  v_mode := v_spot.mode;
  if v_explicit in ('approx', 'hidden') then
    v_mode := v_explicit;
  elsif v_level = 'no_hunt_private' then
    v_mode := 'hidden';
  end if;

  if v_mode <> v_spot.mode then
    if v_mode = 'approx' and v_spot.public_lat is null then
      select r.lat, r.lng into v_pub_lat, v_pub_lng from public.apex_ring_point(v_spot.lat, v_spot.lng) r;
      update public.spot_locations
         set mode = 'approx', public_lat = v_pub_lat, public_lng = v_pub_lng, published_at = null
       where card_id = NEW.id
      returning * into v_spot;
    else
      update public.spot_locations
         set mode = v_mode, published_at = null
       where card_id = NEW.id
      returning * into v_spot;
    end if;
  end if;

  if v_spot.mode = 'approx' and v_spot.published_at is not null then
    NEW.latitude := v_spot.public_lat;
    NEW.longitude := v_spot.public_lng;
  else
    NEW.latitude := null;
    NEW.longitude := null;
  end if;
  return NEW;
end $$;

revoke all on function public.apex_garage_location_guard() from public, anon, authenticated;

-- "zz_" so it runs after any other BEFORE trigger on garage: nothing can put raw coordinates back after it.
drop trigger if exists zz_apex_location_guard on public.garage;
create trigger zz_apex_location_guard
  before insert or update on public.garage
  for each row execute function public.apex_garage_location_guard();

-- 5. The posts trigger: posts.location_label only shows once its time has come.
create or replace function public.apex_post_location_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pl    public.post_locations%rowtype;
  v_label text := nullif(btrim(coalesce(NEW.location_label, '')), '');
begin
  if tg_op = 'INSERT' and exists (select 1 from public.posts p where p.id = NEW.id) then
    return NEW;   -- upsert on an existing post: the UPDATE trigger decides
  end if;

  select * into v_pl from public.post_locations where post_id = NEW.id;

  if not found then
    -- a post from before this migration that already shows its label: left as it was
    if tg_op = 'UPDATE' and OLD.location_label is not null then
      NEW.location_label := case when NEW.show_location then OLD.location_label end;
      NEW.location_visible_at := OLD.location_visible_at;
      return NEW;
    end if;
    if v_label is null or not coalesce(NEW.show_location, false) then
      NEW.location_label := null;
      NEW.location_precision := null;
      NEW.location_visible_at := null;
      return NEW;
    end if;
    insert into public.post_locations (post_id, user_id, label, visible_at)
    values (NEW.id, NEW.user_id, left(v_label, 80),
            greatest(coalesce(NEW.location_visible_at, now()), now() + interval '5 minutes'))
    on conflict (post_id) do nothing;
    select * into v_pl from public.post_locations where post_id = NEW.id;
  end if;

  NEW.location_precision := 'approx';   -- a city name; Exact is not offered (D19)
  NEW.location_visible_at := v_pl.visible_at;
  NEW.location_label := case when v_pl.published_at is not null and coalesce(NEW.show_location, false) then v_pl.label end;
  return NEW;
end $$;

revoke all on function public.apex_post_location_guard() from public, anon, authenticated;

drop trigger if exists zz_apex_location_guard on public.posts;
create trigger zz_apex_location_guard
  before insert or update on public.posts
  for each row execute function public.apex_post_location_guard();

-- 6. The publisher, every minute.
create or replace function public.apex_publish_due_locations()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cards uuid[];
  v_posts uuid[];
begin
  with due as (
    update public.spot_locations
       set published_at = now()
     where published_at is null and mode = 'approx' and publish_at <= now()
    returning card_id
  )
  select coalesce(array_agg(card_id), '{}') into v_cards from due;

  -- a separate statement, so the garage trigger sees published_at (it sets the same public point)
  update public.garage g
     set latitude = s.public_lat, longitude = s.public_lng
    from public.spot_locations s
   where s.card_id = g.id and g.id = any (v_cards);

  with due as (
    update public.post_locations
       set published_at = now()
     where published_at is null and visible_at <= now()
    returning post_id
  )
  select coalesce(array_agg(post_id), '{}') into v_posts from due;

  update public.posts p
     set location_label = l.label
    from public.post_locations l
   where l.post_id = p.id and p.id = any (v_posts);

  return jsonb_build_object('spots', cardinality(v_cards), 'posts', cardinality(v_posts));
end $$;

revoke all on function public.apex_publish_due_locations() from public, anon, authenticated;

-- cron.schedule with an existing job name replaces that job (no duplicates if this file runs twice).
select cron.schedule('apex-publish-locations', '* * * * *', $cron$select public.apex_publish_due_locations()$cron$);

commit;

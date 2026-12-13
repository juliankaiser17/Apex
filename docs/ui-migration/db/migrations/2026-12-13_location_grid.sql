-- Apex pre-release security 1/3: public spot points snap to a fixed ~1.5 km grid. NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_prerelease_security.md. Undo: 2026-12-13_location_grid_rollback.sql.
-- Needs (live since 2026-11-20): 2026-11-20_location_sharing.sql (spot_locations, apex_ring_point, the garage trigger).
--
-- Why (security audit 2026-12-13, finding A1, owner: "write them"):
--   Today every spot gets its own random point 0.8-2.5 km away (apex_ring_point). Several spots from one place (home,
--   work, a meet) can be averaged or their rings intersected: after ~4 spots the true place is known to a few hundred
--   metres. A fixed grid gives nothing to average: every spot inside one ~1.5 km cell shows the cell's centre, however
--   many there are.
--
-- What it does (one transaction; stops with "nothing changed" if anything is unexpected):
--   1. apex_grid_point(lat, lng): the centre of the fixed cell that holds the point. Rows of 1.5 km (north-south); in
--      each row a whole number of columns about 1.5 km wide (east-west), so cells line up all the way round. Pure maths,
--      no randomness, nothing stored. The centre is at most ~1.06 km from the spot (half the cell's diagonal).
--   2. apex_ring_point(lat, lng) keeps its name and signature (the garage trigger and set_location_sharing call it)
--      and now returns apex_grid_point. Grants unchanged (owner and service role only).
--   3. Every stored public point is recomputed from the stored spot (spot_locations.lat / lng), and garage rows already
--      shown get the new point. Spots still waiting for their 5 minutes simply publish the new point. Hidden spots stay
--      hidden (their public point is recomputed but never shown).
-- Not changed: the 5-minute delay, Hidden, who can read what. The app's copy ("0.8-2.5 km") must change with this:
-- see the APPLY file.
begin;

do $$
declare
  v_ring_lf_md5 constant text := '7a7ef7719efdd82094c351f0649728a2';  -- apex_ring_point of 2026-11-20 (CR removed)
  v_src text;
  v_col text;
begin
  if to_regclass('public.spot_locations') is null or to_regclass('public.garage') is null then
    raise exception 'location_grid stopped, nothing changed: apply 2026-11-20_location_sharing.sql first';
  end if;
  foreach v_col in array array['card_id', 'lat', 'lng', 'mode', 'public_lat', 'public_lng', 'published_at'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'spot_locations' and column_name = v_col) then
      raise exception 'location_grid stopped, nothing changed: spot_locations.% is missing', v_col;
    end if;
  end loop;
  select p.prosrc into v_src from pg_proc p
   where p.oid = to_regprocedure('public.apex_ring_point(double precision, double precision)');
  if v_src is null then
    raise exception 'location_grid stopped, nothing changed: apex_ring_point(double precision, double precision) is missing';
  end if;
  if md5(replace(v_src, chr(13), '')) <> v_ring_lf_md5
     and position('apex_grid_point' in v_src) = 0 then
    raise exception 'location_grid stopped, nothing changed: apex_ring_point is not the 2026-11-20 version';
  end if;
end $$;

-- 1. The grid ---------------------------------------------------------------------------------------------------------
create or replace function public.apex_grid_point(p_lat double precision, p_lng double precision,
                                                  out lat double precision, out lng double precision)
language plpgsql
immutable
set search_path = ''
as $$
declare
  cell_m    constant double precision := 1500;          -- cell size in metres
  earth     constant double precision := 6371008.8;     -- mean Earth radius (m), as apex_ring_point / apex_distance_m
  step_lat  constant double precision := degrees(cell_m / earth);  -- ~0.01349 degrees
  v_lat     double precision := least(greatest(p_lat, -90), 90);
  v_lng     double precision := p_lng;
  v_rows    bigint := floor(180 / step_lat);
  v_row     bigint;
  v_lat_c   double precision;
  v_cols    bigint;
  v_step    double precision;
  v_col     bigint;
begin
  if p_lat is null or p_lng is null then
    lat := null;
    lng := null;
    return;
  end if;
  v_lng := v_lng - 360 * floor((v_lng + 180) / 360);     -- into [-180, 180)
  v_row := least(floor((v_lat + 90) / step_lat)::bigint, v_rows);
  v_lat_c := least(-90 + (v_row + 0.5) * step_lat, 90);
  -- columns in this row: a whole number, each ~1.5 km wide at the row's centre (at least 1 near the poles)
  v_cols := greatest(1, floor(360 * cos(radians(v_lat_c)) / step_lat))::bigint;
  v_step := 360.0 / v_cols;
  v_col := least(floor((v_lng + 180) / v_step)::bigint, v_cols - 1);
  lat := round(v_lat_c::numeric, 6)::double precision;
  lng := round((-180 + (v_col + 0.5) * v_step)::numeric, 6)::double precision;
end $$;

revoke all on function public.apex_grid_point(double precision, double precision) from public, anon, authenticated;
grant execute on function public.apex_grid_point(double precision, double precision) to service_role;

-- 2. The public point of a new spot is the grid cell's centre --------------------------------------------------------
-- (Same name and signature, so the garage trigger and set_location_sharing need no change.)
create or replace function public.apex_ring_point(p_lat double precision, p_lng double precision,
                                                  out lat double precision, out lng double precision)
language sql
immutable
set search_path = ''
as $$
  select g.lat, g.lng from public.apex_grid_point(p_lat, p_lng) g
$$;

-- 3. Stored points ----------------------------------------------------------------------------------------------------
update public.spot_locations s
   set (public_lat, public_lng) = (select g.lat, g.lng from public.apex_grid_point(s.lat, s.lng) g)
 where s.lat is not null and s.lng is not null
   and s.public_lat is not null;

-- Cards already shown on the map: the garage trigger copies the (new) published point.
update public.garage g
   set latitude = s.public_lat, longitude = s.public_lng
  from public.spot_locations s
 where s.card_id = g.id
   and s.mode = 'approx' and s.published_at is not null
   and (g.latitude is distinct from s.public_lat or g.longitude is distinct from s.public_lng);

-- Check: no shown card keeps an old point.
do $$
declare v_left integer;
begin
  select count(*) into v_left
    from public.garage g join public.spot_locations s on s.card_id = g.id
   where s.mode = 'approx' and s.published_at is not null
     and (g.latitude is distinct from s.public_lat or g.longitude is distinct from s.public_lng);
  if v_left > 0 then
    raise exception 'location_grid stopped, nothing changed: % shown card(s) did not take the new point', v_left;
  end if;
end $$;

comment on function public.apex_grid_point(double precision, double precision) is
  'Centre of the fixed ~1.5 km grid cell holding (lat, lng). Pre-release security 2026-12-13 (location grid).';
comment on function public.apex_ring_point(double precision, double precision) is
  'Public point of a spot: the grid cell centre (apex_grid_point) since 2026-12-13; was a random 0.8-2.5 km ring.';

commit;

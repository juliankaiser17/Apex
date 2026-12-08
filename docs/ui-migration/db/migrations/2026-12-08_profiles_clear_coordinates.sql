-- Apex: clear the legacy coordinates on public.profiles (2026-12-08). Owner applies; Claude never does.
-- SEPARATE from 2026-12-08_profiles_public_columns.sql and NOT reversible: the values are gone afterwards (that is the
-- point). Apply after, or together with, the column fix.
--
-- Why they are not needed (checked in code, 2026-12-08):
--   * No app code reads profiles.latitude / longitude: not the live build 51a28a6 (1.0.24), not Update 1, not the old
--     Apex-main builds. The store's own-profile read (get_my_profile) names its columns and they are not among them.
--   * No app code writes them: updateUserProfile sends display_name, username, avatar_url, city, country; onboarding
--     keeps its GPS fix on the phone only. Since 2026-11-21 the profile guard (apex_profile_guard) also resets any
--     client write to them, so cleared values stay cleared.
--   * Spot positions live in garage / posts / spot_locations under the location-sharing rules (2026-11-20), not here.
--
-- STEP A (read-only; paste the results before running step B):
--   select count(*)                                                            as profiles,
--          count(*) filter (where latitude is not null or longitude is not null) as with_coordinates,
--          count(*) filter (where coalesce(latitude, 0) <> 0 or coalesce(longitude, 0) <> 0) as non_zero
--     from public.profiles;
--   select column_name, is_nullable, column_default from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles' and column_name in ('latitude', 'longitude');
--   -- any live function (e.g. the sign-up trigger handle_new_user) that still writes them? expect 0 rows
--   select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname not in ('pg_catalog', 'information_schema', 'extensions')
--      and p.prosrc ilike '%profiles%' and (p.prosrc ilike '%latitude%' or p.prosrc ilike '%longitude%');
--
-- STEP B (writes; run as the SQL editor's postgres role, which the profile guard does not limit):
begin;
do $$
declare
  v_nullable boolean;
  v_rows     integer;
begin
  select bool_and(is_nullable = 'YES') into v_nullable
    from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name in ('latitude', 'longitude');
  if v_nullable is null then
    raise notice 'apex: profiles has no latitude / longitude columns, nothing to do';
    return;
  end if;
  if v_nullable then
    update public.profiles set latitude = null, longitude = null
     where latitude is not null or longitude is not null;
  else
    -- NOT NULL columns: 0 / 0 carries no position
    update public.profiles set latitude = 0, longitude = 0
     where latitude <> 0 or longitude <> 0;
  end if;
  get diagnostics v_rows = row_count;
  raise notice 'apex: cleared coordinates on % profile row(s)', v_rows;
end
$$;
commit;
-- Check (expect 0): select count(*) from public.profiles where coalesce(latitude, 0) <> 0 or coalesce(longitude, 0) <> 0;
-- Later, optional: once no build at all is older than 1.0.24, the two columns can be dropped (ask first).

-- Apex: profiles privacy fix (2026-12-08). Owner applies; Claude never does. Supersedes 2026-11-22_profile_columns.sql
-- (do NOT apply that file after this one: it re-opens every column that is not on its deny-list).
--
-- Problem (live, 2026-12-08): anon and authenticated hold table-level SELECT on public.profiles and the row policy is
-- `true`, so anyone with the app's public key can read every column of every profile: latitude / longitude (130 rows
-- set), last_login_at, coins, daily_scans_count, daily_scans_reset_at, location_sharing, ...
--
-- After this file:
--   * anon / authenticated can SELECT only these columns of other people's profiles (an ALLOW-list, owner-approved):
--       id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, streak_days, city, country,
--       created_at
--     plus, when Update 1 is already applied, its own public columns (rank_season_id, rank, rank_tier, rank_points,
--     profile_visibility, hide_collection_value), which those migrations grant explicitly too.
--     Any column added later is private until a migration grants it.
--   * a signed-in user reads their OWN full row through get_my_profile() (security definer, own row only, execute for
--     authenticated only). It has been live since 2026-11-22 and the Play build 1.0.24 (and every build from
--     versionCode 24, plus 8 and 12) already reads its own profile through it, so no new function is added; this file
--     only re-creates it with an empty search_path.
--   * writes are unchanged: INSERT / UPDATE privileges, the "own row" RLS policies, apex_profile_guard (cost_guards),
--     apex_profile_level_from_xp (total_xp) and the security-definer RPCs (record_car_scan, set_location_sharing,
--     claim_mission_reward, delete_user_account, ...) keep working. An upsert or UPDATE ... RETURNING that READS a
--     private column is refused; no app path does that (tested: scripts/ui-migration/test-profiles-public-columns-sql.mjs).
--
-- RISK: an app build without get_my_profile() (versionCode 7 and below, 11, 13, 14, 15, 22; 9, 10, 23 unknown) reads
-- its own coins / last scan with a plain select; after this file that read is refused and the old build treats the user
-- as having no profile. Check Play Console -> Statistics -> app versions first (APPLY_profiles_public_columns.md).
-- Rollback: 2026-12-08_profiles_public_columns_rollback.sql (everything readable again, as before; safe at any time).
begin;

-- 0. Preconditions: every allow-listed column exists (a typo would otherwise fail half-way) ----------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(c, ', ') into v_missing
    from unnest(array['id', 'username', 'display_name', 'avatar_url', 'level', 'xp', 'total_spots', 'rarest_find',
                      'streak_days', 'city', 'country', 'created_at']) as c
   where not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'profiles' and column_name = c);
  if v_missing is not null then
    raise exception 'apex: public.profiles has no column(s) %', v_missing;
  end if;
end
$$;

-- 1. Own row: get_my_profile() (same signature and result as 2026-11-22_get_my_profile.sql) -------------------------
create or replace function public.get_my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.profiles p where p.id = (select auth.uid())
$$;
revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;

-- 2. Other people's rows: public columns only -------------------------------------------------------------------------
-- Revoking the table-level privilege also clears every column-level SELECT grant, so the list below is the whole truth.
revoke select on public.profiles from public, anon, authenticated;
grant select (id, username, display_name, avatar_url, level, xp, total_spots, rarest_find, streak_days, city, country,
              created_at)
  on public.profiles to anon, authenticated;

-- Update 1's public columns, if Update 1 was applied before this file (ranks.sql, profile_settings.sql grant them
-- themselves when applied after it).
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'profiles'
     and c.column_name in ('rank_season_id', 'rank', 'rank_tier', 'rank_points',
                           'profile_visibility', 'hide_collection_value');
  if v_cols is not null then
    execute format('grant select (%s) on public.profiles to anon, authenticated', v_cols);
  end if;
end
$$;

-- 3. Self-check: refuse to commit unless the private columns are really closed ----------------------------------------
do $$
declare
  v_col  text;
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if has_table_privilege(v_role, 'public.profiles', 'select') then
      raise exception 'apex: % still has table-level SELECT on profiles', v_role;
    end if;
    foreach v_col in array array['latitude', 'longitude', 'last_login_at', 'coins', 'daily_scans_count',
                                 'daily_scans_reset_at', 'last_scan_at', 'location_sharing'] loop
      if exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = v_col)
         and has_column_privilege(v_role, 'public.profiles', v_col, 'select') then
        raise exception 'apex: % can still read profiles.%', v_role, v_col;
      end if;
    end loop;
    if not has_column_privilege(v_role, 'public.profiles', 'username', 'select') then
      raise exception 'apex: % lost profiles.username', v_role;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.get_my_profile()', 'execute')
     or not has_function_privilege('authenticated', 'public.get_my_profile()', 'execute') then
    raise exception 'apex: get_my_profile() execute grants are wrong';
  end if;
end
$$;

commit;

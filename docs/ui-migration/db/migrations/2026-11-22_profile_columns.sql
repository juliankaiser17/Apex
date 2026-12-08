-- !!! SUPERSEDED 2026-12-08: NEVER APPLY THIS FILE. !!!
-- Replaced by 2026-12-08_profiles_public_columns.sql (an allow-list of 12 public columns, owner-approved). This older
-- deny-list would re-open every profiles column that is not on its list (location_sharing, allow_hunts, any new
-- column). It now refuses to run: the first statement inside the transaction raises, so nothing is changed.
--
-- Apex: L6 step 2 — private profile columns (SECURITY_AUDIT L6; DECISIONS D30). Owner applies; Claude never does.
-- Today every signed-in user and anon can read every column of every profile, including last sign-in / last scan
-- times, coins, the old scan counter and the (zero) coordinates.
--
-- After this file:
--   * anon / authenticated can read only the public columns of `profiles` (every column NOT in the private list
--     below, computed from the live table, so an unknown column stays readable rather than breaking a screen).
--   * a user reads their OWN full row through get_my_profile() (step 1, 2026-11-22_get_my_profile.sql).
--   * writes are unchanged (INSERT / UPDATE privileges are separate; RLS and the profile guard still apply). An upsert
--     that SETS a private column on conflict is refused; no app path does that (tested).
--
-- ORDER (APPLY_profile_columns.md): step 1 applied, the window 3 app build released AND older builds no longer in use.
-- An older build reads its own coins / last scan with a plain select; after this file that select is refused and the
-- old app treats the user as having no profile.
begin;
do $$ begin
  raise exception 'apex: 2026-11-22_profile_columns.sql is SUPERSEDED by 2026-12-08_profiles_public_columns.sql; never apply it';
end $$;

do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'get_my_profile') then
    raise exception 'apex: apply 2026-11-22_get_my_profile.sql first';
  end if;
end
$$;

do $$
declare
  v_private text[] := array[
    'coins', 'last_scan_at', 'last_login_at', 'daily_scans_count', 'daily_scans_reset_at', 'latitude', 'longitude',
    'default_privacy_level', 'updated_at', 'streak_last_at', 'email', 'phone', 'birth_date', 'date_of_birth',
    'premium_until', 'is_premium', 'is_pro', 'pro_expires_at', 'push_token', 'fcm_token', 'device_id'];
  v_cols text;
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'id') then
    raise exception 'apex: profiles has no id column';
  end if;
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'profiles' and c.column_name <> all (v_private);
  execute 'revoke select on public.profiles from anon, authenticated';
  execute format('grant select (%s) on public.profiles to anon, authenticated', v_cols);
end
$$;

commit;

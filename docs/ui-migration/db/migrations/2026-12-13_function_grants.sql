-- Apex pre-release security 3/3: who may call which function. NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_prerelease_security.md. Undo: 2026-12-13_function_grants_rollback.sql.
--
-- Why (security audit 2026-12-13, finding B5 + Supabase security advisors, owner: "write them"):
--   Postgres lets everyone (PUBLIC, so also signed-out `anon`) call a new function unless told otherwise. 23 security-
--   definer functions in public are callable signed out. Most must be: RLS policies call them for every visitor, the
--   signed-out app calls get_app_config / get_public_profile, apex_pre_request runs on every request. This file takes
--   EXECUTE away only where nobody signed out (or nobody at all) needs it, and fixes the search_path warnings.
--
-- What it does (one transaction; stops with "nothing changed" if a function is missing):
--   1. Signed-in only (anon and PUBLIC lose EXECUTE, authenticated + service_role keep it). Each already refuses
--      callers without auth.uid(), so signed-out callers only lose an error message:
--        delete_user_account(), claim_mission_reward(text), get_or_create_direct_conversation(uuid),
--        apex_is_friend_of_me(uuid)  (not used by any policy; apex_can_see_collection calls it as its owner).
--   2. Nobody through the API (anon, authenticated and PUBLIC lose EXECUTE; service_role keeps it):
--        apex_ip_selftest()            the owner's one-off IP check (D23, fix 11); done, client_ip_source is set.
--                                      To repeat it, grant it to anon for the two test calls, then revoke again.
--        handle_new_user()             trigger on auth.users (Postgres checks EXECUTE only when a trigger is
--        update_post_comments_count()  created, not when it fires; supabase_auth_admin keeps it anyway)
--        rls_auto_enable()             event trigger (same)
--   3. search_path fixed ('' = only pg_catalog) on four small pure functions flagged "mutable search_path":
--        apex_avatar_allowed, apex_distance_m, apex_upload_limits, apex_write_limits. Their grants are unchanged.
-- NOT changed on purpose:
--   * Functions RLS policies call (apex_blocked_with_me, apex_can_see_collection, apex_card_in_visible_post,
--     apex_conversation_blocked, apex_is_admin, apex_me_accepted_terms, apex_me_restricted, apex_post_author,
--     apex_under_safety_review, is_conversation_member): anon must keep them or signed-out reads fail.
--   * apex_pre_request, get_app_config, get_public_profile: the signed-out app needs them.
--   * apex_pro_active(uuid[]): public on purpose (Pro badges, 2026-11-21_cost_guards.sql).
--   * The scan path (record_car_scan and the rarity / XP helpers it calls: derive_authoritative_rarity,
--     calculate_scan_xp, calculate_level_from_xp, get_*_tier*/baseline helpers) is protected; their advisor warnings
--     wait for a protected-change window. record_car_scan already refuses signed-out callers.
begin;

do $$
declare
  v_fn text;
  v_missing text := '';
begin
  foreach v_fn in array array[
    'public.delete_user_account()', 'public.claim_mission_reward(text)',
    'public.get_or_create_direct_conversation(uuid)', 'public.apex_is_friend_of_me(uuid)',
    'public.apex_ip_selftest()', 'public.handle_new_user()', 'public.update_post_comments_count()',
    'public.rls_auto_enable()', 'public.apex_avatar_allowed(text,uuid)',
    'public.apex_distance_m(double precision,double precision,double precision,double precision)',
    'public.apex_upload_limits()', 'public.apex_write_limits(text)'] loop
    if to_regprocedure(v_fn) is null then
      v_missing := v_missing || ' ' || v_fn;
    end if;
  end loop;
  if v_missing <> '' then
    raise exception 'function_grants stopped, nothing changed. Missing:%', v_missing;
  end if;
  -- apex_is_friend_of_me must not be used by a policy (anon would then need it)
  if exists (select 1 from pg_policies
              where coalesce(qual, '') ~ 'apex_is_friend_of_me' or coalesce(with_check, '') ~ 'apex_is_friend_of_me') then
    raise exception 'function_grants stopped, nothing changed: a policy calls apex_is_friend_of_me';
  end if;
end $$;

-- 1. Signed-in only --------------------------------------------------------------------------------------------------
revoke execute on function public.delete_user_account() from public, anon;
revoke execute on function public.claim_mission_reward(text) from public, anon;
revoke execute on function public.get_or_create_direct_conversation(uuid) from public, anon;
revoke execute on function public.apex_is_friend_of_me(uuid) from public, anon;
grant execute on function public.delete_user_account() to authenticated, service_role;
grant execute on function public.claim_mission_reward(text) to authenticated, service_role;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated, service_role;
grant execute on function public.apex_is_friend_of_me(uuid) to authenticated, service_role;

-- 2. Nobody through the API ------------------------------------------------------------------------------------------
revoke execute on function public.apex_ip_selftest() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.update_post_comments_count() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
grant execute on function public.apex_ip_selftest() to service_role;
grant execute on function public.handle_new_user() to service_role;
grant execute on function public.update_post_comments_count() to service_role;
grant execute on function public.rls_auto_enable() to service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.handle_new_user() to supabase_auth_admin;
  end if;
end $$;

-- 3. Fixed search_path ------------------------------------------------------------------------------------------------
alter function public.apex_avatar_allowed(text, uuid) set search_path = '';
alter function public.apex_distance_m(double precision, double precision, double precision, double precision)
  set search_path = '';
alter function public.apex_upload_limits() set search_path = '';
alter function public.apex_write_limits(text) set search_path = '';

-- Check: what must stay callable signed out still is.
do $$
declare v_fn text;
begin
  foreach v_fn in array array['public.get_app_config()', 'public.get_public_profile(uuid)',
                              'public.apex_blocked_with_me(uuid)', 'public.apex_is_admin()'] loop
    if to_regprocedure(v_fn) is not null and not has_function_privilege('anon', to_regprocedure(v_fn), 'EXECUTE') then
      raise exception 'function_grants stopped, nothing changed: anon lost %', v_fn;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.delete_user_account()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.delete_user_account()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.apex_ip_selftest()', 'EXECUTE') then
    raise exception 'function_grants stopped, nothing changed: grants did not come out as intended';
  end if;
end $$;

commit;

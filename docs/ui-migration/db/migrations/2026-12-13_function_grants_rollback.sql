-- Undo 2026-12-13_function_grants.sql. NOT APPLIED by the app or by Claude (docs/ui-migration/db/APPLY_prerelease_security.md).
-- Puts back the grants and search_path settings exactly as they were live on 2026-12-13 (read from pg_proc.proacl):
--   PUBLIC + anon + authenticated + service_role for all of them, except apex_ip_selftest and apex_is_friend_of_me,
--   which had anon + authenticated + service_role and no PUBLIC; the four pure functions had no search_path.
begin;

grant execute on function public.delete_user_account() to public, anon, authenticated, service_role;
grant execute on function public.claim_mission_reward(text) to public, anon, authenticated, service_role;
grant execute on function public.get_or_create_direct_conversation(uuid) to public, anon, authenticated, service_role;
grant execute on function public.handle_new_user() to public, anon, authenticated, service_role;
grant execute on function public.update_post_comments_count() to public, anon, authenticated, service_role;
grant execute on function public.rls_auto_enable() to public, anon, authenticated, service_role;
grant execute on function public.apex_is_friend_of_me(uuid) to anon, authenticated, service_role;
grant execute on function public.apex_ip_selftest() to anon, authenticated, service_role;

alter function public.apex_avatar_allowed(text, uuid) reset search_path;
alter function public.apex_distance_m(double precision, double precision, double precision, double precision)
  reset search_path;
alter function public.apex_upload_limits() reset search_path;
alter function public.apex_write_limits(text) reset search_path;

commit;

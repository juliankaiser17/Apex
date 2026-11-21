-- Apex: undo 2026-11-21_cost_guards.sql (A3). Removes only what that file added. Profile values the guard kept
-- unchanged stay as they are; the daily scan counters written by consume_scan_quota stay in profiles (harmless).
-- Before running this, deploy an /api/analyze that no longer calls consume_scan_quota (window 2), or the scanner
-- answers "Scanner is busy" for every scan (it fails closed when the function is missing).
begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'apex_rate_counters_prune') then
    perform cron.unschedule('apex_rate_counters_prune');
  end if;
end;
$$;

drop policy if exists "apex_upload_limits" on storage.objects;
drop trigger if exists aa_apex_upload_guard on storage.objects;

drop trigger if exists aa_apex_write_rate on public.posts;
drop trigger if exists aa_apex_write_rate on public.post_comments;
drop trigger if exists aa_apex_write_rate on public.messages;
drop trigger if exists aa_apex_write_rate on public.follows;
drop trigger if exists aa_apex_write_rate on public.friend_requests;
drop trigger if exists aa_apex_write_rate on public.reports;
drop trigger if exists aa_apex_write_rate on public.garage;
drop trigger if exists aa_apex_write_rate_photo on public.garage;
drop trigger if exists aa_apex_profile_guard on public.profiles;
drop policy if exists "apex_no_self_delete" on public.profiles;

drop function if exists public.apex_orphan_media_report();
drop function if exists public.apex_upload_allowed(text, text, jsonb);
drop function if exists public.apex_upload_allowed(text, text);
drop function if exists public.apex_storage_upload_guard();
drop function if exists public.apex_rate_peek(text, integer);
drop function if exists public.apex_rate_add(text, integer, integer);
drop function if exists public.apex_upload_limits();
drop function if exists public.apex_write_rate_guard();
drop function if exists public.apex_write_limits(text);
drop function if exists public.apex_profile_guard();
drop function if exists public.apex_avatar_allowed(text, uuid);
drop function if exists public.apex_pro_active(uuid[]);
drop table if exists public.apex_scan_usage;  -- daily counters only
-- public.apex_entitlements is KEPT: once the webhook runs it holds who paid for Pro. Drop it by hand only while it is
-- empty (select count(*) from public.apex_entitlements;).
drop function if exists public.consume_scan_quota(uuid, text, integer, integer, integer, integer, integer, integer);
drop function if exists public.consume_scan_quota(uuid, integer, integer, integer);
drop function if exists public.check_and_consume_rate_limit(text, integer, integer);
drop function if exists public.apex_ip_selftest();
drop function if exists public.apex_client_ip();
drop table if exists public.apex_settings;  -- settings only
drop function if exists public.apex_rate_hit(text, integer, integer);
drop table if exists public.apex_rate_counters;

commit;

-- Apex: Google Play test purchases grant Pro for named tester accounts only (D58, owner 2026-12-14).
-- Owner applies; Claude never does. Guide: docs/ui-migration/db/APPLY_revenuecat_tester_sandbox.md.
-- Undo: 2026-12-14_revenuecat_tester_sandbox_rollback.sql.
--
-- Why: license-tester purchases arrive from RevenueCat as SANDBOX events. apex_apply_revenuecat_event() stores them but
-- records 'ignored_sandbox' unless apex_settings.revenuecat_sandbox_grants_pro = 'true', which stays 'false' for launch
-- safety. So during device tests Pro never activates and Restore finds nothing (1.1.0 / 33 device test, 2026-12-14).
--
-- What:
--   1. New setting revenuecat_sandbox_tester_ids: comma-separated account ids (UUIDs) whose sandbox events count.
--      Seeded with the owner's test account (4d8ec738-…). Remove the testers before launch.
--   2. New helper public.apex_is_sandbox_tester(uuid): true when the id is in that list (spaces and bad entries ignored).
--   3. In apex_apply_revenuecat_event exactly one line changes:
--        if v_sandbox and not v_sandbox_ok then
--     ->  if v_sandbox and not v_sandbox_ok and not public.apex_is_sandbox_tester(v_user) then
--      The global switch revenuecat_sandbox_grants_pro is untouched. Sandbox events still never count for referrals
--      (v_paid requires not v_sandbox). Real (PRODUCTION) purchases behave exactly as before.
-- How: the live definition (pg_get_functiondef) is re-run with that one line replaced, so name, arguments, SECURITY
-- DEFINER, search_path, owner and grants stay as they are. It stops with "nothing changed" unless the live body is the
-- saved copy (2026-12-06_entitlement_status.sql, md5 c3a4a2e9 with line endings normalised, read live 2026-12-14),
-- and says "already applied" when it is the changed body.
begin;

insert into public.apex_settings (key, value)
values ('revenuecat_sandbox_tester_ids', '4d8ec738-31cb-4c38-84ed-471cf2f1d933')
on conflict (key) do nothing;

create or replace function public.apex_is_sandbox_tester(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_user is not null and exists (
    select 1
      from public.apex_settings s,
           regexp_split_to_table(coalesce(s.value, ''), ',') as t(id)
     where s.key = 'revenuecat_sandbox_tester_ids'
       and lower(btrim(t.id)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       and lower(btrim(t.id))::uuid = p_user
  )
$$;
revoke all on function public.apex_is_sandbox_tester(uuid) from public, anon, authenticated;
grant execute on function public.apex_is_sandbox_tester(uuid) to service_role;

do $$
declare
  c_before constant text := 'c3a4a2e95f7e196fcce96f26b8485481'; -- 2026-12-06_entitlement_status.sql body (live 2026-12-14)
  c_after  constant text := '5ec04cf8531e5c11180dba09a8067a81'; -- the same body with the tester check
  v_oid  oid := to_regprocedure('public.apex_apply_revenuecat_event(jsonb)');
  v_md5  text;
  v_def  text;
  v_new  text;
begin
  if v_oid is null then
    raise exception 'revenuecat_tester_sandbox stopped, nothing changed: apex_apply_revenuecat_event(jsonb) does not exist';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 = c_after then
    raise notice 'apex: revenuecat_tester_sandbox already applied, nothing changed';
    return;
  end if;
  if v_md5 <> c_before then
    raise exception 'revenuecat_tester_sandbox stopped, nothing changed: the live apex_apply_revenuecat_event differs from the saved copy (md5 %). Send Claude this message.', v_md5;
  end if;

  v_def := pg_get_functiondef(v_oid);
  v_new := replace(v_def, $q$if v_sandbox and not v_sandbox_ok then$q$,
                          $q$if v_sandbox and not v_sandbox_ok and not public.apex_is_sandbox_tester(v_user) then$q$);
  if v_new = v_def then
    raise exception 'revenuecat_tester_sandbox stopped, nothing changed: the sandbox check was not found';
  end if;
  execute v_new;

  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 <> c_after then
    raise exception 'revenuecat_tester_sandbox stopped, nothing changed: unexpected result (md5 %)', v_md5;
  end if;
  raise notice 'apex: sandbox events now grant Pro for the accounts in revenuecat_sandbox_tester_ids';
end $$;

commit;

-- Verify (expect: true, false, the tester id list):
--   select public.apex_is_sandbox_tester('4d8ec738-31cb-4c38-84ed-471cf2f1d933') as tester,
--          (select value from public.apex_settings where key = 'revenuecat_sandbox_grants_pro') = 'true' as global_switch_on,
--          (select value from public.apex_settings where key = 'revenuecat_sandbox_tester_ids') as testers;
-- Before launch:
--   update public.apex_settings set value = '', updated_at = now() where key = 'revenuecat_sandbox_tester_ids';

-- Undo 2026-12-14_revenuecat_tester_sandbox.sql (D58). Owner applies.
-- Puts the one line of apex_apply_revenuecat_event back (live body = 2026-12-06_entitlement_status.sql again), then
-- drops the helper and the tester setting. Sandbox events are then ignored for everyone, as before.
begin;

do $$
declare
  c_before constant text := 'c3a4a2e95f7e196fcce96f26b8485481';
  c_after  constant text := '5ec04cf8531e5c11180dba09a8067a81';
  v_oid  oid := to_regprocedure('public.apex_apply_revenuecat_event(jsonb)');
  v_md5  text;
  v_def  text;
begin
  if v_oid is null then
    raise exception 'revenuecat_tester_sandbox rollback stopped, nothing changed: apex_apply_revenuecat_event(jsonb) does not exist';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 = c_before then
    raise notice 'apex: function already without the tester check';
    return;
  end if;
  if v_md5 <> c_after then
    raise exception 'revenuecat_tester_sandbox rollback stopped, nothing changed: unexpected live body (md5 %). Send Claude this message.', v_md5;
  end if;
  v_def := pg_get_functiondef(v_oid);
  execute replace(v_def, $q$if v_sandbox and not v_sandbox_ok and not public.apex_is_sandbox_tester(v_user) then$q$,
                         $q$if v_sandbox and not v_sandbox_ok then$q$);
  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 <> c_before then
    raise exception 'revenuecat_tester_sandbox rollback stopped, nothing changed: unexpected result (md5 %)', v_md5;
  end if;
end $$;

drop function if exists public.apex_is_sandbox_tester(uuid);
delete from public.apex_settings where key = 'revenuecat_sandbox_tester_ids';

commit;

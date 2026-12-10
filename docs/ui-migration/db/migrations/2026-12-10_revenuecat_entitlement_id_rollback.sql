-- Apex: undo 2026-12-10_revenuecat_entitlement_id.sql (entitlement check back to 'pro'). Owner applies; Claude never does.
-- Only for a mistake: with the RevenueCat entitlement named `apex_pro`, the old check never grants Pro.
-- Do not run it after 2026-12-06_entitlement_status.sql (Update 1): that re-created the function; use its own rollback.
begin;

do $$
declare
  c_before constant text := '49bd0fb09e4c1fbbe1fd17083c0742a7';
  c_after  constant text := '16d61538d3c5e42f11561c4a760ec0be';
  v_oid  oid := to_regprocedure('public.apex_apply_revenuecat_event(jsonb)');
  v_md5  text;
  v_def  text;
begin
  if v_oid is null then
    raise exception 'revenuecat_entitlement_id rollback stopped: apex_apply_revenuecat_event(jsonb) does not exist';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 = c_before then
    raise notice 'apex: already the old check, nothing changed';
    return;
  end if;
  if v_md5 <> c_after then
    raise exception 'revenuecat_entitlement_id rollback stopped, nothing changed: the live function is not the 2026-12-10 version (md5 %)', v_md5;
  end if;
  v_def := pg_get_functiondef(v_oid);
  execute replace(v_def, $q$v_ents ? 'apex_pro'$q$, $q$v_ents ? 'pro'$q$);
end $$;

commit;

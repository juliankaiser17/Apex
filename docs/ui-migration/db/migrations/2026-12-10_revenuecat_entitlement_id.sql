-- Apex: RevenueCat entitlement identifier is `apex_pro`, not `pro` (2026-12-10). Owner applies; Claude never does.
-- Guide: docs/ui-migration/db/APPLY_revenuecat_entitlement_id.md. Undo: 2026-12-10_revenuecat_entitlement_id_rollback.sql.
--
-- Why: apex_apply_revenuecat_event() (2026-11-22_apex_pro.sql, live) records an event as 'not_pro' when its
-- entitlement_ids do not contain 'pro'. The entitlement in RevenueCat is `apex_pro` (owner, 2026-12-10), so every real
-- purchase, renewal and expiry would be stored but never change Pro. Today that has no effect only because purchases are
-- switched off (VITE_MONETIZATION_ENABLED off in 1.0.24); this must be live before they are switched on.
--
-- What: exactly one literal in the live function changes, `v_ents ? 'pro'` -> `v_ents ? 'apex_pro'`. The app's single
-- source for the id is PRO_ENTITLEMENT_ID in src/features/pro/proEntitlement.ts; scripts/ui-migration/
-- test-revenuecat-entitlement-sql.mjs fails if this file and that constant disagree.
-- How: the live definition (pg_get_functiondef) is re-run with that one literal replaced, so name, arguments, SECURITY
-- DEFINER, search_path, owner and grants stay as they are. It stops with "nothing changed" unless the live body is the
-- saved copy (2026-11-22_apex_pro.sql, md5 49bd0fb0 with line endings normalised, read live 2026-12-10), and says
-- "already applied" when it is the fixed body.
-- Order: before 2026-12-06_entitlement_status.sql (Update 1), which re-creates the function with the same `apex_pro` check.
begin;

do $$
declare
  c_before constant text := '49bd0fb09e4c1fbbe1fd17083c0742a7'; -- 2026-11-22_apex_pro.sql body (live 2026-12-10)
  c_after  constant text := '16d61538d3c5e42f11561c4a760ec0be'; -- the same body with `apex_pro`
  v_oid  oid := to_regprocedure('public.apex_apply_revenuecat_event(jsonb)');
  v_md5  text;
  v_def  text;
  v_new  text;
begin
  if v_oid is null then
    raise exception 'revenuecat_entitlement_id stopped, nothing changed: apex_apply_revenuecat_event(jsonb) does not exist';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 = c_after then
    raise notice 'apex: revenuecat_entitlement_id already applied, nothing changed';
    return;
  end if;
  if v_md5 <> c_before then
    raise exception 'revenuecat_entitlement_id stopped, nothing changed: the live apex_apply_revenuecat_event differs from the saved copy (md5 %). Send Claude this message.', v_md5;
  end if;

  v_def := pg_get_functiondef(v_oid);
  v_new := replace(v_def, $q$v_ents ? 'pro'$q$, $q$v_ents ? 'apex_pro'$q$);
  if v_new = v_def then
    raise exception 'revenuecat_entitlement_id stopped, nothing changed: the entitlement check was not found';
  end if;
  execute v_new;

  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 <> c_after then
    raise exception 'revenuecat_entitlement_id stopped, nothing changed: unexpected result (md5 %)', v_md5;
  end if;
  raise notice 'apex: apex_apply_revenuecat_event now grants Pro for entitlement apex_pro';
end $$;

commit;

-- Verify (expect true, false):
--   select position($q$v_ents ? 'apex_pro'$q$ in prosrc) > 0 as checks_apex_pro,
--          position($q$v_ents ? 'pro'$q$ in prosrc) > 0      as checks_old_pro
--     from pg_proc where proname = 'apex_apply_revenuecat_event';

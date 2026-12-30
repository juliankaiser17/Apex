-- Undo 2026-12-30_area_rarity.sql. NOT APPLIED by the app or by Claude. The owner applies it.
-- Puts back record_car_scan and the 6-argument claude_record_outside exactly as they were (saved by the migration in
-- apex_function_backups), removes the 18 model rules it added and drops its tables and functions.
-- Cards already minted keep the rarity they got. Stops with nothing changed if the backups are missing.
begin;

do $$
declare v_rcs text; v_cro text;
begin
  if to_regclass('public.apex_function_backups') is null then
    raise notice 'apex: area_rarity is not applied, nothing to do';
    return;
  end if;
  select def into v_rcs from public.apex_function_backups where name = 'record_car_scan';
  select def into v_cro from public.apex_function_backups where name = 'claude_record_outside';
  if v_rcs is null or v_cro is null then
    raise exception 'area_rarity rollback stopped, nothing changed: the saved functions are missing. Send Claude this message.';
  end if;
  execute v_rcs;
  drop function if exists public.claude_record_outside(text, text, text, text, text, text, text);
  execute v_cro;
  revoke all on function public.claude_record_outside(text, text, text, text, text, text) from public, anon, authenticated;
  grant execute on function public.claude_record_outside(text, text, text, text, text, text) to service_role;
end $$;

delete from public.model_rarity_overrides where note like 'area rarity v1%';

drop function if exists public.apex_area_note_sighting(uuid, text, text, uuid);
drop function if exists public.apex_area_rarity(text, text, text, text, text);
drop function if exists public.apex_area_in(text, text[]);
drop function if exists public.apex_car_key(text, text);
drop function if exists public.apex_area_key(text);
drop table if exists public.rarity_area_contributions;
drop table if exists public.rarity_area_sightings;
drop table if exists public.rarity_area_models;
drop table if exists public.rarity_make_footprint;
drop table if exists public.rarity_area_alias;
drop table if exists public.rarity_areas;
drop table if exists public.rarity_markets;
drop table if exists public.apex_function_backups;

do $$
begin
  if md5(replace((select prosrc from pg_proc where oid = to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)')), E'\r', '')) <> 'be1535cbda42a6d1369d3b7ad04300f2'
     or md5(replace((select prosrc from pg_proc where oid = to_regprocedure('public.claude_record_outside(text,text,text,text,text,text)')), E'\r', '')) <> 'a4d2dbc49d68067af0edb3548100fc4c' then
    raise exception 'area_rarity rollback: final check failed, rolled back';
  end if;
end $$;

commit;

-- Undo of 2026-12-22_claude_scan.sql. Set CLAUDE_SCAN_ENABLED to false in Vercel first.
-- Deletes the saved specs, the answers and the spending record. Cards already given keep their rarity and XP.
begin;

do $do$
declare v_def text;
begin
  select replace(pg_get_functiondef(to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)')), E'\r', '')
    into v_def;
  if v_def is null or strpos(v_def, 'v_claude_rarity') = 0 then return; end if;
  v_def := replace(v_def, E'\n  v_claude_rarity TEXT; -- Haiku scanner', '');
  v_def := substr(v_def, 1, strpos(v_def, '  -- 4b2. Haiku scanner') - 1) || substr(v_def, strpos(v_def, '  -- 4c. Window 10 (D64)'));
  execute v_def;
end $do$;

drop function if exists public.my_outside_specs();
drop function if exists public.claude_record_outside(text, text, text, text, text, text);
drop function if exists public.outside_specs_save(text, text, text, integer, jsonb, text);
drop function if exists public.outside_specs_get(text, text, integer);
drop function if exists public.outside_specs_find(text, text, integer);
drop function if exists public.claude_settle(date, bigint, bigint);
drop function if exists public.claude_reserve(text, bigint, bigint, bigint);
drop table if exists public.claude_answers;
drop table if exists public.outside_specs;
drop table if exists public.claude_usage;

commit;

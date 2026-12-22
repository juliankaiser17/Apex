-- Window 10 follow-up (DECISIONS D64, owner 2026-12-22): a CarNET NSX outside the catalogue from 2006 on is common.
-- After 2026-12-21_carnet_outside.sql was applied, a 2016 NSX came out epic: outside its override window (1990-2005)
-- it went through the live server model rule, which rates the NSX epic. The owner wants it common.
-- One override row: Honda NSX, 2006 onwards (second generation and later; "2016 - Now" included) -> common, final.
-- The first-generation row (1990-2005 -> epic) is unchanged. NOT APPLIED by Claude. Undo: the _rollback file.
-- Server only: model_rarity_overrides keeps RLS on and no client grants. No protected function changes.
begin;

do $$
begin
  if to_regclass('public.model_rarity_overrides') is null
     or to_regprocedure('public.apex_outside_rarity(text,text,text)') is null then
    raise exception 'carnet_nsx_common stopped, nothing changed: apply 2026-12-21_carnet_outside.sql first';
  end if;
end $$;

insert into public.model_rarity_overrides (make, model, year_from, year_to, rarity, note)
select public.apex_norm_make('Honda'), public.apex_norm_name('NSX'), 2006, null, 'common',
       'owner 2026-12-22: second generation and later are common (not the server model rule)'
 where not exists (
   select 1 from public.model_rarity_overrides o
    where o.make = public.apex_norm_make('Honda') and o.model = public.apex_norm_name('NSX')
      and o.year_from = 2006 and o.year_to is null);

-- Self-check before commit: any difference stops it with nothing changed.
do $$
declare
  v_new  text := public.apex_outside_rarity('Honda', 'NSX', '2016-2022');
  v_now  text := public.apex_outside_rarity('Honda', 'NSX', '2016 - Now');
  v_old  text := public.apex_outside_rarity('Honda', 'NSX', '1990-2005');
begin
  if v_new is distinct from 'common' or v_now is distinct from 'common' or v_old is distinct from 'epic' then
    raise exception 'carnet_nsx_common stopped, nothing changed: NSX 2016-2022 %, 2016 - Now %, 1990-2005 % (want common, common, epic)',
      v_new, v_now, v_old;
  end if;
end $$;

commit;

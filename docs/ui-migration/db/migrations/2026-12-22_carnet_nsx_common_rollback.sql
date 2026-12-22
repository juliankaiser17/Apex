-- Undo 2026-12-22_carnet_nsx_common.sql: a CarNET NSX from 2006 on goes back to the normal rule (the live server
-- model rule; epic on 2026-12-22). Cards already given keep their rarity. NOT APPLIED by Claude.
begin;
delete from public.model_rarity_overrides
 where make = public.apex_norm_make('Honda') and model = public.apex_norm_name('NSX')
   and year_from = 2006 and year_to is null;
commit;

-- Apex: rollback of 2026-12-18_looks.sql (Looks). Owner applies; Claude never does.
-- Removes the functions, the three profiles columns and both tables, so who earned and who equipped what is LOST.
-- Safe at any time: an app build with Looks hides them when profile_looks / claim_looks fail (and the Looks flag is off
-- by default). Nothing else reads these objects.
begin;

drop function if exists public.profile_looks(uuid[]);
drop function if exists public.set_profile_cover(uuid);
drop function if exists public.equip_look(text, text);
drop function if exists public.claim_looks();
drop function if exists public.apex_look_goal_met(jsonb, jsonb);
drop function if exists public.apex_look_facts(uuid);

drop index if exists public.profiles_cover_card_id_idx;
alter table public.profiles
  drop column if exists equipped_banner,
  drop column if exists equipped_avatar_fx,
  drop column if exists cover_card_id;

drop table if exists public.user_cosmetics;
drop table if exists public.cosmetic_items;

commit;

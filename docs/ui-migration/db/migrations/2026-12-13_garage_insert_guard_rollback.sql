-- Undo 2026-12-13_garage_insert_guard.sql. NOT APPLIED by the app or by Claude (docs/ui-migration/db/APPLY_prerelease_security.md).
-- Drops the INSERT guard and restores apex_garage_reward_lock exactly as in 2026-11-28_card_corrections.sql.
-- KEPT on purpose: cards already saved as common / 0 XP / dated now by the guard stay as they are.
begin;

drop trigger if exists aa_apex_garage_insert_guard on public.garage;
drop function if exists public.apex_garage_insert_guard();

create or replace function public.apex_garage_reward_lock()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_old  jsonb := to_jsonb(old);
  v_keep jsonb;
begin
  -- Only direct calls from the app (PostgREST roles). Security-definer functions run as their owner and the service
  -- role is its own role, so record_car_scan, moderation and admin tools are not affected.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  select coalesce(jsonb_object_agg(k, v_old -> k), '{}'::jsonb) into v_keep
    from unnest(array['make', 'model', 'rarity', 'xp_earned', 'xp_awarded']) k
   where v_old ? k;
  new := jsonb_populate_record(new, v_keep);
  return new;
end $$;
revoke all on function public.apex_garage_reward_lock() from public, anon, authenticated;

commit;

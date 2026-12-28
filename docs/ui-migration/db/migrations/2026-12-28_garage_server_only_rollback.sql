-- Undo 2026-12-28_garage_server_only.sql: the app may insert its own cards again and the reward lock is the
-- 2026-12-13 version (keeps make, model, rarity, XP and date only). Cards already saved stay as they are.
begin;

do $$
begin
  if to_regclass('public.garage') is null then
    raise exception 'garage_server_only rollback stopped, nothing changed: public.garage is missing';
  end if;
end $$;

drop policy if exists "Users can only save over their own cards." on public.garage;
drop policy if exists "Users can insert own cars." on public.garage;
create policy "Users can insert own cars." on public.garage
  for insert with check (auth.uid() = user_id);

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
    from unnest(array['make', 'model', 'rarity', 'xp_earned', 'xp_awarded', 'scanned_at']) k
   where v_old ? k;
  new := jsonb_populate_record(new, v_keep);
  return new;
end $$;
revoke all on function public.apex_garage_reward_lock() from public, anon, authenticated;

comment on function public.apex_garage_reward_lock() is null;
drop function if exists public.apex_garage_card_is_mine(uuid);

commit;

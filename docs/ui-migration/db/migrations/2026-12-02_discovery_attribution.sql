-- Apex: user acquisition discovery attribution ("How did you hear about Apex?").
-- Additive and reversible. Owner applies via Supabase SQL editor; never modify creator referral logic (`referrals` / `attach_referral`).
--   * user_discovery_sources: one row per user (owner-only SELECT; written solely by record_discovery_source()).
--   * record_discovery_source(p_source): authenticated-only SECURITY DEFINER RPC validating against the 10 allowed options;
--     first valid submission per user wins (ON CONFLICT DO NOTHING prevents duplicate overwrites).
begin;

create table if not exists public.user_discovery_sources (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  source      text not null check (source in (
    'instagram',
    'tiktok',
    'youtube',
    'friend_family',
    'community_forum',
    'creator_influencer',
    'google_search',
    'app_store',
    'car_meet_event',
    'other'
  )),
  recorded_at timestamptz not null default now()
);

alter table public.user_discovery_sources enable row level security;
revoke all on public.user_discovery_sources from anon, authenticated;
grant select on public.user_discovery_sources to authenticated;

drop policy if exists "apex_discovery_own_read" on public.user_discovery_sources;
create policy "apex_discovery_own_read" on public.user_discovery_sources
  for select to authenticated
  using (auth.uid() = user_id);

create or replace function public.record_discovery_source(p_source text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_source text := nullif(lower(btrim(coalesce(p_source, ''))), '');
  v_saved  text;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'apex: sign in first' using errcode = '42501';
  end if;

  if v_source is null or v_source not in (
    'instagram',
    'tiktok',
    'youtube',
    'friend_family',
    'community_forum',
    'creator_influencer',
    'google_search',
    'app_store',
    'car_meet_event',
    'other'
  ) then
    raise exception 'invalid_discovery_source' using errcode = '22023';
  end if;

  insert into public.user_discovery_sources (user_id, source)
  values (v_uid, v_source)
  on conflict (user_id) do nothing;

  if found then
    return jsonb_build_object('status', 'recorded', 'source', v_source);
  end if;

  select d.source into v_saved
    from public.user_discovery_sources d
   where d.user_id = v_uid;

  return jsonb_build_object('status', 'exists', 'source', v_saved);
end
$$;

revoke all on function public.record_discovery_source(text) from public, anon;
grant execute on function public.record_discovery_source(text) to authenticated;

commit;

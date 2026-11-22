-- Apex: creator attribution (Part C, C4 / C5 / C6 `attach_referral`; DECISIONS D29). Additive only: one function.
-- Needs 2026-11-22_apex_pro.sql (creators, referrals, subscription_events) and 2026-11-21_cost_guards.sql
-- (apex_rate_hit). The owner applies it; Claude never does.
--
-- attach_referral(p_raw_referrer text, p_code text), called by the signed-in app:
--   * install referrer (C4): the Play Install Referrer string the app read once on first launch, e.g.
--     "utm_source=tiktok&utm_campaign=speedhk" (also accepted still URL-encoded). Parsed HERE (the app's parse is not
--     trusted). utm_campaign must name an active creator (its code, or its handle without "@").
--   * creator code (C5): case-insensitive, trimmed; must be an active creator's code.
--   Rules: first valid attribution wins and is never overwritten ('exists'); refused once the account has any purchase
--   event ('locked', sandbox included: a code must come before any purchase); self-referral blocked ('self': the
--   creator's own Apex account); unknown / inactive / organic referrer -> 'not_found' / 'no_creator', nothing stored,
--   so a code can still be entered later. At most 20 calls a day per account ('too_many').
--   Answer: {status, handle?} — the creator's public handle only.
-- Payouts never depend on the self-referral block alone (a second account gets around it): C7 pays only on real,
-- non-refunded, non-sandbox paid periods with an eligible referral (locked by the webhook at the first purchase).
begin;

create or replace function public.attach_referral(p_raw_referrer text default null, p_code text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid      uuid := auth.uid();
  v_raw      text;
  v_dec      text;
  v_part     text;
  v_src      text;
  v_campaign text;
  v_code     text;
  v_creator  public.creators%rowtype;
  v_source   text;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'apex: sign in first' using errcode = '42501';
  end if;
  if public.apex_rate_hit('referral:' || v_uid::text, 20, 86400) > 20 then
    return jsonb_build_object('status', 'too_many');
  end if;
  if exists (select 1 from public.referrals where user_id = v_uid) then
    return jsonb_build_object('status', 'exists');
  end if;
  if exists (select 1 from public.subscription_events s where s.user_id = v_uid
               and s.event_type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE', 'PRODUCT_CHANGE',
                                    'TRANSFER', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED')) then
    return jsonb_build_object('status', 'locked');
  end if;

  -- 1. install referrer
  v_raw := nullif(left(btrim(coalesce(p_raw_referrer, '')), 512), '');
  if v_raw is not null then
    v_dec := replace(replace(replace(replace(v_raw, '%3D', '='), '%3d', '='), '%26', '&'), '%2526', '&');
    foreach v_part in array string_to_array(v_dec, '&') loop
      if split_part(v_part, '=', 1) = 'utm_source' then
        v_src := left(lower(split_part(v_part, '=', 2)), 64);
      elsif split_part(v_part, '=', 1) = 'utm_campaign' then
        v_campaign := left(lower(split_part(v_part, '=', 2)), 64);
      end if;
    end loop;
    if v_src !~ '^[a-z0-9_.-]{1,64}$' then v_src := null; end if;
    if v_campaign !~ '^[a-z0-9_.-]{2,64}$' then v_campaign := null; end if;
    if v_campaign is not null then
      select * into v_creator from public.creators c
       where c.active and (c.code = v_campaign or lower(ltrim(c.handle, '@')) = v_campaign)
       order by (c.code = v_campaign) desc
       limit 1;
      if found then v_source := 'install_referrer'; end if;
    end if;
  end if;

  -- 2. creator code (only when the referrer gave no creator)
  if v_source is null and p_code is not null then
    v_code := lower(btrim(p_code));
    if v_code !~ '^[a-z0-9_.-]{2,32}$' then
      return jsonb_build_object('status', 'not_found');
    end if;
    select * into v_creator from public.creators c where c.code = v_code and c.active;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    v_source := 'creator_code';
    v_raw := null;
    v_src := null;
    v_campaign := null;
  end if;

  if v_source is null then
    return jsonb_build_object('status', 'no_creator');
  end if;
  if v_creator.user_id = v_uid then
    return jsonb_build_object('status', 'self');
  end if;

  insert into public.referrals (user_id, creator_id, source, raw_referrer, utm_source, utm_campaign)
  values (v_uid, v_creator.id, v_source, case when v_source = 'install_referrer' then v_raw end, v_src, v_campaign)
  on conflict (user_id) do nothing;
  if not found then
    return jsonb_build_object('status', 'exists');
  end if;
  return jsonb_build_object('status', 'attached', 'handle', v_creator.handle);
end
$$;
revoke all on function public.attach_referral(text, text) from public, anon;
grant execute on function public.attach_referral(text, text) to authenticated;

commit;

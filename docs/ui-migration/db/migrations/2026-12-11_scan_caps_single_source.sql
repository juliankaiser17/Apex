-- Apex Update 1: one source for the scan caps (owner, 2026-12-11). NOT applied by Claude: the owner applies it
-- (docs/ui-migration/db/APPLY_scan_caps_single_source.md). Undo: 2026-12-11_scan_caps_single_source_rollback.sql.
-- Needs (live): 2026-12-06_scan_tiers.sql, 2026-12-10_app_config.sql.
--
-- PROTECTED WINDOW 8 (owner, 2026-12-11), scan RPC part: consume_scan_quota and get_my_scan_quota, cap lookup ONLY.
-- Same names, same arguments, same grants, same refusal codes; /api/analyze and the app do not change for it.
--
-- The three caps live only in apex_settings: scan_cap_free_daily, scan_cap_pro_daily, scan_cap_pro_monthly.
--   * No cap number is written in any function body any more (scan_tiers had 5 / 20 / 300 as fallbacks).
--   * consume_scan_quota: daily cap = the smaller of the /api/analyze env cap (p_free_cap / p_pro_cap, the existing
--     ceiling and kill switch) and the setting. A missing or non-numeric setting -> the env cap alone (and no monthly
--     cap for Pro), with a RAISE WARNING naming the key (Supabase -> Logs -> Postgres).
--   * get_my_scan_quota: the same keys; a missing one -> cap / remaining null (the app then keeps its local count).
--   * get_app_config: also returns the three caps (number or null), so every screen shows the same numbers.
-- Change a cap later with one statement, no migration, no app build:
--   update public.apex_settings set value = '6', updated_at = now() where key = 'scan_cap_free_daily';
--
-- Stops, nothing changed, unless: the three keys exist and are whole numbers, and consume_scan_quota /
-- get_my_scan_quota / get_app_config are exactly the scan_tiers / app_config versions (md5 of the body, line endings
-- ignored), so a live hand edit is never overwritten. Says "already applied" on a second run.
begin;

do $$
declare
  k text;
  v_body_consume text;
  v_body_quota   text;
  v_body_config  text;
begin
  if to_regprocedure('public.get_my_scan_quota()') is null
     or to_regprocedure('public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)') is null then
    raise exception 'scan_caps_single_source stopped, nothing changed: apply 2026-12-06_scan_tiers.sql first';
  end if;
  if to_regprocedure('public.get_app_config()') is null then
    raise exception 'scan_caps_single_source stopped, nothing changed: apply 2026-12-10_app_config.sql first';
  end if;
  foreach k in array array['scan_cap_free_daily', 'scan_cap_pro_daily', 'scan_cap_pro_monthly'] loop
    if not exists (select 1 from public.apex_settings s where s.key = k and s.value ~ '^[0-9]{1,9}$') then
      raise exception 'scan_caps_single_source stopped, nothing changed: apex_settings.% is missing or not a whole number', k;
    end if;
  end loop;

  select md5(replace(prosrc, E'\r', '')) into v_body_consume from pg_proc
   where oid = 'public.consume_scan_quota(uuid,text,integer,integer,integer,integer,integer,integer)'::regprocedure;
  select md5(replace(prosrc, E'\r', '')) into v_body_quota from pg_proc where oid = 'public.get_my_scan_quota()'::regprocedure;
  select md5(replace(prosrc, E'\r', '')) into v_body_config from pg_proc where oid = 'public.get_app_config()'::regprocedure;
  if v_body_consume = '6250642b73e588cca9b32432be203d23' and v_body_quota = '0115686f8dfcde1648d91171cd490915' and v_body_config = 'e50df3f4572357f51b999cdc65e0dcd1' then
    raise notice 'apex: scan_caps_single_source already applied, nothing to do';
  elsif v_body_consume <> '303279128856c4e885da55b216743f82' or v_body_quota <> '99fda47d97918657bd96becf25809d8a' or v_body_config <> 'fe0d8231302931668510981f9ce583c1' then
    raise exception 'scan_caps_single_source stopped, nothing changed: the live consume_scan_quota / get_my_scan_quota / get_app_config differ from scan_tiers / app_config (md5 %, %, %)',
      v_body_consume, v_body_quota, v_body_config;
  end if;
end $$;

-- 1. consume_scan_quota: the scan_tiers body with only the cap lookup changed ------------------------------------------
create or replace function public.consume_scan_quota(p_user_id uuid, p_client_ip text, p_free_cap integer, p_pro_cap integer,
                                                     p_global_cap integer, p_guest_ip_cap integer, p_guest_pool_cap integer,
                                                     p_ip_cap integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_day     timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_today   date := (now() at time zone 'utc')::date;
  v_resets  timestamptz := v_day + interval '1 day';
  v_month   date := date_trunc('month', now() at time zone 'utc')::date;
  v_mresets timestamptz := (date_trunc('month', now() at time zone 'utc') + interval '1 month') at time zone 'utc';
  v_ip      text := nullif(left(trim(coalesce(p_client_ip, '')), 64), '');
  v_uday    date;
  v_uused   integer;
  v_umonth  date;
  v_umused  integer;
  v_pro     boolean := false;
  v_cap     integer := null;
  v_mcap    integer := null;
  v_used    integer := 0;
  v_mused   integer := 0;
  v_left    integer;
  v_code    text;
  v_key     text;
  v_setting integer;
begin
  if p_free_cap is null or p_pro_cap is null or p_global_cap is null or p_guest_ip_cap is null or p_guest_pool_cap is null
     or p_ip_cap is null or least(p_free_cap, p_pro_cap, p_global_cap, p_guest_ip_cap, p_guest_pool_cap, p_ip_cap) < 0 then
    raise exception 'consume_scan_quota: caps must be given';
  end if;

  if p_user_id is not null then
    if not exists (select 1 from public.profiles p where p.id = p_user_id) then
      return jsonb_build_object('allowed', false, 'code', 'PROFILE_NOT_FOUND');
    end if;
    -- today's and this month's counts live in apex_scan_usage; the row is locked until the scan is counted
    insert into public.apex_scan_usage (user_id, day, used, month, month_used) values (p_user_id, v_today, 0, v_month, 0)
      on conflict (user_id) do nothing;
    select u.day, u.used, u.month, u.month_used into v_uday, v_uused, v_umonth, v_umused
      from public.apex_scan_usage u where u.user_id = p_user_id for update;
    v_used  := case when v_uday = v_today then coalesce(v_uused, 0) else 0 end;
    v_mused := case when v_umonth = v_month then coalesce(v_umused, 0) else 0 end;
    v_pro := public.is_pro(p_user_id);
    -- caps: apex_settings only; the env cap from /api/analyze stays the ceiling and the fallback
    v_key := case when v_pro then 'scan_cap_pro_daily' else 'scan_cap_free_daily' end;
    v_setting := public.apex_setting_int(v_key, null);
    if v_setting is null then
      raise warning 'apex: apex_settings.% missing or not a number, using the env cap', v_key;
      v_cap := case when v_pro then p_pro_cap else p_free_cap end;
    else
      v_cap := least(case when v_pro then p_pro_cap else p_free_cap end, v_setting);
    end if;
    if v_pro then
      v_mcap := public.apex_setting_int('scan_cap_pro_monthly', null);
      if v_mcap is null then
        raise warning 'apex: apex_settings.% missing or not a number, using the env cap', 'scan_cap_pro_monthly';
      end if;
    end if;
    if v_used >= v_cap then
      return jsonb_build_object('allowed', false, 'code', 'USER_DAILY_LIMIT_EXCEEDED', 'scope', 'day', 'used', v_used,
                                'cap', v_cap, 'is_pro', v_pro, 'resets_at', v_resets, 'remaining', 0);
    end if;
    if v_mcap is not null and v_mused >= v_mcap then
      return jsonb_build_object('allowed', false, 'code', 'USER_MONTHLY_LIMIT_EXCEEDED', 'scope', 'month',
                                'used', v_used, 'used_month', v_mused, 'cap', v_mcap, 'month_cap', v_mcap,
                                'is_pro', v_pro, 'resets_at', v_mresets, 'remaining', 0, 'remaining_month', 0);
    end if;
  elsif v_ip is null then
    return jsonb_build_object('allowed', false, 'code', 'CLIENT_IP_UNKNOWN');
  end if;

  -- Every counter is raised inside this block; if one is over its cap the block is undone, so nothing counts.
  begin
    if p_user_id is null then
      if public.apex_rate_hit('scan_guest_ip:' || v_ip, p_guest_ip_cap, 86400) > p_guest_ip_cap then
        raise exception using errcode = 'AQ001', message = 'GUEST_DAILY_LIMIT_EXCEEDED';
      end if;
      if public.apex_rate_hit('scan_guest_pool', p_guest_pool_cap, 86400) > p_guest_pool_cap then
        raise exception using errcode = 'AQ001', message = 'GUEST_BUDGET_EXHAUSTED';
      end if;
    end if;
    if v_ip is not null and public.apex_rate_hit('scan_ip:' || v_ip, p_ip_cap, 86400) > p_ip_cap then
      raise exception using errcode = 'AQ001', message = 'IP_DAILY_LIMIT_EXCEEDED';
    end if;
    if public.apex_rate_hit('scan_global', p_global_cap, 86400) > p_global_cap then
      raise exception using errcode = 'AQ001', message = 'GLOBAL_BUDGET_EXHAUSTED';
    end if;
    if p_user_id is not null then
      update public.apex_scan_usage
         set day = v_today, used = v_used + 1, month = v_month, month_used = v_mused + 1, updated_at = now()
       where user_id = p_user_id;
    end if;
  exception when sqlstate 'AQ001' then
    v_code := sqlerrm;
  end;
  if v_code is not null then
    return jsonb_build_object('allowed', false, 'code', v_code, 'cap', v_cap, 'is_pro', v_pro, 'resets_at', v_resets);
  end if;

  if v_cap is not null then
    v_left := greatest(0, v_cap - v_used - 1);
    if v_mcap is not null then
      v_left := least(v_left, greatest(0, v_mcap - v_mused - 1));
    end if;
  end if;
  return jsonb_build_object('allowed', true, 'scope', 'day', 'used', v_used + 1, 'cap', v_cap, 'is_pro', v_pro,
                            'remaining', v_left, 'resets_at', v_resets,
                            'used_month', case when p_user_id is null then null else v_mused + 1 end,
                            'month_cap', v_mcap,
                            'remaining_month', case when v_mcap is null then null else greatest(0, v_mcap - v_mused - 1) end);
end;
$$;
revoke all on function public.consume_scan_quota(uuid, text, integer, integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_scan_quota(uuid, text, integer, integer, integer, integer, integer, integer) to service_role;

-- 2. get_my_scan_quota: same keys; a missing one -> cap / remaining null --------------------------------------------------
create or replace function public.get_my_scan_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_me    uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_u     public.apex_scan_usage%rowtype;
  v_pro   boolean;
  v_used  integer;
  v_mused integer;
  v_key   text;
  v_cap   integer;
  v_mcap  integer;
  v_left  integer;
begin
  if v_me is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select * into v_u from public.apex_scan_usage u where u.user_id = v_me;
  v_used  := case when v_u.day = v_today then coalesce(v_u.used, 0) else 0 end;
  v_mused := case when v_u.month = v_month then coalesce(v_u.month_used, 0) else 0 end;
  v_pro   := public.is_pro(v_me);
  v_key   := case when v_pro then 'scan_cap_pro_daily' else 'scan_cap_free_daily' end;
  v_cap   := public.apex_setting_int(v_key, null);
  if v_cap is null then
    raise warning 'apex: apex_settings.% missing or not a number', v_key;
  end if;
  if v_pro then
    v_mcap := public.apex_setting_int('scan_cap_pro_monthly', null);
    if v_mcap is null then
      raise warning 'apex: apex_settings.% missing or not a number', 'scan_cap_pro_monthly';
    end if;
  end if;
  v_left := case when v_cap is null then null else greatest(0, v_cap - v_used) end;
  if v_left is not null and v_mcap is not null then v_left := least(v_left, greatest(0, v_mcap - v_mused)); end if;
  return jsonb_build_object(
    'is_pro', v_pro, 'used', v_used, 'cap', v_cap, 'remaining', v_left,
    'used_month', v_mused, 'month_cap', v_mcap,
    'remaining_month', case when v_mcap is null then null else greatest(0, v_mcap - v_mused) end,
    'resets_at', (date_trunc('day', now() at time zone 'utc') + interval '1 day') at time zone 'utc',
    'month_resets_at', (date_trunc('month', now() at time zone 'utc') + interval '1 month') at time zone 'utc');
end;
$$;
revoke all on function public.get_my_scan_quota() from public, anon;
grant execute on function public.get_my_scan_quota() to authenticated;

-- 3. get_app_config: also the three caps (number or null) -----------------------------------------------------------------
create or replace function public.get_app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'min_supported_version_code',
      (select case when s.value ~ '^[0-9]{1,9}$' then s.value::int end
         from public.apex_settings s where s.key = 'min_supported_version_code'),
    'scan_tiers_live',
      coalesce((select s.value = 'true' from public.apex_settings s where s.key = 'scan_tiers_live'), false),
    'scan_cap_free_daily',
      (select case when s.value ~ '^[0-9]{1,9}$' then s.value::int end
         from public.apex_settings s where s.key = 'scan_cap_free_daily'),
    'scan_cap_pro_daily',
      (select case when s.value ~ '^[0-9]{1,9}$' then s.value::int end
         from public.apex_settings s where s.key = 'scan_cap_pro_daily'),
    'scan_cap_pro_monthly',
      (select case when s.value ~ '^[0-9]{1,9}$' then s.value::int end
         from public.apex_settings s where s.key = 'scan_cap_pro_monthly')
  )
$$;
revoke all on function public.get_app_config() from public;
grant execute on function public.get_app_config() to anon, authenticated;

commit;

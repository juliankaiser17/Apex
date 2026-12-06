-- Apex Update 1: scan tiers in consume_scan_quota (Free 5 / day, Pro 20 / day + 300 / calendar month).
-- NOT APPLIED by the app or by Claude. Apply by hand: docs/ui-migration/db/APPLY_scan_tiers.md.
-- Undo: 2026-12-06_scan_tiers_rollback.sql.
-- Needs: 2026-12-06_entitlement_status.sql (is_pro).
--
-- PROTECTED WINDOW (owner, 2026-12-06): consume_scan_quota ONLY, limit logic only. Same name, same 8 arguments, same
-- grants (service role), same refusal codes, so /api/analyze and useApexStore.ts do not change. record_car_scan is
-- not touched. No device id.
--
-- What changes inside consume_scan_quota:
--   * Pro is decided by is_pro(uid) (active / in_trial / grace and not run out) instead of is_pro + pro_expires_at.
--   * Daily cap = the smaller of the cap /api/analyze passes (env USER_DAILY_SCAN_CAP / PRO_DAILY_SCAN_CAP, so the
--     env kill switch "0" still stops everyone) and the tier cap in apex_settings: scan_cap_free_daily (5),
--     scan_cap_pro_daily (20).
--   * Pro also has a calendar-month cap (UTC): scan_cap_pro_monthly (300). Every signed-in scan is counted in the
--     month (free scans too), only Pro is limited by it.
--     Refused with the EXISTING code USER_DAILY_LIMIT_EXCEEDED plus "scope": "month" and resets_at = the 1st of next
--     month: /api/analyze turns any code it does not know into 503 "Scanner busy", so a new code would break the app.
--     TODO (next /api/analyze protected window): its message says "daily scan limit of <cap> scans. Limit resets
--     tomorrow" for this case too; it should read scope / resets_at.
--   * The answer also carries scope, used_month, month_cap, remaining_month; "remaining" is what is left today
--     (for Pro: the smaller of today's and this month's), so the app can show "X scans left today".
--   * Unchanged: per-IP, guest IP, guest pool and global budget checks; a refused scan counts nowhere.
--   * TODO (scanner phase, owner 2026-12-06): do not count failed / uncertain scans. Today a scan counts when the AI
--     call is allowed, before the result is known.
-- Also new: get_my_scan_quota() for the signed-in app (read only, counts nothing): today's / this month's use, caps
-- and what is left, from the same settings. It cannot know a lower env cap set on the server.
begin;

do $$
begin
  if to_regprocedure('public.is_pro(uuid)') is null then
    raise exception 'scan_tiers stopped, nothing changed: apply 2026-12-06_entitlement_status.sql first';
  end if;
  if to_regclass('public.apex_scan_usage') is null or to_regprocedure('public.apex_rate_hit(text,integer,integer)') is null then
    raise exception 'scan_tiers stopped, nothing changed: apply 2026-11-21_cost_guards.sql first';
  end if;
end $$;

-- 1. This month's count next to today's (one row per user, as before) ------------------------------------------------
alter table public.apex_scan_usage
  add column if not exists month      date,
  add column if not exists month_used integer not null default 0;

insert into public.apex_settings (key, value) values
  ('scan_cap_free_daily', '5'), ('scan_cap_pro_daily', '20'), ('scan_cap_pro_monthly', '300')
  on conflict (key) do nothing;

-- an apex_settings number, or the default when it is missing or not a whole number >= 0
create or replace function public.apex_setting_int(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select s.value::integer from public.apex_settings s
                    where s.key = p_key and s.value ~ '^[0-9]{1,9}$'), p_default)
$$;
revoke all on function public.apex_setting_int(text, integer) from public, anon, authenticated;

-- 2. consume_scan_quota: same signature, tier limits --------------------------------------------------------------------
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
    if v_pro then
      v_cap  := least(p_pro_cap, public.apex_setting_int('scan_cap_pro_daily', 20));
      v_mcap := public.apex_setting_int('scan_cap_pro_monthly', 300);
    else
      v_cap  := least(p_free_cap, public.apex_setting_int('scan_cap_free_daily', 5));
    end if;
    if v_used >= v_cap then
      return jsonb_build_object('allowed', false, 'code', 'USER_DAILY_LIMIT_EXCEEDED', 'scope', 'day', 'used', v_used,
                                'cap', v_cap, 'is_pro', v_pro, 'resets_at', v_resets, 'remaining', 0);
    end if;
    if v_mcap is not null and v_mused >= v_mcap then
      return jsonb_build_object('allowed', false, 'code', 'USER_DAILY_LIMIT_EXCEEDED', 'scope', 'month',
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

-- 3. "X scans left today" for the app (own numbers only, counts nothing) ---------------------------------------------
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
  v_cap   integer;
  v_mcap  integer;
  v_left  integer;
begin
  if v_me is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select * into v_u from public.apex_scan_usage u where u.user_id = v_me;
  v_used  := case when v_u.day = v_today then coalesce(v_u.used, 0) else 0 end;
  v_mused := case when v_u.month = v_month then coalesce(v_u.month_used, 0) else 0 end;
  v_pro   := public.is_pro(v_me);
  v_cap   := case when v_pro then public.apex_setting_int('scan_cap_pro_daily', 20)
                  else public.apex_setting_int('scan_cap_free_daily', 5) end;
  v_mcap  := case when v_pro then public.apex_setting_int('scan_cap_pro_monthly', 300) end;
  v_left  := greatest(0, v_cap - v_used);
  if v_mcap is not null then v_left := least(v_left, greatest(0, v_mcap - v_mused)); end if;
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

commit;

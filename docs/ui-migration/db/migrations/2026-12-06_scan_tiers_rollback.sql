-- Undo 2026-12-06_scan_tiers.sql. Restores consume_scan_quota exactly as 2026-11-21_cost_guards.sql defines it
-- (caps from /api/analyze only, Pro = apex_entitlements.is_pro and pro_expires_at), drops get_my_scan_quota(),
-- apex_setting_int(), the three cap settings and the month columns. Today's counts are kept.
-- Roll this back BEFORE 2026-12-06_entitlement_status_rollback.sql.
begin;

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
  v_ip      text := nullif(left(trim(coalesce(p_client_ip, '')), 64), '');
  v_uday    date;
  v_uused   integer;
  v_pro     boolean := false;
  v_cap     integer := null;
  v_used    integer := 0;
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
    -- today's count lives in apex_scan_usage (review fix 8); the row is locked until the scan is counted
    insert into public.apex_scan_usage (user_id, day, used) values (p_user_id, v_today, 0) on conflict (user_id) do nothing;
    select u.day, u.used into v_uday, v_uused from public.apex_scan_usage u where u.user_id = p_user_id for update;
    v_used := case when v_uday = v_today then coalesce(v_uused, 0) else 0 end;
    select coalesce(e.is_pro and e.pro_expires_at > now(), false) into v_pro
      from public.apex_entitlements e where e.user_id = p_user_id;
    v_pro := coalesce(v_pro, false);
    v_cap := case when v_pro then p_pro_cap else p_free_cap end;
    if v_used >= v_cap then
      return jsonb_build_object('allowed', false, 'code', 'USER_DAILY_LIMIT_EXCEEDED', 'used', v_used, 'cap', v_cap,
                                'is_pro', v_pro, 'resets_at', v_resets);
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
         set day = v_today, used = v_used + 1, updated_at = now()
       where user_id = p_user_id;
    end if;
  exception when sqlstate 'AQ001' then
    v_code := sqlerrm;
  end;
  if v_code is not null then
    return jsonb_build_object('allowed', false, 'code', v_code, 'cap', v_cap, 'is_pro', v_pro, 'resets_at', v_resets);
  end if;

  return jsonb_build_object('allowed', true, 'used', v_used + 1, 'cap', v_cap, 'is_pro', v_pro,
                            'remaining', case when v_cap is null then null else greatest(0, v_cap - v_used - 1) end,
                            'resets_at', v_resets);
end;
$$;
revoke all on function public.consume_scan_quota(uuid, text, integer, integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_scan_quota(uuid, text, integer, integer, integer, integer, integer, integer) to service_role;

drop function if exists public.get_my_scan_quota();
drop function if exists public.apex_setting_int(text, integer);
delete from public.apex_settings where key in ('scan_cap_free_daily', 'scan_cap_pro_daily', 'scan_cap_pro_monthly');
alter table public.apex_scan_usage drop column if exists month, drop column if exists month_used;

commit;

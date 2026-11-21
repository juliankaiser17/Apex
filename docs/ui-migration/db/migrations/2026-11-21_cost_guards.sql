-- Apex: cost guards and rate limits on the server (NEXT_SESSION_PROMPT A3; OPEN_QUESTIONS B-6 / S-6; DECISIONS D24).
-- NOT APPLIED by the app or by Claude. Apply by hand in the Supabase SQL editor: docs/ui-migration/db/APPLY_cost_guards.md.
-- Undo: 2026-11-21_cost_guards_rollback.sql.
--
-- Found on the live project (read-only catalog queries, 2026-11-21):
--   * public.check_and_consume_rate_limit does NOT exist. /api/analyze calls it for its per-user / per-IP limits
--     (30 a minute, 120 an hour, 300 a day), for the guest global budget (5,000 a day) and for its idempotency key,
--     and silently falls back to a counter in the memory of one serverless instance. So every one of those limits is
--     per instance, reset on every cold start: in practice there is no limit.
--   * Nothing increments profiles.daily_scans_count, so the per-user daily cap (USER_DAILY_SCAN_CAP) never triggers.
--   * The global budget for signed-in users (GLOBAL_DAILY_SCAN_BUDGET, default 500) is also an in-memory counter per
--     instance.
--   * profiles has an UPDATE policy "own row" with no column limit and no trigger: a signed-in user can write their
--     own xp, level, coins, total_spots, daily_scans_count (so reset their own scan cap) and any column added later
--     (Apex Pro's is_pro). The store's comment mentions a "protect_profile_stats_trigger"; it does not exist live.
--   * No limits on posts, comments, messages, follows, friend requests, reports or uploads.
--
-- What this file adds (additive only; no drops, renames or type / default changes; one transaction):
--   1. apex_rate_counters: fixed-window counters (no grants to anon / authenticated; RLS on, no policies).
--   2. check_and_consume_rate_limit(p_identifier, p_max_requests, p_window_seconds): the function /api/analyze already
--      calls. Service role only. Once it exists, the analyze limits above become real across instances WITHOUT any
--      code change or deploy (they apply to every caller of /api/analyze from the moment this commits).
--   3. consume_scan_quota(p_user_id, p_client_ip, p_free_cap, p_pro_cap, p_global_cap, p_guest_ip_cap,
--      p_guest_pool_cap, p_ip_cap): one atomic call per scan (UTC day). Signed in: the per-user daily cap (Pro cap when
--      profiles.is_pro is true and pro_expires_at is in the future, read through to_jsonb so this works before the
--      Apex Pro columns exist). Guest (no user): a per-IP daily cap and a guest pool inside the global budget, so a
--      capped user who drops the sign-in token gets only the small guest allowance and guests can never drain the
--      budget signed-in users need; a guest with no IP is refused. Every scan: a per-IP daily cap across accounts and
--      the global daily budget. All counters move together or not at all (savepoint), so a refused scan counts
--      nowhere. Service role only. Used by /api/analyze only after protected-change window 2
--      (proposals/PROTECTED_WINDOW_2.md). DECISIONS D24, D26 (review fix 2).
--   4. apex_profile_guard: BEFORE INSERT OR UPDATE on profiles. For calls made directly by anon / authenticated
--      (the app through PostgREST), every column except the ones the app edits (username, display_name, avatar_url,
--      city, country, allow_hunts, default_privacy_level, updated_at) keeps its stored value on UPDATE and gets its
--      column default (start stats for xp / level / coins) on INSERT, also for columns added later (review fix 7).
--      A restrictive policy stops the app from deleting its own profile row (delete + re-insert reset the stats).
--      The profile photo must be empty or a file in our bucket under the user's own folder, for every writer except
--      the service role, so also for the sign-up trigger (review fix 8).
--   3a. apex_scan_usage (today's scan count) and apex_entitlements (Apex Pro, own-row read, webhook writes) keep
--      private per-user values out of profiles, which everyone can read; apex_pro_active() answers only "Pro now"
--      for badges (review fix 8). Security-definer functions (record_car_scan, set_location_sharing,
--      claim_mission_reward, consume_scan_quota, the Apex Pro webhook writes) and the service role are not limited.
--      Silent on purpose (no error): old app versions keep working; a forbidden value just does not stick.
--   5. Per-user (and, where the client IP is visible, per-IP) limits on writes, as BEFORE INSERT triggers that raise
--      SQLSTATE 'PT429' (PostgREST answers HTTP 429): posts, post_comments, messages, follows, friend_requests,
--      reports, garage (cards; plus a limit on photo changes, review fix 3). A refused write rolls back, so it does
--      not count.
--   6. Uploads to the social-media bucket (review fix 6): per user 60 files an hour, 120 a day, 10 videos a day and
--      200 MB a day; a photo is at most 2 MB, a video 50 MB (a photo is 2 files: the photo and its thumbnail). Type =
--      the declared MIME type Storage records, never the file name. Counted atomically by a trigger on
--      storage.objects (it fires on Storage's superuser write); a RESTRICTIVE policy refuses early when the declared
--      size / type or the current counters are already over.
--   7. apex_orphan_media_report(): REPORT ONLY (OPEN_QUESTIONS OQ-19 a). Lists social-media files older than 24 h
--      that no post / post_media row points to. Deletes nothing. Service role / SQL editor only.
--   8. A daily pg_cron job that removes counter windows older than 2 days (counters only; no user data). Skipped if
--      pg_cron is not installed (it is: the location-sharing job uses it).
--
-- Limits (DECISIONS D24; change them by editing the numbers in apex_write_limits() and re-running that function):
--   posts 10 / hour, 30 / day (IP 60 / day) · comments 20 / 10 min, 200 / day (IP 400 / day)
--   messages 30 / min, 500 / day (IP 1,000 / day) · follows 60 / hour, 300 / day (IP 600 / day)
--   friend requests 30 / hour, 100 / day (IP 200 / day) · reports 20 / day (IP 40 / day)
--
-- Client IP (review fix 11): per-IP limits use only the header named in apex_settings.client_ip_source, 'none' until
-- the owner's self-test (apex_ip_selftest, APPLY_cost_guards.md "Client IP"); until then they are skipped and the
-- per-user limits still apply. The first X-Forwarded-For entry is never trusted by default: it is client-supplied
-- whenever a proxy appends to the header.

begin;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Counters
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.apex_rate_counters (
  bucket       text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (bucket, window_start)
);
alter table public.apex_rate_counters enable row level security;
revoke all on public.apex_rate_counters from anon, authenticated;

-- Internal: counts one hit in a fixed window and says whether it is still within p_max. Not callable by the app.
create or replace function public.apex_rate_hit(p_bucket text, p_max integer, p_window_seconds integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.apex_rate_counters as c (bucket, window_start, hits)
  values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = c.hits + 1
  returning c.hits into v_hits;
  return v_hits;
end;
$$;
revoke all on function public.apex_rate_hit(text, integer, integer) from public, anon, authenticated;

-- Owner-only settings (review fix 11). Nobody can read or change them through the API.
create table if not exists public.apex_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
alter table public.apex_settings enable row level security;
revoke all on public.apex_settings from anon, authenticated;
-- Which request header holds the real client IP. 'none' until the owner's self-test (APPLY_cost_guards.md, "Client
-- IP") shows which header a client cannot fake: the first X-Forwarded-For entry is whatever the client sent whenever
-- a proxy in front appends rather than replaces it. With 'none', per-IP limits are skipped; per-user limits apply.
insert into public.apex_settings (key, value) values ('client_ip_source', 'none') on conflict (key) do nothing;

-- The client IP from the configured header only ('cf-connecting-ip' | 'x-real-ip' | 'xff-last' | 'xff-first' |
-- 'none'), or null. Only something shaped like an IP address is returned.
create or replace function public.apex_client_ip()
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_source  text;
  v_headers json;
  v_xff     text[];
  v_ip      text;
begin
  select s.value into v_source from public.apex_settings s where s.key = 'client_ip_source';
  if v_source is null or v_source = 'none' then
    return null;
  end if;
  v_headers := nullif(current_setting('request.headers', true), '')::json;
  if v_headers is null then
    return null;
  end if;
  if v_source in ('xff-first', 'xff-last') then
    v_xff := string_to_array(coalesce(v_headers ->> 'x-forwarded-for', ''), ',');
    v_ip := case when v_source = 'xff-first' then v_xff[1] else v_xff[array_length(v_xff, 1)] end;
  elsif v_source in ('cf-connecting-ip', 'x-real-ip') then
    v_ip := v_headers ->> v_source;
  end if;
  v_ip := nullif(trim(coalesce(v_ip, '')), '');
  if v_ip is null or v_ip !~ '^[0-9A-Fa-f:.]{2,45}$' then
    return null;
  end if;
  return v_ip;
exception when others then
  return null;                         -- malformed headers: no IP, per-user limits still apply
end;
$$;
revoke all on function public.apex_client_ip() from public, anon, authenticated;

-- Self-test for the owner (callable by anyone, answers only about the caller's own request): which IP each candidate
-- header carries, and which one the server uses now. Run it twice from your own computer, once with a fake
-- X-Forwarded-For header; the right header is the one that shows your real IP both times (APPLY_cost_guards.md).
create or replace function public.apex_ip_selftest()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_headers json;
  v_xff     text[];
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  v_xff := string_to_array(coalesce(v_headers ->> 'x-forwarded-for', ''), ',');
  return jsonb_build_object(
    'cf-connecting-ip', v_headers ->> 'cf-connecting-ip',
    'x-real-ip', v_headers ->> 'x-real-ip',
    'xff-first', nullif(trim(coalesce(v_xff[1], '')), ''),
    'xff-last', nullif(trim(coalesce(v_xff[array_length(v_xff, 1)], '')), ''),
    'configured_source', (select s.value from public.apex_settings s where s.key = 'client_ip_source'),
    'used_now', public.apex_client_ip());
end;
$$;
revoke all on function public.apex_ip_selftest() from public;
grant execute on function public.apex_ip_selftest() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The function /api/analyze already calls (per-user / per-IP tiers, guest global budget, idempotency key)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.check_and_consume_rate_limit(p_identifier text, p_max_requests integer, p_window_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hits integer;
  v_window integer := greatest(1, coalesce(p_window_seconds, 60));
  v_reset integer;
begin
  if p_identifier is null or length(p_identifier) = 0 or length(p_identifier) > 300 or p_max_requests is null or p_max_requests < 0 then
    return jsonb_build_object('allowed', false, 'remaining', 0, 'reset_seconds', v_window);
  end if;
  v_hits := public.apex_rate_hit('rl:' || p_identifier, p_max_requests, v_window);
  v_reset := greatest(1, v_window - (floor(extract(epoch from now()))::bigint % v_window)::integer);
  return jsonb_build_object('allowed', v_hits <= p_max_requests,
                            'remaining', greatest(0, p_max_requests - v_hits),
                            'reset_seconds', v_reset);
end;
$$;
revoke all on function public.check_and_consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_and_consume_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 3a. Private per-user rows (review fix 8): kept out of profiles, which everyone can read in full
-- ---------------------------------------------------------------------------------------------------------------
-- Today's scan count. Nobody reads it through the API (no grants, RLS on, no policies); only consume_scan_quota.
-- (profiles.daily_scans_count / daily_scans_reset_at stay where they are, no longer written: additive only.)
create table if not exists public.apex_scan_usage (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  day        date not null,
  used       integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.apex_scan_usage enable row level security;
revoke all on public.apex_scan_usage from anon, authenticated;

-- Apex Pro (Part C): written only by the RevenueCat webhook (service role). A user can read their own row; nobody
-- else can see whether, or until when, someone pays. Badges use apex_pro_active(), which says only "Pro now".
create table if not exists public.apex_entitlements (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  is_pro         boolean not null default false,
  pro_expires_at timestamptz,
  product_id     text,
  store          text,
  environment    text,
  updated_at     timestamptz not null default now()
);
alter table public.apex_entitlements enable row level security;
revoke all on public.apex_entitlements from anon, authenticated;
grant select on public.apex_entitlements to authenticated;
drop policy if exists "apex_own_entitlement_read" on public.apex_entitlements;
create policy "apex_own_entitlement_read" on public.apex_entitlements
  for select to authenticated
  using (auth.uid() = user_id);

-- Which of these users are Pro right now (for badges). Nothing else: no expiry, no product. At most 500 ids a call.
create or replace function public.apex_pro_active(p_user_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.user_id
    from public.apex_entitlements e
   where e.user_id = any (p_user_ids[1:500])
     and e.is_pro
     and e.pro_expires_at > now()
$$;
revoke all on function public.apex_pro_active(uuid[]) from public;
grant execute on function public.apex_pro_active(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Scan quota, one atomic call per scan (UTC day): per user, per guest IP, guest pool, per IP, global budget
-- ---------------------------------------------------------------------------------------------------------------
-- Codes (allowed = false): PROFILE_NOT_FOUND, USER_DAILY_LIMIT_EXCEEDED, CLIENT_IP_UNKNOWN (guest without an IP),
-- GUEST_DAILY_LIMIT_EXCEEDED (this IP's guest scans), GUEST_BUDGET_EXHAUSTED (all guest scans today),
-- IP_DAILY_LIMIT_EXCEEDED (all scans from this IP today, any account), GLOBAL_BUDGET_EXHAUSTED.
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

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Profile guard: the app may edit only its own profile fields; stats, counters and Pro status are server-only
-- ---------------------------------------------------------------------------------------------------------------
-- Review fix 8: a profile photo is empty or a file in our social-media bucket under the user's own folder. Any other
-- link would make every viewer's phone load it from someone else's server (their IP address = rough area, and the
-- time they looked). The project address is public (it is in the app). Change it here if the project ever moves.
create or replace function public.apex_avatar_allowed(p_url text, p_user_id uuid)
returns boolean
language sql
immutable
as $$
  select p_url is null or p_url = ''
      or (p_user_id is not null
          and length(p_url) <= 400
          and position('..' in p_url) = 0
          and p_url !~ '[[:space:]?#]'
          and strpos(p_url, chr(92)) = 0
          and starts_with(p_url, 'https://nxrtnexhyieiszgglhbn.supabase.co/storage/v1/object/public/social-media/' || p_user_id::text || '/'))
$$;

create or replace function public.apex_profile_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_editable constant text[] := array['username', 'display_name', 'avatar_url', 'city', 'country',
                                      'allow_hunts', 'default_privacy_level', 'updated_at'];
  v_new   jsonb;
  v_keep  jsonb;
  v_reset jsonb := '{}'::jsonb;
  v_val   jsonb;
  v_col   record;
begin
  -- Profile photo (review fix 8), for every writer except the service role: also the sign-up trigger
  -- (handle_new_user copies sign-up metadata, a Google picture, or an Unsplash default) and the SQL editor. A refused
  -- photo stays as it was (update) or is left empty (insert); an unchanged value always passes, so old rows keep
  -- working until the user picks a new photo.
  if current_user <> 'service_role' then
    if tg_op = 'INSERT' then
      if not public.apex_avatar_allowed(new.avatar_url, new.id) then
        new.avatar_url := null;
      end if;
    elsif new.avatar_url is distinct from old.avatar_url and not public.apex_avatar_allowed(new.avatar_url, new.id) then
      new.avatar_url := old.avatar_url;
    end if;
  end if;

  -- Only direct calls from the app (PostgREST roles) are limited. Security-definer functions run as their owner and
  -- the service role is its own role, so neither is affected.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    v_new := to_jsonb(new);
    -- every column the app may not edit takes its stored value
    v_keep := to_jsonb(old) - v_editable;
    new := jsonb_populate_record(new, v_keep);
    -- the id never changes through the app
    new.id := old.id;
    return new;
  end if;

  -- INSERT by the app (its own row, when the sign-up trigger did not create one), review fix 7: an allowlist like the
  -- update above. Every column the app may not edit gets its column default (read from the catalog, so a column
  -- added later, e.g. a teen or referral flag, is safe without changing this function), or null without a default.
  -- The start stats match the sign-up trigger (handle_new_user: level 1, xp 0, 50 coins).
  for v_col in
    select a.attname::text as name, pg_get_expr(d.adbin, d.adrelid) as def
      from pg_attribute a
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = 'public.profiles'::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
       and a.attname::text <> 'id' and a.attname::text <> all (v_editable)
  loop
    v_val := null;
    if v_col.def is not null then
      execute format('select to_jsonb(%s)', v_col.def) into v_val;
    end if;
    v_reset := v_reset || jsonb_build_object(v_col.name, v_val);
  end loop;
  new := jsonb_populate_record(new, v_reset || jsonb_build_object(
    'xp', 0, 'level', 1, 'coins', 50, 'streak_days', 0, 'total_spots', 0, 'rarest_find', 'None'));
  return new;
end;
$$;

drop trigger if exists aa_apex_profile_guard on public.profiles;
create trigger aa_apex_profile_guard
  before insert or update on public.profiles
  for each row execute function public.apex_profile_guard();

-- Review fix 7: the app cannot delete its own profile row any more (a delete + re-insert reset the stats and the
-- scan counter). Account deletion keeps working: delete_user_account() is security definer (the table owner is not
-- bound by RLS) and /api/account/delete uses the service role. The store's direct-delete fallback runs only when
-- that RPC call throws.
drop policy if exists "apex_no_self_delete" on public.profiles;
create policy "apex_no_self_delete" on public.profiles
  as restrictive for delete to anon, authenticated
  using (false);

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Write limits (per user; per IP when PostgREST reports it)
-- ---------------------------------------------------------------------------------------------------------------
-- One place for the numbers: limit key (the table name, or the trigger's argument) -> list of
-- [window seconds, max per user, max per IP (0 = none)].
-- garage (review fix 3): card inserts, also the ones record_car_scan makes for the caller and the store's sync
-- upserts (each proposed row counts); garage_photo: changes of a card's photo. Far above a real day (the scan cap
-- is 10 / 30 a day), low enough that nobody can fill the database with 1 MB photos.
create or replace function public.apex_write_limits(p_table text)
returns integer[]
language sql
immutable
as $$
  select case p_table
    when 'posts'           then array[[3600, 10, 0], [86400, 30, 60]]
    when 'post_comments'   then array[[600, 20, 0], [86400, 200, 400]]
    when 'messages'        then array[[60, 30, 0], [86400, 500, 1000]]
    when 'follows'         then array[[3600, 60, 0], [86400, 300, 600]]
    when 'friend_requests' then array[[3600, 30, 0], [86400, 100, 200]]
    when 'reports'         then array[[86400, 20, 40]]
    when 'garage'          then array[[3600, 60, 0], [86400, 300, 0]]
    when 'garage_photo'    then array[[86400, 60, 0]]
    else null
  end
$$;

create or replace function public.apex_write_rate_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_key    text := coalesce(tg_argv[0], tg_table_name);
  v_limits integer[] := public.apex_write_limits(v_key);
  v_user   text := coalesce(auth.uid()::text, '');
  v_ip     text := public.apex_client_ip();
  i        integer;
begin
  -- Only direct app writes (anon / authenticated) are limited; server functions and the service role are not.
  -- (security definer: current_user is the owner here, so the caller's role is read from the request.)
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') not in ('anon', 'authenticated') then
    return new;
  end if;
  if v_limits is null then
    return new;
  end if;
  for i in 1 .. array_length(v_limits, 1) loop
    if v_user <> '' and public.apex_rate_hit(format('w:%s:u:%s:%s', v_key, v_user, v_limits[i][1]), v_limits[i][2], v_limits[i][1]) > v_limits[i][2] then
      raise exception using errcode = 'PT429', message = 'rate_limited',
        detail = format('Too many %s. Try again later.', replace(v_key, '_', ' '));
    end if;
    if v_ip is not null and v_limits[i][3] > 0
       and public.apex_rate_hit(format('w:%s:ip:%s:%s', v_key, v_ip, v_limits[i][1]), v_limits[i][3], v_limits[i][1]) > v_limits[i][3] then
      raise exception using errcode = 'PT429', message = 'rate_limited',
        detail = format('Too many %s from this network. Try again later.', replace(v_key, '_', ' '));
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.apex_write_rate_guard() from public, anon, authenticated;

drop trigger if exists aa_apex_write_rate on public.posts;
create trigger aa_apex_write_rate before insert on public.posts for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate on public.post_comments;
create trigger aa_apex_write_rate before insert on public.post_comments for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate on public.messages;
create trigger aa_apex_write_rate before insert on public.messages for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate on public.follows;
create trigger aa_apex_write_rate before insert on public.follows for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate on public.friend_requests;
create trigger aa_apex_write_rate before insert on public.friend_requests for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate on public.reports;
create trigger aa_apex_write_rate before insert on public.reports for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate on public.garage;
create trigger aa_apex_write_rate before insert on public.garage for each row execute function public.apex_write_rate_guard();
drop trigger if exists aa_apex_write_rate_photo on public.garage;
create trigger aa_apex_write_rate_photo before update of image_url on public.garage
  for each row when (old.image_url is distinct from new.image_url)
  execute function public.apex_write_rate_guard('garage_photo');

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Upload limits for the social-media bucket (review fix 6, DECISIONS D26): by size and declared type, atomic
-- ---------------------------------------------------------------------------------------------------------------
-- How Supabase Storage writes (its source, src/storage/uploader.ts): first a caller-role RLS probe (an insert that is
-- rolled back, carrying the declared type and length), then the upload, then the real objects row written AS
-- SUPERUSER with the stored file's size and type; if that write fails, Storage deletes the uploaded file. So:
--   * the authoritative limit is a TRIGGER on storage.objects (it fires on the superuser write too). It raises
--     per-user day / hour counters in apex_rate_counters; the counter row stays locked until the transaction ends,
--     so parallel uploads are counted one after another (no count-then-insert race). Probe rows roll back, so only
--     real uploads count; a refused upload counts nowhere;
--   * the RESTRICTIVE policy is only an early check on the declared type / length and the current counters, so an
--     upload that is obviously over the limit is refused before its bytes are sent.
-- Type = the declared MIME type Storage records (the database never sees file contents, so it cannot sniff them).
-- That is enough for the bill: anything declared as an image is capped at 2 MB, so a video named or labelled as a
-- photo cannot get past the video limits. An overwrite through upsert counts as a new upload (twice: insert try and
-- update); the app never overwrites (upsert: false). One place for the numbers:
create or replace function public.apex_upload_limits()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'files_hour', 60,                  -- a photo is 2 files (photo + thumbnail)
    'files_day', 120,
    'videos_day', 10,
    'kb_day', 200 * 1024,              -- 200 MB of uploads a day per user
    'image_max_bytes', 2 * 1024 * 1024, -- the app sends photos of at most ~300 KB
    'video_max_bytes', 50 * 1024 * 1024)
$$;

-- Adds p_amount to a fixed-window counter and returns the new total (the row is locked until commit).
create or replace function public.apex_rate_add(p_bucket text, p_amount integer, p_window_seconds integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits  integer;
begin
  insert into public.apex_rate_counters as c (bucket, window_start, hits)
  values (p_bucket, v_start, p_amount)
  on conflict (bucket, window_start) do update set hits = c.hits + p_amount
  returning c.hits into v_hits;
  return v_hits;
end;
$$;
revoke all on function public.apex_rate_add(text, integer, integer) from public, anon, authenticated;

-- Reads a counter of the current window without changing it.
create or replace function public.apex_rate_peek(p_bucket text, p_window_seconds integer)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select c.hits from public.apex_rate_counters c
                    where c.bucket = p_bucket
                      and c.window_start = to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)), 0)
$$;
revoke all on function public.apex_rate_peek(text, integer) from public, anon, authenticated;

-- The authoritative check, on every write of a social-media object that has an owner.
create or replace function public.apex_storage_upload_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  l      jsonb := public.apex_upload_limits();
  v_uid  text := coalesce(new.owner_id, new.owner::text);
  v_type text := lower(coalesce(new.metadata ->> 'mimetype', ''));
  v_size bigint := coalesce(nullif(new.metadata ->> 'size', '')::bigint, nullif(new.metadata ->> 'contentLength', '')::bigint);
  v_kind text;
begin
  if new.bucket_id is distinct from 'social-media' or v_uid is null then
    return new;                        -- other buckets; server-side files without an owner
  end if;
  if tg_op = 'UPDATE' and new.version is not distinct from old.version
     and (new.metadata ->> 'size') is not distinct from (old.metadata ->> 'size') then
    return new;                        -- not new content (metadata or access-time update)
  end if;
  v_kind := case when v_type like 'image/%' then 'image' when v_type like 'video/%' then 'video'
                 when v_type = '' then 'unknown' else 'other' end;
  if v_kind = 'other' then
    raise exception using errcode = 'PT415', message = 'file_type_not_allowed', detail = 'Only photos and videos can be uploaded.';
  end if;
  if v_size is not null and ((v_kind = 'image' and v_size > (l ->> 'image_max_bytes')::bigint)
                          or (v_kind = 'video' and v_size > (l ->> 'video_max_bytes')::bigint)) then
    raise exception using errcode = 'PT413', message = 'file_too_large', detail = 'This file is too large to upload.';
  end if;
  if public.apex_rate_add('up:fh:' || v_uid, 1, 3600) > (l ->> 'files_hour')::integer
     or public.apex_rate_add('up:fd:' || v_uid, 1, 86400) > (l ->> 'files_day')::integer then
    raise exception using errcode = 'PT429', message = 'upload_limit', detail = 'Too many uploads. Try again later.';
  end if;
  if v_kind = 'video' and public.apex_rate_add('up:vd:' || v_uid, 1, 86400) > (l ->> 'videos_day')::integer then
    raise exception using errcode = 'PT429', message = 'upload_limit', detail = 'Daily video limit reached. Try again tomorrow.';
  end if;
  if v_size is not null
     and public.apex_rate_add('up:kb:' || v_uid, ceil(v_size / 1024.0)::integer, 86400) > (l ->> 'kb_day')::integer then
    raise exception using errcode = 'PT429', message = 'upload_limit', detail = 'Daily upload size reached. Try again tomorrow.';
  end if;
  return new;
end;
$$;
revoke all on function public.apex_storage_upload_guard() from public, anon, authenticated;

drop trigger if exists aa_apex_upload_guard on storage.objects;
create trigger aa_apex_upload_guard
  before insert or update on storage.objects
  for each row execute function public.apex_storage_upload_guard();

-- The early check (policy; runs as the caller during Storage's probe, before the bytes are sent).
create or replace function public.apex_upload_allowed(p_bucket text, p_name text, p_metadata jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  l      jsonb := public.apex_upload_limits();
  v_uid  text := auth.uid()::text;
  v_type text := lower(coalesce(p_metadata ->> 'mimetype', ''));
  v_size bigint := coalesce(nullif(p_metadata ->> 'contentLength', '')::bigint, nullif(p_metadata ->> 'size', '')::bigint);
begin
  if p_bucket is distinct from 'social-media' then
    return true;
  end if;
  if v_uid is null then
    return false;
  end if;
  if v_type <> '' and v_type not like 'image/%' and v_type not like 'video/%' then
    return false;
  end if;
  if v_size is not null and ((v_type like 'image/%' and v_size > (l ->> 'image_max_bytes')::bigint)
                          or (v_type like 'video/%' and v_size > (l ->> 'video_max_bytes')::bigint)) then
    return false;
  end if;
  if public.apex_rate_peek('up:fh:' || v_uid, 3600) >= (l ->> 'files_hour')::integer
     or public.apex_rate_peek('up:fd:' || v_uid, 86400) >= (l ->> 'files_day')::integer then
    return false;
  end if;
  if v_type like 'video/%' and public.apex_rate_peek('up:vd:' || v_uid, 86400) >= (l ->> 'videos_day')::integer then
    return false;
  end if;
  if public.apex_rate_peek('up:kb:' || v_uid, 86400) + coalesce(ceil(v_size / 1024.0)::integer, 0) > (l ->> 'kb_day')::integer then
    return false;
  end if;
  return true;
end;
$$;
revoke all on function public.apex_upload_allowed(text, text, jsonb) from public, anon;
grant execute on function public.apex_upload_allowed(text, text, jsonb) to authenticated;

drop policy if exists "apex_upload_limits" on storage.objects;
-- The first draft of this (never applied) file had a two-argument version counting files by name; gone.
drop function if exists public.apex_upload_allowed(text, text);
create policy "apex_upload_limits" on storage.objects
  as restrictive for insert to authenticated
  with check (public.apex_upload_allowed(bucket_id, name, metadata));

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Orphan media report (report only; deletes nothing)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.apex_orphan_media_report()
returns table (name text, size_bytes bigint, created_at timestamptz)
language sql
stable
security definer
set search_path = public, storage, pg_temp
as $$
  with refs as (
    select media_url as url from public.posts where media_url is not null
    union select thumbnail_url from public.posts where thumbnail_url is not null
    union select media_url from public.post_media where media_url is not null
    union select thumbnail_url from public.post_media where thumbnail_url is not null
  )
  select o.name, coalesce((o.metadata ->> 'size')::bigint, 0), o.created_at
    from storage.objects o
   where o.bucket_id = 'social-media'
     and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from refs r where r.url like '%/social-media/' || o.name)
   order by o.created_at
$$;
revoke all on function public.apex_orphan_media_report() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. Prune old counter windows daily (counters only)
-- ---------------------------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('apex_rate_counters_prune', '17 3 * * *',
      $job$delete from public.apex_rate_counters where window_start < now() - interval '2 days'$job$);
  end if;
end;
$$;

commit;

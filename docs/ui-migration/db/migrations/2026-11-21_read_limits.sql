-- Apex: read / egress controls for the REST API (review fix 10, DECISIONS D26). NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_read_limits.md. Undo: 2026-11-21_read_limits_rollback.sql.
-- Needs 2026-11-21_cost_guards.sql first (apex_client_ip).
--
-- Why there is no request counter here: PostgREST runs every GET (every read) in a READ ONLY transaction, and its
-- pre-request hook runs inside that transaction, so a hook cannot write a counter row on reads (tested offline:
-- "cannot execute INSERT in a read-only transaction"). Write requests are already limited by the A3 triggers.
-- What this file adds instead, all read-only, so it works on every request:
--   1. apex_read_controls: one owner-only row of switches (nobody can read or change it through the API):
--        anon_reads     true / false: false pauses every signed-out REST request (emergency: an egress attack
--                       pulling card photos without an account). Signed-in users are not affected.
--        blocked_users  account ids refused on every REST request (an abusive account found in the logs).
--        blocked_ips    client IPs refused on every REST request (only once the client IP header is trusted,
--                       review fix 11; until then apex_client_ip() returns nothing and this list does nothing).
--   2. apex_pre_request(): reads the row and refuses a request that matches (HTTP 403 for a blocked account or
--      network, 503 while signed-out reads are paused). If anything inside it fails, it lets the request through:
--      the guard itself must never take the API down. Service-role and server-function calls are never refused.
--      Switched on separately (APPLY_read_limits.md step 2), so you can apply this file first and test it.
-- Not covered (Supabase's docs: the hook does not run for Storage or Realtime): downloads of public bucket files.
-- The structural cut of database egress is moving card photos out of garage.image_url into storage (protected
-- store; SECURITY_AUDIT L0, a later protected window). Billing guards (spend cap, alerts) are in COSTS.md.

begin;

do $$
begin
  if to_regproc('public.apex_client_ip') is null then
    raise exception 'Apply 2026-11-21_cost_guards.sql first (apex_client_ip missing). Nothing changed.';
  end if;
end;
$$;

create table if not exists public.apex_read_controls (
  id            boolean primary key default true check (id),  -- exactly one row
  anon_reads    boolean not null default true,
  blocked_users uuid[] not null default '{}',
  blocked_ips   text[] not null default '{}',
  updated_at    timestamptz not null default now()
);
insert into public.apex_read_controls (id) values (true) on conflict (id) do nothing;
alter table public.apex_read_controls enable row level security;
revoke all on public.apex_read_controls from anon, authenticated;

create or replace function public.apex_pre_request()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  c       public.apex_read_controls;
  v_claim jsonb;
  v_role  text;
  v_uid   uuid;
  v_ip    text;
  v_block text;
begin
  begin
    v_claim := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    v_role := coalesce(v_claim ->> 'role', 'anon');
    if v_role not in ('anon', 'authenticated') then
      return;                          -- service role, server functions
    end if;
    select * into c from public.apex_read_controls where id;
    if not found then
      return;
    end if;
    v_uid := nullif(v_claim ->> 'sub', '')::uuid;
    v_ip := public.apex_client_ip();
    if v_uid is not null and v_uid = any (c.blocked_users) then
      v_block := 'account';
    elsif v_ip is not null and v_ip = any (c.blocked_ips) then
      v_block := 'network';
    elsif v_role = 'anon' and not c.anon_reads then
      v_block := 'signed_out';
    end if;
  exception when others then
    return;                            -- never block a request because this guard failed
  end;
  if v_block = 'signed_out' then
    raise exception using errcode = 'PT503', message = 'signed_out_paused',
      detail = 'Browsing without an account is paused for a moment. Sign in, or try again later.';
  elsif v_block is not null then
    raise exception using errcode = 'PT403', message = 'blocked', detail = 'This request is not allowed.';
  end if;
end;
$$;
-- PostgREST calls the hook as the request's role, so anon and authenticated must be able to run it (it returns
-- nothing and reveals nothing).
revoke all on function public.apex_pre_request() from public;
grant execute on function public.apex_pre_request() to anon, authenticated, service_role;

commit;

-- Step 2 (separate, after a test call; APPLY_read_limits.md):
--   alter role authenticator set pgrst.db_pre_request = 'public.apex_pre_request';
--   notify pgrst, 'reload config';

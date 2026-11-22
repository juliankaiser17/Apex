-- Apex: Apex Pro on the server (Part C core; APEX_NEXT_SESSION_PROMPT C0, C5 lock rule, C6; DECISIONS D28).
-- Additive only: three new tables, three new columns on apex_entitlements, one setting, two functions.
-- Needs 2026-11-21_cost_guards.sql (apex_entitlements, apex_settings, profiles). The owner applies it; Claude never does.
--
-- What it does
--   * subscription_events: every RevenueCat webhook event, once (unique on RevenueCat's event `id`, never on the store
--     transaction: a cancellation, refund or expiration can name the same transaction as the purchase it ends).
--   * apex_apply_revenuecat_event(event jsonb): the only writer of apex_entitlements. Called by the Vercel webhook with
--     the service role after it has checked the request is from RevenueCat. Atomic per call:
--       - duplicate event id                     -> nothing changes ('duplicate')
--       - app_user_id not a uuid of a profile     -> stored, no state ('unmapped_user'; anonymous RevenueCat ids)
--       - environment SANDBOX                     -> stored, no state ('ignored_sandbox'), unless the owner sets
--                                                    apex_settings.revenuecat_sandbox_grants_pro = 'true' for device
--                                                    tests (licence testers); sandbox never locks a referral or pays
--       - older than the newest applied event     -> stored, no state ('stale'; out-of-order delivery)
--       - INITIAL_PURCHASE, RENEWAL, UNCANCELLATION, SUBSCRIPTION_EXTENDED, NON_RENEWING_PURCHASE -> Pro until
--         expiration_at (no expiration -> not granted)
--       - CANCELLATION with a negative price (a refund; Play has no REFUND type) -> is_refund, Pro ends at once
--       - CANCELLATION otherwise (auto-renew off) -> Pro stays until expiration_at
--       - EXPIRATION -> Pro off
--       - BILLING_ISSUE -> Pro until the event's expiration_at (the grace period end, if any)
--       - PRODUCT_CHANGE -> stored; the new product's own RENEWAL / INITIAL_PURCHASE changes the state
--       - TRANSFER (restore on another account) -> the newest Pro state moves to transferred_to and is cleared on
--         every transferred_from account
--       - any other type -> stored only
--   * Referral lock at the first paid purchase (C5): the referral counts only if it was attributed before the user's
--     first real (non-sandbox) purchase; from then on it is locked. Each paid event snapshots the creator.
--   * creators, referrals: tables only (the webhook needs them for the lock). attach_referral() comes with creator
--     attribution (C4/C5), in its own migration.
-- Nothing here is readable or writable by the app, except a user reading their own referral row.
begin;

-- ---------- creators (C6) ----------
create table if not exists public.creators (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code = lower(btrim(code)) and length(code) between 2 and 32),
  handle        text not null,
  display_name  text,
  platform      text,
  user_id       uuid references public.profiles (id) on delete set null, -- the creator's own Apex account, if any
  active        boolean not null default true,
  revenue_share numeric(5, 4) not null default 0.40 check (revenue_share >= 0 and revenue_share <= 1),
  share_months  integer not null default 5 check (share_months >= 0),
  created_at    timestamptz not null default now()
);
alter table public.creators enable row level security;
revoke all on public.creators from anon, authenticated;

-- ---------- referrals (C6) ----------
create table if not exists public.referrals (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  creator_id    uuid references public.creators (id) on delete set null,
  source        text not null check (source in ('install_referrer', 'creator_code')),
  raw_referrer  text check (raw_referrer is null or length(raw_referrer) <= 512),
  utm_source    text check (utm_source is null or length(utm_source) <= 64),
  utm_campaign  text check (utm_campaign is null or length(utm_campaign) <= 64),
  attributed_at timestamptz not null default now(),
  locked_at     timestamptz,
  eligible      boolean -- set when locked: true only if attributed before the first real purchase
);
alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;
grant select on public.referrals to authenticated;
drop policy if exists "apex_own_referral_read" on public.referrals;
create policy "apex_own_referral_read" on public.referrals
  for select to authenticated
  using (auth.uid() = user_id);

-- ---------- subscription_events (C6) ----------
create table if not exists public.subscription_events (
  id                          bigint generated always as identity primary key,
  event_id                    text not null unique,
  user_id                     uuid references public.profiles (id) on delete set null, -- ledger stays, anonymised
  event_type                  text not null,
  product_id                  text,
  period_type                 text,
  store                       text,
  environment                 text,
  is_sandbox                  boolean not null,
  store_transaction_id        text,
  original_transaction_id     text,
  purchased_at                timestamptz,
  expiration_at               timestamptz,
  event_timestamp             timestamptz not null,
  price                       numeric,  -- RevenueCat: USD; negative for a refund
  price_in_purchased_currency numeric,
  currency                    text,
  price_usd                   numeric,
  country                     text,
  is_refund                   boolean not null default false,
  cancel_reason               text,
  creator_id                  uuid references public.creators (id) on delete set null,
  outcome                     text not null,
  raw                         jsonb not null, -- the event without subscriber_attributes and account ids
  received_at                 timestamptz not null default now()
);
create index if not exists subscription_events_user_ts on public.subscription_events (user_id, event_timestamp);
create index if not exists subscription_events_orig_tx on public.subscription_events (original_transaction_id);
alter table public.subscription_events enable row level security;
revoke all on public.subscription_events from anon, authenticated;

-- ---------- apex_entitlements: ordering columns ----------
alter table public.apex_entitlements add column if not exists last_event_at timestamptz;
alter table public.apex_entitlements add column if not exists last_event_id text;
alter table public.apex_entitlements add column if not exists original_transaction_id text;

insert into public.apex_settings (key, value) values ('revenuecat_sandbox_grants_pro', 'false')
  on conflict (key) do nothing;

-- ---------- helpers ----------
create or replace function public.apex_rc_ms(p jsonb)
returns timestamptz
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when jsonb_typeof(p) = 'number' and (p::text)::numeric > 0
              then to_timestamp((p::text)::numeric / 1000.0) end
$$;
revoke all on function public.apex_rc_ms(jsonb) from public, anon, authenticated;

-- A RevenueCat app user id is an Apex account only when it is the uuid of an existing profile.
create or replace function public.apex_rc_user(p text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare v uuid;
begin
  if p is null or p !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  select id into v from public.profiles where id = p::uuid;
  return v;
end
$$;
revoke all on function public.apex_rc_user(text) from public, anon, authenticated;

-- ---------- the webhook's one entry point ----------
create or replace function public.apex_apply_revenuecat_event(p_event jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  e            jsonb := p_event;
  v_event_id   text := nullif(btrim(coalesce(p_event ->> 'id', '')), '');
  v_type       text := upper(btrim(coalesce(p_event ->> 'type', '')));
  v_env        text := upper(coalesce(nullif(btrim(p_event ->> 'environment'), ''), 'PRODUCTION'));
  v_sandbox    boolean;
  v_sandbox_ok boolean;
  v_ts         timestamptz;
  v_purchased  timestamptz;
  v_expires    timestamptz;
  v_price      numeric;
  v_refund     boolean := false;
  v_user       uuid;
  v_ents       jsonb := p_event -> 'entitlement_ids';
  v_outcome    text;
  v_creator    uuid;
  v_first      timestamptz;
  v_row        public.apex_entitlements%rowtype;
  v_best       public.apex_entitlements%rowtype;
  v_from       uuid;
  v_to         uuid;
  v_id         text;
  v_paid       boolean;
begin
  if v_event_id is null or v_type = '' or jsonb_typeof(e) <> 'object' then
    raise exception 'apex: event without id or type' using errcode = '22023';
  end if;
  if length(v_event_id) > 128 or length(v_type) > 64 then
    raise exception 'apex: event id or type too long' using errcode = '22023';
  end if;

  v_sandbox := v_env = 'SANDBOX';
  select coalesce(lower(s.value) = 'true', false) into v_sandbox_ok
    from public.apex_settings s where s.key = 'revenuecat_sandbox_grants_pro';
  v_sandbox_ok := coalesce(v_sandbox_ok, false);
  v_ts        := coalesce(public.apex_rc_ms(e -> 'event_timestamp_ms'), now());
  v_purchased := public.apex_rc_ms(e -> 'purchased_at_ms');
  v_expires   := public.apex_rc_ms(e -> 'expiration_at_ms');
  v_price     := case when jsonb_typeof(e -> 'price') = 'number' then (e ->> 'price')::numeric end;
  v_refund    := v_type = 'CANCELLATION' and coalesce(v_price, 0) < 0;
  v_user      := public.apex_rc_user(e ->> 'app_user_id');
  if v_user is null and v_type <> 'TRANSFER' then
    v_user := public.apex_rc_user(e ->> 'original_app_user_id');
  end if;

  -- 1. store once (idempotent on RevenueCat's event id)
  insert into public.subscription_events (
    event_id, user_id, event_type, product_id, period_type, store, environment, is_sandbox, store_transaction_id,
    original_transaction_id, purchased_at, expiration_at, event_timestamp, price, price_in_purchased_currency,
    currency, price_usd, country, is_refund, cancel_reason, outcome, raw)
  values (
    v_event_id, v_user, v_type, e ->> 'product_id', e ->> 'period_type', e ->> 'store', v_env, v_sandbox,
    e ->> 'transaction_id', e ->> 'original_transaction_id', v_purchased, v_expires, v_ts, v_price,
    case when jsonb_typeof(e -> 'price_in_purchased_currency') = 'number' then (e ->> 'price_in_purchased_currency')::numeric end,
    e ->> 'currency', v_price, e ->> 'country_code', v_refund, e ->> 'cancel_reason', 'pending',
    -- no account ids in raw: user_id (set null when the account is deleted) is the only link to a person
    e - 'subscriber_attributes' - 'app_user_id' - 'original_app_user_id' - 'aliases' - 'transferred_from'
      - 'transferred_to')
  on conflict (event_id) do nothing;
  if not found then
    return jsonb_build_object('status', 'duplicate');
  end if;

  -- 2. events that never change Pro
  if v_sandbox and not v_sandbox_ok then
    v_outcome := 'ignored_sandbox';
  elsif v_type <> 'TRANSFER' and v_user is null then
    v_outcome := 'unmapped_user';
  elsif v_type <> 'TRANSFER' and jsonb_typeof(v_ents) = 'array' and jsonb_array_length(v_ents) > 0
        and not (v_ents ? 'pro') then
    v_outcome := 'not_pro';
  elsif v_type not in ('INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED',
                       'NON_RENEWING_PURCHASE', 'CANCELLATION', 'EXPIRATION', 'BILLING_ISSUE', 'TRANSFER') then
    v_outcome := 'stored_only';
  end if;

  -- 3. TRANSFER: move the newest Pro state from every mapped old account to the new one
  if v_outcome is null and v_type = 'TRANSFER' then
    if jsonb_typeof(e -> 'transferred_to') = 'array' then
      for v_id in select jsonb_array_elements_text(e -> 'transferred_to') loop
        v_to := coalesce(v_to, public.apex_rc_user(v_id));
      end loop;
    end if;
    v_to := coalesce(v_to, public.apex_rc_user(e ->> 'app_user_id')); -- RevenueCat sends TRANSFER to the new account
    v_best.is_pro := false;
    if jsonb_typeof(e -> 'transferred_from') = 'array' then
      for v_id in select jsonb_array_elements_text(e -> 'transferred_from') loop
        v_from := public.apex_rc_user(v_id);
        continue when v_from is null or v_from = v_to;
        select * into v_row from public.apex_entitlements where user_id = v_from for update;
        continue when not found;
        if v_row.is_pro and coalesce(v_row.pro_expires_at, '-infinity') > coalesce(v_best.pro_expires_at, '-infinity') then
          v_best := v_row;
        end if;
        update public.apex_entitlements
           set is_pro = false, pro_expires_at = least(coalesce(pro_expires_at, v_ts), v_ts),
               last_event_at = greatest(coalesce(last_event_at, v_ts), v_ts), last_event_id = v_event_id,
               updated_at = now()
         where user_id = v_from;
      end loop;
    end if;
    if v_to is null then
      v_outcome := 'transfer_no_target';
    else
      insert into public.apex_entitlements (user_id, is_pro) values (v_to, false) on conflict (user_id) do nothing;
      if v_best.is_pro then
        update public.apex_entitlements
           set is_pro = true, pro_expires_at = v_best.pro_expires_at, product_id = v_best.product_id,
               store = v_best.store, environment = v_best.environment,
               original_transaction_id = v_best.original_transaction_id,
               last_event_at = greatest(coalesce(last_event_at, v_ts), v_ts), last_event_id = v_event_id,
               updated_at = now()
         where user_id = v_to;
      end if;
      update public.subscription_events set user_id = v_to where event_id = v_event_id;
      v_outcome := case when v_best.is_pro then 'transferred' else 'transfer_nothing_active' end;
    end if;
  end if;

  -- 4. one account's state, newest event wins
  if v_outcome is null then
    insert into public.apex_entitlements (user_id, is_pro) values (v_user, false) on conflict (user_id) do nothing;
    select * into v_row from public.apex_entitlements where user_id = v_user for update;
    if v_row.last_event_at is not null and v_ts < v_row.last_event_at then
      v_outcome := 'stale';
    else
      if v_type in ('INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED', 'NON_RENEWING_PURCHASE') then
        if v_expires is null then
          v_outcome := 'no_expiration';
        else
          v_row.is_pro := true;
          v_row.pro_expires_at := v_expires;
          v_outcome := 'applied';
        end if;
      elsif v_type = 'CANCELLATION' and v_refund then
        v_row.is_pro := false;
        v_row.pro_expires_at := v_ts;
        v_outcome := 'refund';
      elsif v_type = 'CANCELLATION' then
        v_row.pro_expires_at := coalesce(v_expires, v_row.pro_expires_at); -- auto-renew off: Pro until it ends
        v_outcome := 'applied';
      elsif v_type = 'EXPIRATION' then
        v_row.is_pro := false;
        v_row.pro_expires_at := least(coalesce(v_expires, v_ts), v_ts);
        v_outcome := 'applied';
      elsif v_type = 'BILLING_ISSUE' then
        if v_expires is not null then v_row.pro_expires_at := v_expires; end if;
        v_outcome := 'applied';
      end if;
      if v_outcome in ('applied', 'refund') then
        update public.apex_entitlements
           set is_pro = v_row.is_pro, pro_expires_at = v_row.pro_expires_at,
               product_id = coalesce(e ->> 'product_id', product_id), store = coalesce(e ->> 'store', store),
               environment = v_env,
               original_transaction_id = coalesce(e ->> 'original_transaction_id', original_transaction_id),
               last_event_at = v_ts, last_event_id = v_event_id, updated_at = now()
         where user_id = v_user;
      end if;
    end if;
  end if;

  -- 5. referral: lock at the first real purchase; snapshot the creator on every paid event (sandbox never counts)
  v_paid := not v_sandbox and v_user is not null and not v_refund
            and v_type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE', 'PRODUCT_CHANGE');
  if v_paid then
    select min(coalesce(s.purchased_at, s.event_timestamp)) into v_first
      from public.subscription_events s
     where s.user_id = v_user and not s.is_sandbox
       and s.event_type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE', 'PRODUCT_CHANGE');
    update public.referrals r
       set locked_at = now(), eligible = (r.attributed_at < v_first)
     where r.user_id = v_user and r.locked_at is null;
  end if;
  -- the refund row names the creator too, so the payout report can claw the period back
  if v_paid or (v_refund and not v_sandbox and v_user is not null) then
    select r.creator_id into v_creator from public.referrals r where r.user_id = v_user and r.eligible;
  end if;

  update public.subscription_events set outcome = v_outcome, creator_id = v_creator where event_id = v_event_id;
  return jsonb_build_object('status', 'stored', 'outcome', v_outcome);
end
$$;
revoke all on function public.apex_apply_revenuecat_event(jsonb) from public, anon, authenticated;
grant execute on function public.apex_apply_revenuecat_event(jsonb) to service_role;

commit;

-- Apex Update 1: subscription status on apex_entitlements + is_pro(uid). NOT APPLIED by the app or by Claude.
-- Apply by hand in the Supabase SQL editor: docs/ui-migration/db/APPLY_entitlement_status.md.
-- Undo: 2026-12-06_entitlement_status_rollback.sql.
-- Needs: 2026-11-21_cost_guards.sql and 2026-11-22_apex_pro.sql (both live, checked 2026-12-06 read-only).
--
-- Owner decision (2026-12-06, Update 1 step 2 b): keep RevenueCat, no separate entitlements table, no Play webhook.
-- Product: Google Play subscription `apex_pro`, base plan `monthly`, offer `trial-7d` (7-day free trial).
--
-- What it does (additive; one transaction):
--   1. apex_entitlements gets: status (active | in_trial | grace | on_hold | canceled | expired), plan (free | pro,
--      generated from status), base_plan_id, offer_id, purchase_token (unique when set), trial_ends_at,
--      current_period_ends_at, auto_renewing, source (google_play | app_store). Existing rows are back-filled from
--      is_pro / pro_expires_at / store.
--   2. is_pro(uid): true when status is active, in_trial or grace AND the paid / trial / grace time has not run out
--      (pro_expires_at > now()), so a missed EXPIRATION event can never leave someone Pro forever.
--   3. apex_pro_active(uuid[]) (badges) now answers through is_pro(); same signature, same grants.
--   4. apex_apply_revenuecat_event(jsonb) also writes the new columns. Everything it did before is unchanged
--      (idempotency on event id, sandbox / unmapped / stale rules, TRANSFER, referral lock). Status mapping:
--        INITIAL_PURCHASE / RENEWAL / UNCANCELLATION / SUBSCRIPTION_EXTENDED / NON_RENEWING_PURCHASE
--             -> in_trial when period_type = TRIAL, else active
--        CANCELLATION (refund, negative price) -> canceled (Pro ends at once)
--        CANCELLATION (auto-renew off)         -> status unchanged, auto_renewing = false (Pro until it ends)
--        EXPIRATION                            -> expired
--        BILLING_ISSUE                         -> grace while its expiration_at (grace end) is in the future,
--                                                 otherwise on_hold
--        TRANSFER                              -> the new account takes the old account's status; old -> expired
--      is_pro (the column the app reads today) is kept equal to "status is active / in_trial / grace".
--      product_id: RevenueCat sends Play subscriptions as `apex_pro:monthly` -> product_id `apex_pro`,
--      base_plan_id `monthly` (the raw value stays in subscription_events).
--      offer_id: RevenueCat's webhook does not name the Play offer. A TRIAL period sets it from
--      apex_settings.pro_trial_offer_id (seeded 'trial-7d'); later events keep it.
--      purchase_token: RevenueCat's webhook does not carry the Play purchase token. The column (unique when set)
--      stays empty until something that has the token writes it.
begin;

-- 0. Stop with a clear message, nothing changed, if what this builds on is missing.
do $$
begin
  if to_regclass('public.apex_entitlements') is null or to_regclass('public.subscription_events') is null
     or to_regclass('public.apex_settings') is null then
    raise exception 'entitlement_status stopped, nothing changed: apply 2026-11-21_cost_guards.sql and 2026-11-22_apex_pro.sql first';
  end if;
end $$;

-- 1. Columns ---------------------------------------------------------------------------------------------------------
alter table public.apex_entitlements
  add column if not exists status                 text not null default 'expired',
  add column if not exists base_plan_id           text,
  add column if not exists offer_id               text,
  add column if not exists purchase_token         text,
  add column if not exists trial_ends_at          timestamptz,
  add column if not exists current_period_ends_at timestamptz,
  add column if not exists auto_renewing          boolean,
  add column if not exists source                 text;

alter table public.apex_entitlements drop constraint if exists apex_entitlements_status_check;
alter table public.apex_entitlements add constraint apex_entitlements_status_check
  check (status in ('active', 'in_trial', 'grace', 'on_hold', 'canceled', 'expired'));
alter table public.apex_entitlements drop constraint if exists apex_entitlements_source_check;
alter table public.apex_entitlements add constraint apex_entitlements_source_check
  check (source is null or source in ('google_play', 'app_store'));

alter table public.apex_entitlements
  add column if not exists plan text generated always as
    (case when status in ('active', 'in_trial', 'grace') then 'pro' else 'free' end) stored;

create unique index if not exists apex_entitlements_purchase_token_key
  on public.apex_entitlements (purchase_token) where purchase_token is not null;

-- back-fill rows written before this file (rows still on the column default; safe to run twice: an 'expired' row
-- the webhook wrote has is_pro = false and stays 'expired')
update public.apex_entitlements
   set status = case when is_pro and pro_expires_at > now() then 'active' else 'expired' end,
       current_period_ends_at = coalesce(current_period_ends_at, pro_expires_at),
       source = coalesce(source, case upper(coalesce(store, '')) when 'PLAY_STORE' then 'google_play'
                                                                 when 'APP_STORE' then 'app_store' end),
       base_plan_id = coalesce(base_plan_id, nullif(split_part(coalesce(product_id, ''), ':', 2), '')),
       product_id = case when product_id like '%:%' then split_part(product_id, ':', 1) else product_id end
 where status = 'expired';

insert into public.apex_settings (key, value) values ('pro_trial_offer_id', 'trial-7d') on conflict (key) do nothing;

-- 2. is_pro(uid) -----------------------------------------------------------------------------------------------------
create or replace function public.is_pro(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select e.status in ('active', 'in_trial', 'grace') and e.pro_expires_at > now()
                     from public.apex_entitlements e where e.user_id = p_user_id), false)
$$;
revoke all on function public.is_pro(uuid) from public, anon;
grant execute on function public.is_pro(uuid) to authenticated, service_role;

-- 3. Badges: same answer as before for every row the webhook wrote, now through is_pro() -----------------------------
create or replace function public.apex_pro_active(p_user_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.id from unnest(p_user_ids[1:500]) as u(id) where public.is_pro(u.id)
$$;
revoke all on function public.apex_pro_active(uuid[]) from public;
grant execute on function public.apex_pro_active(uuid[]) to anon, authenticated;

-- 4. The webhook entry point, with the status columns ----------------------------------------------------------------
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
  -- Update 1: status columns
  v_trial      boolean := upper(coalesce(p_event ->> 'period_type', '')) = 'TRIAL';
  v_product    text := nullif(btrim(coalesce(p_event ->> 'product_id', '')), '');
  v_base_plan  text;
  v_offer      text;
  v_source     text;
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
  -- Play subscriptions arrive as `subscription:base_plan` (apex_pro:monthly)
  if v_product like '%:%' then
    v_base_plan := nullif(split_part(v_product, ':', 2), '');
    v_product   := nullif(split_part(v_product, ':', 1), '');
  end if;
  v_source := case upper(coalesce(e ->> 'store', '')) when 'PLAY_STORE' then 'google_play'
                                                      when 'APP_STORE' then 'app_store' end;
  if v_trial then
    select s.value into v_offer from public.apex_settings s where s.key = 'pro_trial_offer_id';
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
        and not (v_ents ? 'apex_pro') then  -- RevenueCat entitlement id (2026-12-10; PRO_ENTITLEMENT_ID)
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
               status = 'expired', auto_renewing = false,
               current_period_ends_at = least(coalesce(pro_expires_at, v_ts), v_ts),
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
               status = v_best.status, base_plan_id = v_best.base_plan_id, offer_id = v_best.offer_id,
               trial_ends_at = v_best.trial_ends_at, current_period_ends_at = v_best.current_period_ends_at,
               auto_renewing = v_best.auto_renewing, source = v_best.source,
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
          v_row.status := case when v_trial then 'in_trial' else 'active' end;
          if v_trial then
            v_row.trial_ends_at := v_expires;
            v_row.offer_id := coalesce(v_offer, v_row.offer_id);
          end if;
          v_row.auto_renewing := case v_type when 'NON_RENEWING_PURCHASE' then false
                                             when 'SUBSCRIPTION_EXTENDED' then coalesce(v_row.auto_renewing, true)
                                             else true end;
          v_outcome := 'applied';
        end if;
      elsif v_type = 'CANCELLATION' and v_refund then
        v_row.is_pro := false;
        v_row.pro_expires_at := v_ts;
        v_row.status := 'canceled';
        v_row.auto_renewing := false;
        v_outcome := 'refund';
      elsif v_type = 'CANCELLATION' then
        v_row.pro_expires_at := coalesce(v_expires, v_row.pro_expires_at); -- auto-renew off: Pro until it ends
        v_row.auto_renewing := false;
        v_outcome := 'applied';
      elsif v_type = 'EXPIRATION' then
        v_row.is_pro := false;
        v_row.pro_expires_at := least(coalesce(v_expires, v_ts), v_ts);
        v_row.status := 'expired';
        v_row.auto_renewing := false;
        v_outcome := 'applied';
      elsif v_type = 'BILLING_ISSUE' then
        if v_expires is not null then v_row.pro_expires_at := v_expires; end if;
        v_row.status := case when v_expires is not null and v_expires > v_ts then 'grace' else 'on_hold' end;
        v_outcome := 'applied';
      end if;
      if v_outcome in ('applied', 'refund') then
        update public.apex_entitlements
           set status = v_row.status,
               is_pro = v_row.status in ('active', 'in_trial', 'grace'),
               pro_expires_at = v_row.pro_expires_at,
               current_period_ends_at = v_row.pro_expires_at,
               trial_ends_at = v_row.trial_ends_at,
               offer_id = v_row.offer_id,
               auto_renewing = v_row.auto_renewing,
               product_id = coalesce(v_product, product_id),
               base_plan_id = coalesce(v_base_plan, base_plan_id),
               source = coalesce(v_source, source),
               store = coalesce(e ->> 'store', store),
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

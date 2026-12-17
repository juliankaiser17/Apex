-- Did every real purchase turn Pro on? (1.1.1 handoff, 2026-12-17). READ-ONLY: selects only.
-- Run in the Supabase SQL editor (production nxrtnexhyieiszgglhbn).
--
-- State on 2026-12-17 15:50 IST (checked by Claude, read-only):
--   * subscription_events: every stored event is SANDBOX. No production purchase has reached the webhook yet.
--   * apex_entitlements: 2 rows, both SANDBOX, expired, is_pro = false. Nobody has Pro.
--   So if RevenueCat shows ANY real (non-sandbox) active subscriber, that purchase did not reach the server.

-- ── Part 1: no export needed. Every account with a production event, and whether Pro is on. ─────────────────────
-- A row with problem <> 'ok' needs a look. Empty result = no production purchases reached the webhook yet.
with prod as (
  select user_id,
         max(event_timestamp) as last_event_at,
         (array_agg(event_type order by event_timestamp desc))[1] as last_event,
         (array_agg(outcome    order by event_timestamp desc))[1] as last_outcome,
         max(expiration_at) as paid_until,
         count(*) filter (where outcome is distinct from 'applied') as not_applied
  from public.subscription_events
  where not coalesce(is_sandbox, false) and coalesce(environment, '') <> 'SANDBOX' and event_type <> 'TEST'
  group by user_id
)
select p.user_id, p.last_event, p.last_outcome, p.last_event_at, p.paid_until,
       e.is_pro, e.status, e.pro_expires_at, p.not_applied,
       case
         when p.user_id is null                                        then 'event without an account'
         when p.paid_until > now() and coalesce(e.is_pro, false) = false then 'PAID BUT NOT PRO'
         when p.paid_until <= now() and e.is_pro                       then 'Pro after the paid period'
         when p.not_applied > 0                                        then 'some events not applied'
         else 'ok'
       end as problem
from prod p
left join public.apex_entitlements e on e.user_id = p.user_id
order by (p.paid_until > now()) desc, p.last_event_at desc;

-- ── Part 2: against RevenueCat's own list. ─────────────────────────────────────────────────────────────────────
-- In RevenueCat: Customers, filter to the apex_pro entitlement active and sandbox off, then export or copy the
-- "App User ID" column. Paste the ids below, one quoted id per row. Our app user id is the Supabase user id; an id
-- starting with $RCAnonymousID means the buyer was not tied to an account (the 1.1.1 item 3 fix).
with rc(app_user_id) as (
  values
    ('paste-app-user-id-1'),
    ('paste-app-user-id-2')
)
select rc.app_user_id,
       case
         when rc.app_user_id like '$RCAnonymous%'                                   then 'ANONYMOUS BUYER (no account)'
         when rc.app_user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then 'not a Supabase user id'
         when u.id is null                                                         then 'no such account'
         when coalesce(e.is_pro, false)                                            then 'ok: Pro on'
         else 'PAID BUT NOT PRO'
       end as result,
       e.is_pro, e.status, e.environment, e.pro_expires_at, e.last_event_at,
       (select count(*) from public.subscription_events s where s.user_id = u.id) as events_received
from rc
left join auth.users u on u.id::text = rc.app_user_id
left join public.apex_entitlements e on e.user_id = u.id
order by result, rc.app_user_id;

-- Did anyone buy Pro Yearly with a bigger launch discount than their card? READ-ONLY: one select.
-- Run in the Supabase SQL editor. It cancels nobody: look at each row, then decide.
--
-- It reads RevenueCat's own discount fields when the event has them (discount_identifier, discount_percentage).
-- During the free trial nothing is paid and those fields may be empty: such a purchase says "wait" until the first
-- payment. With US dollar payments the price itself is compared; other currencies then say "check by hand".
-- Test (sandbox) purchases are left out. To see them while testing, change `false as show_tests` to true.
with cfg as (select false as show_tests, 59.99::numeric as full_usd),
ev as (
  select e.*, lower(coalesce(e.raw ->> 'discount_identifier', '')) as disc_id,
         case when jsonb_typeof(e.raw -> 'discount_percentage') = 'number' then (e.raw ->> 'discount_percentage')::numeric end as disc_pct
  from public.subscription_events e, cfg
  where (cfg.show_tests or not e.is_sandbox)
    and e.event_type in ('INITIAL_PURCHASE', 'RENEWAL')
    and e.product_id like 'apex_pro_annual%'
),
sub as (
  select original_transaction_id,
         (array_agg(user_id order by event_timestamp))[1] as user_id,
         min(event_timestamp) as bought_at,
         max(substring(disc_id from 'launch-(\d+)')::int) as offer_pct,
         (array_agg(disc_pct order by event_timestamp) filter (where price > 0))[1] as first_disc,
         (array_agg(price_in_purchased_currency order by event_timestamp) filter (where price > 0))[1] as first_paid,
         (array_agg(currency order by event_timestamp) filter (where price > 0))[1] as currency
  from ev group by original_transaction_id
),
trials as (
  select user_id, count(distinct original_transaction_id) as n from ev where period_type = 'TRIAL' group by user_id
),
seen as (
  select s.*, w.discount_pct as card_pct, coalesce(t.n, 0) as free_trials,
         coalesce(s.offer_pct, round(s.first_disc),
                  case when s.currency = 'USD' then round((1 - s.first_paid / cfg.full_usd) * 100) end) as used_pct
  from sub s
  cross join cfg
  left join public.waitlist w on w.redeemed_by = s.user_id
  left join trials t on t.user_id = s.user_id
)
select user_id, bought_at, card_pct, used_pct, first_paid, currency, free_trials,
       case
         when user_id is null                               then 'purchase without an account'
         when used_pct is null and first_paid is null       then 'wait: still in the free trial'
         when used_pct is null                              then 'check by hand: no discount details'
         when used_pct > coalesce(card_pct, 0) + 1          then 'BIGGER DISCOUNT THAN THE CARD'
         when free_trials > 1                               then 'more than one free trial'
         when card_pct is not null and used_pct < card_pct - 1 then 'card holder paid too much'
         else 'ok'
       end as result
from seen
order by (used_pct > coalesce(card_pct, 0) + 1) desc nulls last, bought_at desc;

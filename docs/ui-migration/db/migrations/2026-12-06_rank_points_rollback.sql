-- Undo 2026-12-06_rank_points.sql. DELETES every Rank Points ledger entry and clears the cached rank on profiles
-- (export first: select * from public.economy_ledger where currency_type = 'rank_points'), then restores the live
-- constraint (xp, coins only), drops idempotency_key, its index and award_rank_points().
-- The constraint cannot be restored while rank_points rows exist, which is why they are deleted.
begin;

drop function if exists public.award_rank_points(uuid, integer, text, text);

delete from public.economy_ledger where currency_type = 'rank_points';
update public.profiles set rank_points = 0, rank = null, rank_tier = null, rank_season_id = null
 where rank_points <> 0 or rank is not null or rank_tier is not null or rank_season_id is not null;

drop index if exists public.economy_ledger_idempotency_key_uniq;
drop index if exists public.economy_ledger_user_currency_idx;
alter table public.economy_ledger drop constraint if exists economy_ledger_idempotency_key_check;
alter table public.economy_ledger drop column if exists idempotency_key;

alter table public.economy_ledger drop constraint if exists economy_ledger_currency_type_check;
alter table public.economy_ledger add constraint economy_ledger_currency_type_check
  check (currency_type = any (array['xp'::text, 'coins'::text]));

commit;

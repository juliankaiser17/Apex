-- Apex Update 1: Rank Points as a currency in economy_ledger + award_rank_points(). NOT APPLIED by the app or by Claude.
-- Apply by hand: docs/ui-migration/db/APPLY_rank_points.md. Undo: 2026-12-06_rank_points_rollback.sql.
-- Needs: 2026-12-06_ranks.sql (rank_definitions, rank_seasons, profiles.rank* columns, apex_rank_for_points).
--
-- Owner approval (2026-12-06, after the stop on the CHECK constraint): widen the live constraint
-- economy_ledger_currency_type_check from ('xp', 'coins') to ('xp', 'coins', 'rank_points').
--
-- What it does (one transaction):
--   1. economy_ledger_currency_type_check: dropped and re-added with 'rank_points'. Every existing row is 'xp' or
--      'coins', so the re-added constraint validates without change (step 0 stops first if any row is not).
--   2. economy_ledger.idempotency_key (text, nullable, 1-128 chars) + partial unique index on
--      (user_id, currency_type, idempotency_key) where the key is set. Existing rows and writers (record_car_scan's
--      'xp' entries, mission rewards) do not set it and are unchanged.
--   3. award_rank_points(p_user, p_amount, p_reason, p_idempotency_key): in ONE transaction
--        - locks the user's profile row (one award at a time per user),
--        - same key already written for this user -> nothing changes, returns the current state ('duplicate'),
--        - balance = the sum of the user's rank_points ledger entries (the ledger is the source of truth; the profile
--          column is only a cache), new balance must stay >= 0 (negative amounts allowed for corrections / resets),
--        - writes one ledger row (currency 'rank_points', balance_after = new balance, idempotency_key),
--        - updates the cached profiles.rank_points / rank / rank_tier (apex_rank_for_points) / rank_season_id (current).
--      Callable only by the service role and by other security-definer functions (they run as the owner).
--      Signed-in users and anon cannot call it (no grant). Users can READ their own ledger rows (existing policy).
--   TODO: season reset (not built). Suggested shape: a negative 'season_reset' entry per user with its own
--   idempotency key ('season_reset:<season id>'), written through this function.
begin;

do $$
declare v_bad bigint;
begin
  if to_regprocedure('public.apex_rank_for_points(integer)') is null or to_regclass('public.rank_seasons') is null then
    raise exception 'rank_points stopped, nothing changed: apply 2026-12-06_ranks.sql first';
  end if;
  select count(*) into v_bad from public.economy_ledger where currency_type not in ('xp', 'coins', 'rank_points');
  if v_bad > 0 then
    raise exception 'rank_points stopped, nothing changed: % ledger rows have a currency other than xp / coins / rank_points', v_bad;
  end if;
end $$;

-- 1. The currency ---------------------------------------------------------------------------------------------------
alter table public.economy_ledger drop constraint if exists economy_ledger_currency_type_check;
alter table public.economy_ledger add constraint economy_ledger_currency_type_check
  check (currency_type = any (array['xp'::text, 'coins'::text, 'rank_points'::text]));

-- 2. Idempotency -----------------------------------------------------------------------------------------------------
alter table public.economy_ledger add column if not exists idempotency_key text;
alter table public.economy_ledger drop constraint if exists economy_ledger_idempotency_key_check;
alter table public.economy_ledger add constraint economy_ledger_idempotency_key_check
  check (idempotency_key is null or length(idempotency_key) between 1 and 128);
create unique index if not exists economy_ledger_idempotency_key_uniq
  on public.economy_ledger (user_id, currency_type, idempotency_key) where idempotency_key is not null;
create index if not exists economy_ledger_user_currency_idx on public.economy_ledger (user_id, currency_type);

-- 3. award_rank_points -----------------------------------------------------------------------------------------------
create or replace function public.award_rank_points(p_user uuid, p_amount integer, p_reason text, p_idempotency_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_key     text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
  v_balance integer;
  v_new     integer;
  v_rank    text;
  v_tier    smallint;
  v_season  uuid;
  v_entry   uuid;
  v_prof    public.profiles%rowtype;
begin
  if p_user is null or p_amount is null or p_amount = 0 or abs(p_amount) > 100000 then
    raise exception 'award_rank_points: user and a non-zero amount (at most 100000 either way) are required' using errcode = '22023';
  end if;
  if v_reason is null or length(v_reason) > 64 then
    raise exception 'award_rank_points: reason is required (1-64 chars)' using errcode = '22023';
  end if;
  if v_key is null or length(v_key) > 128 then
    raise exception 'award_rank_points: idempotency key is required (1-128 chars)' using errcode = '22023';
  end if;

  -- one award at a time per user
  select * into v_prof from public.profiles where id = p_user for update;
  if not found then
    raise exception 'award_rank_points: profile not found' using errcode = 'P0002';
  end if;

  -- same key twice = one entry
  if exists (select 1 from public.economy_ledger l
              where l.user_id = p_user and l.currency_type = 'rank_points' and l.idempotency_key = v_key) then
    return jsonb_build_object('status', 'duplicate', 'rank_points', v_prof.rank_points, 'rank', v_prof.rank,
                              'rank_tier', v_prof.rank_tier);
  end if;

  select coalesce(sum(l.amount), 0)::integer into v_balance
    from public.economy_ledger l where l.user_id = p_user and l.currency_type = 'rank_points';
  v_new := v_balance + p_amount;
  if v_new < 0 then
    raise exception 'award_rank_points: balance would go below zero (% + %)', v_balance, p_amount using errcode = '22023';
  end if;

  insert into public.economy_ledger (user_id, currency_type, amount, reason, reference_id, balance_after, idempotency_key)
  values (p_user, 'rank_points', p_amount, v_reason, null, v_new, v_key)
  returning id into v_entry;

  select r.rank, r.tier into v_rank, v_tier from public.apex_rank_for_points(v_new) r;
  select s.id into v_season from public.rank_seasons s where s.is_current;

  update public.profiles
     set rank_points = v_new, rank = v_rank, rank_tier = v_tier, rank_season_id = v_season
   where id = p_user;

  return jsonb_build_object('status', 'awarded', 'entry_id', v_entry, 'amount', p_amount, 'rank_points', v_new,
                            'rank', v_rank, 'rank_tier', v_tier, 'rank_season_id', v_season,
                            'rank_changed', (v_rank is distinct from v_prof.rank or v_tier is distinct from v_prof.rank_tier));
end
$$;
revoke all on function public.award_rank_points(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.award_rank_points(uuid, integer, text, text) to service_role;

commit;

-- Local-rarity privacy (Part 0c, owner's plan 2026-12-13). The owner applies; Claude never does.
--
-- Before: public.vehicle_local_rarity_aggregates is readable by anyone (policy "Aggregates are viewable by everyone.",
-- qual true, role PUBLIC; anon and authenticated hold every table privilege). Its ~5 km buckets each have one
-- contributor, and scans of users on Hidden are counted, so a bucket can show where one person scans.
-- No app code reads the table. Only public.record_car_scan reads and writes it, as SECURITY DEFINER owned by postgres,
-- which bypasses these grants and policies, so scanning and local rarity on a new card keep working.
--
-- After: no policy, no privileges for anon / authenticated. service_role keeps its grant (server tools).
-- Runs in one transaction; stops with nothing changed if the table or the policy is not what is expected.
-- A second run says "already applied". Rollback: 2026-12-14_local_rarity_private_rollback.sql.

begin;

do $$
declare
  v_policies int;
  v_public_policy boolean;
begin
  if to_regclass('public.vehicle_local_rarity_aggregates') is null then
    raise exception 'local_rarity_private stopped, nothing changed: public.vehicle_local_rarity_aggregates does not exist';
  end if;
  select count(*), bool_or(polname = 'Aggregates are viewable by everyone.' and polcmd = 'r'
                           and pg_get_expr(polqual, polrelid) = 'true')
    into v_policies, v_public_policy
    from pg_policy where polrelid = 'public.vehicle_local_rarity_aggregates'::regclass;
  if v_policies = 0 and not has_table_privilege('anon', 'public.vehicle_local_rarity_aggregates', 'SELECT')
     and not has_table_privilege('authenticated', 'public.vehicle_local_rarity_aggregates', 'SELECT') then
    raise notice 'apex: local_rarity_private already applied, nothing to do';
  elsif v_policies <> 1 or not coalesce(v_public_policy, false) then
    raise exception 'local_rarity_private stopped, nothing changed: expected exactly the one public read policy, found % policies', v_policies;
  end if;
end $$;

drop policy if exists "Aggregates are viewable by everyone." on public.vehicle_local_rarity_aggregates;
alter table public.vehicle_local_rarity_aggregates enable row level security;
revoke all on public.vehicle_local_rarity_aggregates from public, anon, authenticated;
grant all on public.vehicle_local_rarity_aggregates to service_role;

comment on table public.vehicle_local_rarity_aggregates is
  'Local rarity per ~5 km bucket. Server-only since 2026-12-14 (one-contributor buckets, Hidden users counted): '
  'read and written by record_car_scan (security definer); no client access.';

do $$
begin
  if has_table_privilege('anon', 'public.vehicle_local_rarity_aggregates', 'SELECT')
     or has_table_privilege('authenticated', 'public.vehicle_local_rarity_aggregates', 'SELECT')
     or exists (select 1 from pg_policy where polrelid = 'public.vehicle_local_rarity_aggregates'::regclass) then
    raise exception 'local_rarity_private: final check failed, rolled back';
  end if;
end $$;

commit;

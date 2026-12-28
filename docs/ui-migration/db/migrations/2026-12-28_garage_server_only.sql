-- Apex: only the scan (record_car_scan) can create a card. NOT APPLIED by the app. Apply guide:
-- docs/ui-migration/db/APPLY_garage_server_only.md. Undo: 2026-12-28_garage_server_only_rollback.sql.
-- Needs (live since 2026-12-13): 2026-12-13_garage_insert_guard.sql (apex_garage_reward_lock with scanned_at).
--
-- Why (2026-12-28, owner: "Work out the fix"):
--   On 2026-12-28 07:43 UTC one user's Mercedes C-Class was saved twice: record_car_scan made the real card (receipt,
--   100 XP) and the app's own garage upsert made a second one with a new id (no receipt, no XP, no photo hash). The
--   policy "Users can insert own cars." lets any signed-in user insert any card into their own garage. The insert guard
--   (2026-12-13) makes such a card common with 0 XP, but make, model, horsepower, body style, city and date are the
--   app's, and those cards count for claim_mission_reward (m1 scan today, m4 SUV/coupe, m5 two models, m6 400+ hp,
--   m7 500+ hp: XP and coins), apex_look_facts (spots, cities) and every public garage view.
--   The update policy has a similar gap: the reward lock keeps make, model, rarity, XP and date, but the app can set any
--   horsepower / body style on any of its cards (missions m4, m6, m7) and clear hidden_at on a card moderation hid.
--
-- How the app writes cards (useApexStore.ts, protected, unchanged by this file):
--   * record_car_scan (security definer, runs as its owner) inserts the card with the server's rarity, XP and receipt.
--   * addCardToGarage then upserts the full card on the same id: an UPDATE of the existing row (location choice, specs,
--     card number). Postgres checks the INSERT policy on the proposed row of every upsert, also one that lands on an
--     existing row (tested: with no INSERT policy at all, this normal save fails for every installed app). So the
--     policy is not dropped but narrowed: the proposed row must carry the id of a card you already own, which means an
--     upsert can only update that card and a plain insert of that id fails as a duplicate.
--   * Only when record_car_scan did not return a card id (failed, skipped, offline) does that upsert, or the sign-in
--     sync of "unrecorded" cards, add a new id. After this file that write is refused (RLS, 42501); the app already
--     treats a refused save as "not synced" and keeps the card on the phone only. 2 such cards in the 7 days to
--     2026-12-28, 80 of 524 ever (78 from before the scan RPC worked).
--
-- What it does (one transaction; stops with "nothing changed" if anything is unexpected; can run twice):
--   1. Replaces the policy "Users can insert own cars." on garage with "Users can only save over their own cards.":
--      the row's id must already be one of your cards (apex_garage_card_is_mine, security definer, so the check does
--      not depend on the select policies). No new card id can come from the app. record_car_scan (runs as its owner)
--      and the service role (card corrections, admin) are not under RLS and are not affected.
--   2. apex_garage_reward_lock (BEFORE UPDATE, app roles only) becomes an allowlist, like apex_profile_guard:
--        editable:      specs, image_url, city, country, latitude, longitude, caption, year_estimate, year, color,
--                       card_number, is_minted
--        fill once:     horsepower, top_speed_kmh, body_style, confidence (only while still empty / 0: the scan does not
--                       always set them, the save does)
--        everything else keeps its stored value: id, user_id, make, model, rarity, xp_earned, xp_awarded, scanned_at,
--        image_hash, hidden_at, hidden_reason, recognition_source, in_catalogue, and any column added later.
--      Silent on purpose, like before: the app's save succeeds; a value it may not set does not stick.
--   Not changed: the delete policy (removing your own card), record_car_scan, the insert guard (kept as a second line),
--   the location, photo and source triggers, the rate limit.
begin;

do $$
declare
  v_lock_md5 constant text := '9d490efa9b35b61c2852837384ccf1ad';  -- apex_garage_reward_lock of 2026-12-13 (prosrc, CR removed)
  v_src text;
  v_col text;
begin
  if to_regclass('public.garage') is null then
    raise exception 'garage_server_only stopped, nothing changed: public.garage is missing';
  end if;
  foreach v_col in array array['id', 'user_id', 'make', 'model', 'rarity', 'xp_earned', 'xp_awarded', 'scanned_at',
                               'horsepower', 'top_speed_kmh', 'body_style', 'confidence', 'hidden_at', 'image_hash'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'garage' and column_name = v_col) then
      raise exception 'garage_server_only stopped, nothing changed: garage.% is missing', v_col;
    end if;
  end loop;
  select p.prosrc into v_src from pg_proc p where p.oid = to_regprocedure('public.apex_garage_reward_lock()');
  if v_src is null then
    raise exception 'garage_server_only stopped, nothing changed: apply 2026-12-13_garage_insert_guard.sql first';
  end if;
  if md5(replace(v_src, chr(13), '')) <> v_lock_md5 and position('v_fill_once' in v_src) = 0 then
    raise exception 'garage_server_only stopped, nothing changed: apex_garage_reward_lock is not the 2026-12-13 version';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'garage' and cmd in ('INSERT', 'ALL')
              and policyname not in ('Users can insert own cars.', 'Users can only save over their own cards.')) then
    raise exception 'garage_server_only stopped, nothing changed: garage has another insert policy';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.garage'::regclass
                  and tgname = 'aa_apex_garage_reward_lock' and not tgisinternal) then
    raise exception 'garage_server_only stopped, nothing changed: trigger aa_apex_garage_reward_lock is missing';
  end if;
end $$;

-- 1. No card is inserted by the app itself ----------------------------------------------------------------------------
create or replace function public.apex_garage_card_is_mine(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.garage g where g.id = p_card_id and g.user_id = auth.uid())
$$;
revoke all on function public.apex_garage_card_is_mine(uuid) from public, anon;
grant execute on function public.apex_garage_card_is_mine(uuid) to authenticated;
comment on function public.apex_garage_card_is_mine(uuid) is
  '2026-12-28: garage insert policy helper. True when this card id is already one of the caller''s cards.';

drop policy if exists "Users can insert own cars." on public.garage;
drop policy if exists "Users can only save over their own cards." on public.garage;
create policy "Users can only save over their own cards." on public.garage
  for insert with check (auth.uid() = user_id and public.apex_garage_card_is_mine(id));

-- 2. What the app may change on its own card -------------------------------------------------------------------------
create or replace function public.apex_garage_reward_lock()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  -- the app may change these on its own card
  v_editable constant text[] := array['specs', 'image_url', 'city', 'country', 'latitude', 'longitude', 'caption',
                                      'year_estimate', 'year', 'color', 'card_number', 'is_minted'];
  -- the app may fill these while they are still empty (the scan does not always set them, the save does)
  v_fill_once constant text[] := array['horsepower', 'top_speed_kmh', 'body_style', 'confidence'];
  v_old  jsonb := to_jsonb(old);
  v_keep jsonb;
  v_col  text;
begin
  -- Only direct calls from the app (PostgREST roles). Security-definer functions run as their owner and the service
  -- role is its own role, so record_car_scan, corrections, moderation and admin tools are not affected.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  -- every other column, including any added later, keeps its stored value
  v_keep := v_old - v_editable;
  foreach v_col in array v_fill_once loop
    if coalesce(v_old ->> v_col, '') in ('', '0') then
      v_keep := v_keep - v_col;
    end if;
  end loop;
  new := jsonb_populate_record(new, v_keep);
  return new;
end $$;
revoke all on function public.apex_garage_reward_lock() from public, anon, authenticated;

comment on function public.apex_garage_reward_lock() is
  '2026-12-28: what the app may change on its own card (allowlist; fill-once for horsepower, top speed, body style, '
  'confidence). Cards are created only by record_car_scan / the service role.';

commit;

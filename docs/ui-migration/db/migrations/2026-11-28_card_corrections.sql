-- Apex: "Wrong car?" card corrections + card reward lock (DECISIONS D48; plan approved by the owner 2026-11-28).
-- NOT APPLIED by the app or by Claude. Apply by hand in the Supabase SQL editor: docs/ui-migration/db/APPLY_card_corrections.md.
-- Undo: 2026-11-28_card_corrections_rollback.sql. Tested offline: scripts/ui-migration/test-card-corrections-sql.mjs.
--
-- What this file adds (additive only; one transaction):
--   1. card_identity: the user's own identity for a card (no row = the AI's identity, identity_source 'ai'). It never
--      changes garage.make / model, so rewards, leaderboards, badges, quests and hunts keep counting the AI identity.
--      Readable exactly where the garage row is readable (the policy reads garage with the reader's own rights).
--   2. scan_corrections: one row per correction / revert (the AI's identity and level, the user's pick). No location
--      column. A photo only as a path in the private bucket correction-photos, only when the user opts in AND
--      apex_is_adult() says so (false for everyone until the age work, OPEN_QUESTIONS OQ-22, gives it real data).
--      Owner reads own rows, admins read all, nobody writes directly. Rows go after 12 months.
--   3. apex_card_correction(...): the only writer, service role only (called by /api/cards/correct, which checks the
--      CARD_CORRECTIONS flag). Checks ownership, 3 corrections per card, 30 actions per user per UTC day, free-text
--      length and the word list. Never touches garage, profiles, economy_ledger or scan_receipts.
--   4. apex_garage_reward_lock: BEFORE UPDATE on garage. For direct app writes (roles anon / authenticated) make,
--      model, rarity, xp_earned and xp_awarded keep their stored values; every other column updates as before.
--      Security-definer functions and the service role are not limited. Silent on purpose, like apex_profile_guard:
--      the app's sync upsert keeps working, a forbidden value just does not stick.
--   5. The private storage bucket correction-photos (no public read; admins may read).
-- Reports: an 'Other' name is reported as the card itself (report target 'spot', already in the moderation migration);
-- hiding the card hides its name too, because card_identity follows the garage row's visibility.

begin;

do $$
declare missing text := '';
begin
  if to_regclass('public.garage') is null then missing := missing || ' garage'; end if;
  if to_regclass('public.profiles') is null then missing := missing || ' profiles'; end if;
  if to_regprocedure('public.apex_is_admin()') is null then missing := missing || ' moderation migration (apex_is_admin)'; end if;
  if missing <> '' then
    raise exception 'card_corrections migration stopped, nothing changed. Missing:%', missing;
  end if;
end $$;

-- 1. card_identity --------------------------------------------------------------------------------------------------
create table if not exists public.card_identity (
  card_id     uuid primary key references public.garage (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  make        text not null check (char_length(make) between 1 and 60),
  model       text not null default '' check (char_length(model) <= 60),
  generation  text check (generation is null or char_length(generation) <= 60),
  registry_id text check (registry_id is null or char_length(registry_id) <= 80),
  is_other    boolean not null default false,
  updated_at  timestamptz not null default now()
);
create index if not exists card_identity_user_idx on public.card_identity (user_id);
alter table public.card_identity enable row level security;
revoke all on public.card_identity from anon, authenticated;
grant select on public.card_identity to anon, authenticated;
drop policy if exists "card_identity_follows_garage" on public.card_identity;
create policy "card_identity_follows_garage" on public.card_identity for select to anon, authenticated
  using (exists (select 1 from public.garage g where g.id = card_identity.card_id));

-- 2. scan_corrections -----------------------------------------------------------------------------------------------
create table if not exists public.scan_corrections (
  id              uuid primary key default gen_random_uuid(),
  scan_id         text,                 -- the card's scan (garage.image_hash) when known
  card_id         uuid references public.garage (id) on delete set null,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  action          text not null check (action in ('correct', 'revert')),
  ai_make         text,
  ai_model        text,
  ai_level        text,
  user_make       text,
  user_model      text,
  user_generation text,
  is_other        boolean not null default false,
  photo_shared    boolean not null default false,
  photo_path      text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$'),
  created_at      timestamptz not null default now()
);
create index if not exists scan_corrections_user_day_idx on public.scan_corrections (user_id, created_at);
create index if not exists scan_corrections_card_idx on public.scan_corrections (card_id, action);
alter table public.scan_corrections enable row level security;
revoke all on public.scan_corrections from anon, authenticated;
grant select on public.scan_corrections to authenticated;
drop policy if exists "scan_corrections_own_or_admin" on public.scan_corrections;
create policy "scan_corrections_own_or_admin" on public.scan_corrections for select to authenticated
  using (user_id = auth.uid() or public.apex_is_admin());

-- 3. word list (identical to src/features/corrections/profanityList.json; a test compares them) ------------------
create or replace function public.apex_is_profane(p text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_anywhere constant text[] := array[
    'fuck','fuk','fck','cunt','nigger','nigga','faggot','fagot','whore','motherf','bitch','bastard',
    'asshole','arsehole','wanker','twat','slut','pussy','rapist','retard','dickhead','shithead','bullshit',
    '屌','撚','閪','肏','仆街','冚家鏟','戇鳩','含撚','他媽的','他妈的','操你','傻逼','傻屄','賤人','贱人',
    '雞巴','鸡巴','婊子','王八蛋','去死'];
  v_allow constant text[] := array['scunthorpe','atwater'];
  v_word constant text[] := array['shit','cock','dick','fag','piss','crap','damn','hoe','nazi','kkk','on9','diu','lun','tiu'];
  v text;
  v_compact text;
  w text;
begin
  if p is null then return false; end if;
  v := translate(lower(p), '013457@$!', 'oieastasi');
  v_compact := regexp_replace(v, '[^a-z一-鿿]', '', 'g');
  -- real words that contain a listed piece (the "Scunthorpe problem") are taken out before matching
  foreach w in array v_allow loop
    v_compact := replace(v_compact, w, '');
  end loop;
  foreach w in array v_anywhere loop
    if position(w in v_compact) > 0 then return true; end if;
  end loop;
  if regexp_split_to_array(v, '[^a-z0-9一-鿿]+') && v_word then return true; end if;
  return false;
end $$;
revoke all on function public.apex_is_profane(text) from public, anon, authenticated;
grant execute on function public.apex_is_profane(text) to service_role;

-- No age data yet (OQ-22): nobody counts as an adult, so no correction photo is stored. Change only this function
-- when the age work lands.
create or replace function public.apex_is_adult(p_user_id uuid)
returns boolean language sql stable set search_path = public, pg_temp as $$ select false $$;
revoke all on function public.apex_is_adult(uuid) from public, anon, authenticated;
grant execute on function public.apex_is_adult(uuid) to service_role;

-- 4. the only writer --------------------------------------------------------------------------------------------------
create or replace function public.apex_card_correction(
  p_user_id uuid, p_card_id uuid, p_action text,
  p_make text default null, p_model text default null, p_generation text default null,
  p_registry_id text default null, p_is_other boolean default false, p_photo_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_card      record;
  v_today     integer;
  v_for_card  integer;
  v_make      text := nullif(btrim(coalesce(p_make, '')), '');
  v_model     text := btrim(coalesce(p_model, ''));
  v_gen       text := nullif(btrim(coalesce(p_generation, '')), '');
  v_reg       text := nullif(btrim(coalesce(p_registry_id, '')), '');
  v_other     boolean := coalesce(p_is_other, false);
  v_photo     text := null;
  v_ident     record;
begin
  if p_action not in ('correct', 'revert') then raise exception 'apex:invalid_action'; end if;
  select g.id, g.user_id, g.make, g.model, g.image_hash, g.specs into v_card
    from public.garage g where g.id = p_card_id for update;
  if not found or v_card.user_id is distinct from p_user_id then raise exception 'apex:not_owner'; end if;

  -- 12-month retention (rows with a photo wait until the endpoint has removed the file)
  delete from public.scan_corrections where created_at < now() - interval '12 months' and photo_path is null;

  select count(*)::int into v_today from public.scan_corrections
   where user_id = p_user_id and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if v_today >= 30 then raise exception 'apex:daily_limit'; end if;
  select count(*)::int into v_for_card from public.scan_corrections where card_id = p_card_id and action = 'correct';

  if p_action = 'revert' then
    delete from public.card_identity where card_id = p_card_id returning * into v_ident;
    if not found then raise exception 'apex:nothing_to_revert'; end if;
    insert into public.scan_corrections (scan_id, card_id, user_id, action, ai_make, ai_model, ai_level)
    values (v_card.image_hash, p_card_id, p_user_id, 'revert', v_card.make, v_card.model,
            coalesce(v_card.specs ->> 'specificityLevel', case when coalesce(v_card.model, '') = '' then 'make' else 'model' end));
    return jsonb_build_object('ok', true, 'identity_source', 'ai', 'identity', null,
      'corrections_left_for_card', greatest(0, 3 - v_for_card), 'corrections_left_today', greatest(0, 29 - v_today));
  end if;

  if v_for_card >= 3 then raise exception 'apex:card_limit'; end if;
  if v_make is null then raise exception 'apex:invalid_name'; end if;
  if v_other then
    if char_length(v_make) > 40 then raise exception 'apex:invalid_name'; end if;
    v_model := ''; v_gen := null; v_reg := null;
  else
    if v_model = '' or char_length(v_make) > 60 or char_length(v_model) > 60 or char_length(coalesce(v_gen, '')) > 60
       or char_length(coalesce(v_reg, '')) > 80 then
      raise exception 'apex:invalid_name';
    end if;
  end if;
  if public.apex_is_profane(v_make) or public.apex_is_profane(v_model) or public.apex_is_profane(v_gen) then
    raise exception 'apex:profanity';
  end if;
  if p_photo_path is not null and public.apex_is_adult(p_user_id) and p_photo_path like p_user_id::text || '/%' then
    v_photo := p_photo_path;
  end if;

  insert into public.card_identity (card_id, user_id, make, model, generation, registry_id, is_other, updated_at)
  values (p_card_id, p_user_id, v_make, v_model, v_gen, v_reg, v_other, now())
  on conflict (card_id) do update set make = excluded.make, model = excluded.model, generation = excluded.generation,
    registry_id = excluded.registry_id, is_other = excluded.is_other, updated_at = now();
  insert into public.scan_corrections (scan_id, card_id, user_id, action, ai_make, ai_model, ai_level,
    user_make, user_model, user_generation, is_other, photo_shared, photo_path)
  values (v_card.image_hash, p_card_id, p_user_id, 'correct', v_card.make, v_card.model,
    coalesce(v_card.specs ->> 'specificityLevel', case when coalesce(v_card.model, '') = '' then 'make' else 'model' end),
    v_make, nullif(v_model, ''), v_gen, v_other, v_photo is not null, v_photo);
  return jsonb_build_object('ok', true, 'identity_source', 'user',
    'identity', jsonb_build_object('make', v_make, 'model', v_model, 'generation', v_gen, 'registry_id', v_reg, 'is_other', v_other),
    'photo_stored', v_photo is not null,
    'corrections_left_for_card', greatest(0, 2 - v_for_card), 'corrections_left_today', greatest(0, 29 - v_today));
end $$;
revoke all on function public.apex_card_correction(uuid, uuid, text, text, text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.apex_card_correction(uuid, uuid, text, text, text, text, text, boolean, text) to service_role;

-- Photos past 12 months: the endpoint removes the file, then clears the path (the row then goes on the next purge).
create or replace function public.apex_expired_correction_photos(p_limit integer default 100)
returns setof text language sql stable security definer set search_path = public, pg_temp as $$
  select photo_path from public.scan_corrections
   where photo_path is not null and created_at < now() - interval '12 months'
   order by created_at limit greatest(1, least(coalesce(p_limit, 100), 500)) $$;
create or replace function public.apex_clear_correction_photo(p_path text)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.scan_corrections set photo_path = null where photo_path = p_path $$;
create or replace function public.apex_purge_old_corrections()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  delete from public.scan_corrections where created_at < now() - interval '12 months' and photo_path is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.apex_expired_correction_photos(integer) from public, anon, authenticated;
revoke all on function public.apex_clear_correction_photo(text) from public, anon, authenticated;
revoke all on function public.apex_purge_old_corrections() from public, anon, authenticated;
grant execute on function public.apex_expired_correction_photos(integer) to service_role;
grant execute on function public.apex_clear_correction_photo(text) to service_role;
grant execute on function public.apex_purge_old_corrections() to service_role;

-- 5. card reward lock ---------------------------------------------------------------------------------------------
create or replace function public.apex_garage_reward_lock()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_old  jsonb := to_jsonb(old);
  v_keep jsonb;
begin
  -- Only direct calls from the app (PostgREST roles). Security-definer functions run as their owner and the service
  -- role is its own role, so record_car_scan, moderation and admin tools are not affected.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  select coalesce(jsonb_object_agg(k, v_old -> k), '{}'::jsonb) into v_keep
    from unnest(array['make', 'model', 'rarity', 'xp_earned', 'xp_awarded']) k
   where v_old ? k;
  new := jsonb_populate_record(new, v_keep);
  return new;
end $$;
revoke all on function public.apex_garage_reward_lock() from public, anon, authenticated;
drop trigger if exists aa_apex_garage_reward_lock on public.garage;
create trigger aa_apex_garage_reward_lock
  before update on public.garage
  for each row execute function public.apex_garage_reward_lock();

-- 6. private bucket for opted-in correction photos (only when Supabase Storage is present) -------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('correction-photos', 'correction-photos', false)
      on conflict (id) do update set public = false;
    execute 'drop policy if exists "apex_correction_photos_admin_read" on storage.objects';
    execute $p$create policy "apex_correction_photos_admin_read" on storage.objects for select to authenticated
      using (bucket_id = 'correction-photos' and public.apex_is_admin())$p$;
  end if;
end $$;

-- 7. optional daily purge (only when pg_cron is installed; it is on the live project)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('apex_purge_old_corrections', '17 3 * * *', 'select public.apex_purge_old_corrections()');
  end if;
end $$;

commit;

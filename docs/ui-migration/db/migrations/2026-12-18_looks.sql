-- Apex: Looks, animated profile banners and avatar decorations (2026-12-18, DECISIONS D62). Owner applies; Claude never
-- does. Guide: ../APPLY_looks.md. Test (offline, PGlite): scripts/ui-migration/test-looks-sql.mjs.
--
-- What it adds:
--   * cosmetic_items: the 36 looks (17 free, 19 Pro) and the goal that unlocks each free one. Server-only (no API
--     access); the app carries the same list in src/features/looks/catalog.ts (scripts/ui-migration/test-looks.ts
--     checks that the two agree).
--   * user_cosmetics: which free looks a user has earned. Server-only; claim_looks() returns them.
--   * profiles.equipped_banner, profiles.equipped_avatar_fx, profiles.cover_card_id. NOT readable through the API
--     (no column grant: since 2026-12-08 a new profiles column is private until a migration grants it). Other people's
--     looks are read only through profile_looks(); your own through claim_looks() / get_my_profile().
--     apex_profile_guard keeps the app from writing them directly; only the functions below do.
--   * claim_looks(): grants every free look whose goal the caller meets now, checked here from their own data (cards,
--     best rarity, cities, accepted friends, rank). Earned looks are kept. Returns owned, new and equipped.
--   * equip_look(slot, item): 'banner' | 'fx'; null takes it off. A free look must be earned; a Pro look needs Apex Pro
--     now (apex_pro_active).
--   * set_profile_cover(card): one of the caller's own cards as the profile cover photo; null = the rarest find again.
--   * profile_looks(user_ids): up to 200 users at once, what each profile shows. A Pro look reads as none once that
--     user's Pro has ended (it comes back if they renew); blocked users (either way) are left out; the cover card id
--     only when the caller may see that user's collection (apex_can_see_collection). The card itself is then read
--     through the garage RLS as usual.
--
-- Needs (checked below, the file stops with a message otherwise): cost_guards (apex_pro_active, apex_profile_guard),
-- moderation (apex_blocked_with_me), Update 1 ranks + profile_settings (profiles.rank, apex_can_see_collection).
-- Rank goals unlock as the rank moves, so they need 2026-12-12_rank_points_sync.sql (4c) to be useful.
-- Rollback: 2026-12-18_looks_rollback.sql (removes all of it, including who earned and equipped what).
begin;

-- 0. Preconditions ------------------------------------------------------------------------------------------------
do $$
declare
  v_missing text := '';
begin
  if to_regprocedure('public.apex_pro_active(uuid[])') is null then v_missing := v_missing || ' apex_pro_active(uuid[])'; end if;
  if to_regprocedure('public.apex_blocked_with_me(uuid)') is null then v_missing := v_missing || ' apex_blocked_with_me(uuid)'; end if;
  if to_regprocedure('public.apex_can_see_collection(uuid)') is null then v_missing := v_missing || ' apex_can_see_collection(uuid)'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'rank') then
    v_missing := v_missing || ' profiles.rank';
  end if;
  if v_missing <> '' then
    raise exception 'apex looks: apply these first:%', v_missing;
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'aa_apex_profile_guard') then
    raise exception 'apex looks: apex_profile_guard (cost_guards) is not on profiles';
  end if;
  if to_regclass('public.cosmetic_items') is not null and not exists (
       select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cosmetic_items' and column_name = 'look_set') then
    raise exception 'apex looks: a different public.cosmetic_items table already exists';
  end if;
end
$$;

-- 1. The catalogue ------------------------------------------------------------------------------------------------
create table if not exists public.cosmetic_items (
  id       text primary key check (id ~ '^[a-z][a-z0-9]{1,23}$'),
  kind     text not null check (kind in ('fx', 'banner')),
  look_set text not null check (look_set in ('free', 'pro')),
  tier     text not null check (tier in ('Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic')),
  goal     jsonb not null check (jsonb_typeof(goal) = 'object' and goal ? 'kind'),
  active   boolean not null default true,
  sort     smallint not null default 0
);
alter table public.cosmetic_items enable row level security;
revoke all on public.cosmetic_items from public, anon, authenticated;

insert into public.cosmetic_items (id, kind, look_set, tier, goal, sort) values
  -- free avatar effects
  ('lap',       'fx',     'free', 'Common',    '{"kind":"free"}',                    1),
  ('tread',     'fx',     'free', 'Uncommon',  '{"kind":"spots","n":10}',            2),
  ('check',     'fx',     'free', 'Uncommon',  '{"kind":"rank","rank":"Spotter"}',   3),
  ('finder',    'fx',     'free', 'Rare',      '{"kind":"spots","n":50}',            4),
  ('orbit',     'fx',     'free', 'Rare',      '{"kind":"rarity","tier":"Epic"}',    5),
  ('sonar',     'fx',     'free', 'Epic',      '{"kind":"friends","n":5}',           6),
  ('rev',       'fx',     'free', 'Epic',      '{"kind":"rank","rank":"Tracker"}',   7),
  ('pin',       'fx',     'free', 'Legendary', '{"kind":"rarity","tier":"Legendary"}', 8),
  ('apex',      'fx',     'free', 'Mythic',    '{"kind":"rarity","tier":"Mythic"}',  9),
  -- free banners
  ('lanes',     'banner', 'free', 'Common',    '{"kind":"free"}',                    1),
  ('flag',      'banner', 'free', 'Uncommon',  '{"kind":"spots","n":25}',            2),
  ('contour',   'banner', 'free', 'Rare',      '{"kind":"cities","n":3}',            3),
  ('speed',     'banner', 'free', 'Rare',      '{"kind":"spots","n":100}',           4),
  ('lights',    'banner', 'free', 'Epic',      '{"kind":"rank","rank":"Hunter"}',    5),
  ('circuit',   'banner', 'free', 'Epic',      '{"kind":"rank","rank":"Ace"}',       6),
  ('pinstripe', 'banner', 'free', 'Legendary', '{"kind":"rarity","tier":"Legendary"}', 7),
  ('apexline',  'banner', 'free', 'Mythic',    '{"kind":"rarity","tier":"Mythic"}',  8),
  -- Pro avatar decorations (included with Apex Pro while subscribed)
  ('drift',     'fx',     'pro',  'Legendary', '{"kind":"pro"}', 21),
  ('nitro',     'fx',     'pro',  'Mythic',    '{"kind":"pro"}', 22),
  ('turbo',     'fx',     'pro',  'Epic',      '{"kind":"pro"}', 23),
  ('pursuit',   'fx',     'pro',  'Epic',      '{"kind":"pro"}', 24),
  ('podium',    'fx',     'pro',  'Legendary', '{"kind":"pro"}', 25),
  ('holo',      'fx',     'pro',  'Mythic',    '{"kind":"pro"}', 26),
  ('premiere',  'fx',     'pro',  'Epic',      '{"kind":"pro"}', 27),
  ('aura',      'fx',     'pro',  'Mythic',    '{"kind":"pro"}', 28),
  ('wheelman',  'fx',     'pro',  'Legendary', '{"kind":"pro"}', 29),
  ('redline',   'fx',     'pro',  'Epic',      '{"kind":"pro"}', 30),
  -- Pro banners
  ('highway',   'banner', 'pro',  'Epic',      '{"kind":"pro"}', 21),
  ('synthwave', 'banner', 'pro',  'Legendary', '{"kind":"pro"}', 22),
  ('nightdrive','banner', 'pro',  'Mythic',    '{"kind":"pro"}', 23),
  ('digidash',  'banner', 'pro',  'Legendary', '{"kind":"pro"}', 24),
  ('launch',    'banner', 'pro',  'Epic',      '{"kind":"pro"}', 25),
  ('burnout',   'banner', 'pro',  'Legendary', '{"kind":"pro"}', 26),
  ('rain',      'banner', 'pro',  'Epic',      '{"kind":"pro"}', 27),
  ('golden',    'banner', 'pro',  'Legendary', '{"kind":"pro"}', 28),
  ('ascension', 'banner', 'pro',  'Mythic',    '{"kind":"pro"}', 29)
on conflict (id) do update set kind = excluded.kind, look_set = excluded.look_set, tier = excluded.tier,
  goal = excluded.goal, sort = excluded.sort;

-- 2. Earned looks ---------------------------------------------------------------------------------------------------
create table if not exists public.user_cosmetics (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  item_id    text not null references public.cosmetic_items (id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.user_cosmetics enable row level security;
revoke all on public.user_cosmetics from public, anon, authenticated;

-- 3. What a profile wears -------------------------------------------------------------------------------------------
alter table public.profiles
  add column if not exists equipped_banner    text references public.cosmetic_items (id) on delete set null,
  add column if not exists equipped_avatar_fx text references public.cosmetic_items (id) on delete set null,
  add column if not exists cover_card_id      uuid references public.garage (id) on delete set null;
-- a card delete looks up profiles.cover_card_id (the foreign key's on delete set null)
create index if not exists profiles_cover_card_id_idx on public.profiles (cover_card_id) where cover_card_id is not null;

-- 4. Functions ------------------------------------------------------------------------------------------------------
-- The facts a goal is checked against, for one user (server side only: no grant).
create or replace function public.apex_look_facts(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'spots',   (select count(*) from public.garage g where g.user_id = p_user),
    'best',    (select coalesce(max(case lower(btrim(coalesce(g.rarity, ''))) when 'mythic' then 6 when 'legendary' then 5
                  when 'epic' then 4 when 'rare' then 3 when 'uncommon' then 2 else 1 end), 0)
                  from public.garage g where g.user_id = p_user),
    'cities',  (select count(distinct (lower(btrim(g.city)), lower(btrim(coalesce(g.country, '')))))
                  from public.garage g where g.user_id = p_user and nullif(btrim(coalesce(g.city, '')), '') is not null),
    'friends', (select count(distinct case when f.sender_id = p_user then f.receiver_id else f.sender_id end)
                  from public.friend_requests f
                 where f.status = 'accepted' and (f.sender_id = p_user or f.receiver_id = p_user)),
    'rank',    (select coalesce(array_position(array['Rookie', 'Spotter', 'Hunter', 'Tracker', 'Ace', 'Elite', 'Legend', 'Apex'], p.rank), 0)
                  from public.profiles p where p.id = p_user))
$$;
revoke all on function public.apex_look_facts(uuid) from public, anon, authenticated;

create or replace function public.apex_look_goal_met(p_goal jsonb, p_facts jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(case p_goal ->> 'kind'
    when 'free'    then true
    when 'spots'   then (p_facts ->> 'spots')::int   >= (p_goal ->> 'n')::int
    when 'cities'  then (p_facts ->> 'cities')::int  >= (p_goal ->> 'n')::int
    when 'friends' then (p_facts ->> 'friends')::int >= (p_goal ->> 'n')::int
    when 'rarity'  then (p_facts ->> 'best')::int >= case lower(p_goal ->> 'tier') when 'epic' then 4 when 'legendary' then 5
                                                       when 'mythic' then 6 else 99 end
    when 'rank'    then (p_facts ->> 'rank')::int >= coalesce(array_position(
                          array['Rookie', 'Spotter', 'Hunter', 'Tracker', 'Ace', 'Elite', 'Legend', 'Apex'], p_goal ->> 'rank'), 99)
    else false end, false)
$$;
revoke all on function public.apex_look_goal_met(jsonb, jsonb) from public, anon, authenticated;

-- Grants every free look the caller has earned; returns { owned, new, equipped: { banner, fx, cover } }.
create or replace function public.claim_looks()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_facts jsonb;
  v_new   text[];
  v_prof  record;
begin
  if v_user is null then
    raise exception 'apex looks: sign in first' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_user) then
    raise exception 'apex looks: no profile' using errcode = 'P0002';
  end if;
  v_facts := public.apex_look_facts(v_user);
  with ins as (
    insert into public.user_cosmetics (user_id, item_id)
    select v_user, c.id from public.cosmetic_items c
     where c.active and c.look_set = 'free' and public.apex_look_goal_met(c.goal, v_facts)
    on conflict do nothing
    returning item_id)
  select coalesce(array_agg(item_id order by item_id), '{}') into v_new from ins;
  select p.equipped_banner, p.equipped_avatar_fx, p.cover_card_id into v_prof from public.profiles p where p.id = v_user;
  return jsonb_build_object(
    'owned', coalesce((select jsonb_agg(u.item_id order by u.item_id) from public.user_cosmetics u
                        join public.cosmetic_items c on c.id = u.item_id and c.active
                       where u.user_id = v_user), '[]'::jsonb),
    'new', to_jsonb(v_new),
    'equipped', jsonb_build_object('banner', v_prof.equipped_banner, 'fx', v_prof.equipped_avatar_fx, 'cover', v_prof.cover_card_id));
end
$$;
revoke all on function public.claim_looks() from public, anon;
grant execute on function public.claim_looks() to authenticated;

-- Puts a look on (or, with null, takes it off). Errors: 22023 bad slot / item for that slot, 42501 not earned / not Pro.
create or replace function public.equip_look(p_slot text, p_item text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_item public.cosmetic_items;
begin
  if v_user is null then
    raise exception 'apex looks: sign in first' using errcode = '28000';
  end if;
  if p_slot is null or p_slot not in ('banner', 'fx') then
    raise exception 'apex looks: slot must be banner or fx' using errcode = '22023';
  end if;
  if p_item is not null then
    select * into v_item from public.cosmetic_items c where c.id = p_item and c.active;
    if not found or v_item.kind <> p_slot then
      raise exception 'apex looks: % is not a % look', p_item, p_slot using errcode = '22023';
    end if;
    if v_item.look_set = 'pro' then
      if not exists (select 1 from public.apex_pro_active(array[v_user]) a) then
        raise exception 'apex looks: % comes with Apex Pro', p_item using errcode = '42501';
      end if;
    elsif not exists (select 1 from public.user_cosmetics u where u.user_id = v_user and u.item_id = p_item) then
      raise exception 'apex looks: % is not earned yet', p_item using errcode = '42501';
    end if;
  end if;
  if p_slot = 'banner' then
    update public.profiles set equipped_banner = p_item where id = v_user;
  else
    update public.profiles set equipped_avatar_fx = p_item where id = v_user;
  end if;
  if not found then
    raise exception 'apex looks: no profile' using errcode = 'P0002';
  end if;
  return jsonb_build_object('slot', p_slot, 'item', p_item);
end
$$;
revoke all on function public.equip_look(text, text) from public, anon;
grant execute on function public.equip_look(text, text) to authenticated;

-- One of the caller's own cards as their cover photo; null = back to the rarest find.
create or replace function public.set_profile_cover(p_card uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'apex looks: sign in first' using errcode = '28000';
  end if;
  if p_card is not null and not exists (select 1 from public.garage g where g.id = p_card and g.user_id = v_user) then
    raise exception 'apex looks: not one of your cards' using errcode = '42501';
  end if;
  update public.profiles set cover_card_id = p_card where id = v_user;
  if not found then
    raise exception 'apex looks: no profile' using errcode = 'P0002';
  end if;
  return jsonb_build_object('cover', p_card);
end
$$;
revoke all on function public.set_profile_cover(uuid) from public, anon;
grant execute on function public.set_profile_cover(uuid) to authenticated;

-- What each profile shows, for up to 200 users at once. Users with nothing on are left out.
create or replace function public.profile_looks(p_user_ids uuid[])
returns table (user_id uuid, banner text, avatar_fx text, cover_card_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with ids as (
    select distinct u.id from unnest((coalesce(p_user_ids, '{}'))[1:200]) as u(id) where u.id is not null),
  pro as (
    select a as id from public.apex_pro_active(array(select ids.id from ids)) as a)
  select p.id,
         case when b.id is null then null when b.look_set = 'pro' and p.id not in (select pro.id from pro) then null else b.id end,
         case when f.id is null then null when f.look_set = 'pro' and p.id not in (select pro.id from pro) then null else f.id end,
         case when p.cover_card_id is not null and public.apex_can_see_collection(p.id) then p.cover_card_id end
    from ids
    join public.profiles p on p.id = ids.id
    left join public.cosmetic_items b on b.id = p.equipped_banner and b.active and b.kind = 'banner'
    left join public.cosmetic_items f on f.id = p.equipped_avatar_fx and f.active and f.kind = 'fx'
   where (p.equipped_banner is not null or p.equipped_avatar_fx is not null or p.cover_card_id is not null)
     and not public.apex_blocked_with_me(p.id)
$$;
revoke all on function public.profile_looks(uuid[]) from public;
grant execute on function public.profile_looks(uuid[]) to anon, authenticated;

-- 5. Self-check ---------------------------------------------------------------------------------------------------
do $$
declare
  v_role text;
  v_col  text;
begin
  if (select count(*) from public.cosmetic_items) < 36 then
    raise exception 'apex looks: catalogue not seeded';
  end if;
  foreach v_role in array array['anon', 'authenticated'] loop
    if has_table_privilege(v_role, 'public.cosmetic_items', 'select') or has_table_privilege(v_role, 'public.user_cosmetics', 'select')
       or has_table_privilege(v_role, 'public.user_cosmetics', 'insert') then
      raise exception 'apex looks: % can reach the looks tables directly', v_role;
    end if;
    foreach v_col in array array['equipped_banner', 'equipped_avatar_fx', 'cover_card_id'] loop
      if has_column_privilege(v_role, 'public.profiles', v_col, 'select') and not has_table_privilege(v_role, 'public.profiles', 'select') then
        raise exception 'apex looks: % can read profiles.%', v_role, v_col;
      end if;
    end loop;
    if has_function_privilege(v_role, 'public.apex_look_facts(uuid)', 'execute') then
      raise exception 'apex looks: % can run apex_look_facts', v_role;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.claim_looks()', 'execute') or has_function_privilege('anon', 'public.equip_look(text, text)', 'execute')
     or has_function_privilege('anon', 'public.set_profile_cover(uuid)', 'execute') then
    raise exception 'apex looks: anon can change looks';
  end if;
end
$$;

commit;

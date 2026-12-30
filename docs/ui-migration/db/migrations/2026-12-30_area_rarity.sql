-- Area rarity v1 (branch rarity/area-rarity). NOT APPLIED by the app or by Claude. The owner applies it:
-- docs/ui-migration/db/APPLY_area_rarity.md. Undo: 2026-12-30_area_rarity_rollback.sql.
-- Needs: 2026-12-22_claude_scan.sql (claude_answers, claude_record_outside, record_car_scan branch 4b2).
--
-- What it does
--   Every card gets a rarity for the area it was spotted in, from the first scan, for every car:
--     area   = the card's country, else the player's profile country (most cards say 'Global' today).
--     prior  = the world tier moved by the area's car market (rarity_markets), by brands that are sold only in some
--              countries (rarity_make_footprint) and by a few models (rarity_area_models). At most 2 tiers either way.
--              A Mythic car stays Mythic; a Legendary car drops at most to Epic; only a Mythic car is ever Mythic.
--     sightings = once an area has 200 weighted sightings from 15 players, a car seen 3x more often there than in the
--              rest of the world moves 1 tier commoner (3x less often: 1 tier rarer), never more than 2 tiers from the
--              world tier in all. One player counts at most 3 times per car and area.
--   XP keeps the world tier's base and the documented local bonus (0.90x to 1.50x).
--   5. PROTECTED EDIT: record_car_scan (same arguments, new body; the old body is kept in apex_function_backups).
--   6. PROTECTED EDIT: claude_record_outside gets an optional p_country, so the scanner can show the area tier.
-- Stops with "nothing changed" if the live functions are not the versions this was written against.
begin;

-- 0. Guards ------------------------------------------------------------------------------------------------------------
create table if not exists public.apex_function_backups (
  name     text primary key,
  def      text not null,
  saved_at timestamptz not null default now()
);
alter table public.apex_function_backups enable row level security;
revoke all on public.apex_function_backups from public, anon, authenticated;
grant all on public.apex_function_backups to service_role;

do $$
declare
  v_rcs text := md5(replace(coalesce((select prosrc from pg_proc where oid = to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)')), ''), E'\r', ''));
  v_cro text := md5(replace(coalesce((select prosrc from pg_proc where oid = to_regprocedure('public.claude_record_outside(text,text,text,text,text,text)')), ''), E'\r', ''));
begin
  if to_regclass('public.claude_answers') is null or to_regprocedure('public.apex_outside_rarity(text,text,text)') is null then
    raise exception 'area_rarity stopped, nothing changed: apply 2026-12-22_claude_scan.sql first';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'country') then
    raise exception 'area_rarity stopped, nothing changed: profiles.country is missing';
  end if;
  if exists (select 1 from public.apex_function_backups where name = 'record_car_scan') then
    raise notice 'apex: area_rarity already applied, refreshing tables and functions only';
  elsif v_rcs <> 'be1535cbda42a6d1369d3b7ad04300f2' then
    raise exception 'area_rarity stopped, nothing changed: the live record_car_scan is not the 2026-12-22 claude_scan version. Send Claude this message.';
  elsif v_cro <> 'a4d2dbc49d68067af0edb3548100fc4c' then
    raise exception 'area_rarity stopped, nothing changed: the live claude_record_outside is not the 2026-12-22 version. Send Claude this message.';
  else
    insert into public.apex_function_backups (name, def) values
      ('record_car_scan', pg_get_functiondef(to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)'))),
      ('claude_record_outside', pg_get_functiondef(to_regprocedure('public.claude_record_outside(text,text,text,text,text,text)')));
  end if;
end $$;

-- 1. Areas -------------------------------------------------------------------------------------------------------------
-- market: how often premium (world Uncommon / Rare) and exotic (world Epic and up) cars are seen there.
create table if not exists public.rarity_markets (
  market        text primary key,
  premium_shift integer not null check (premium_shift between -2 and 2),
  exotic_shift  integer not null check (exotic_shift between -2 and 2),
  note          text
);
insert into public.rarity_markets (market, premium_shift, exotic_shift, note) values
  ('high',   -1, -1, 'supercar capitals: premium and exotic cars are an everyday sight'),
  ('west',    0,  0, 'large rich markets: the world tier'),
  ('middle',  0,  1, 'premium cars are normal, exotics are scarce'),
  ('lower',   1,  1, 'premium and exotic cars are both scarce')
on conflict (market) do nothing;

-- area: ISO 3166 two letters, lower case. groups: regions that rarity_make_footprint and rarity_area_models can name.
create table if not exists public.rarity_areas (
  area   text primary key check (area ~ '^[a-z]{2}$'),
  name   text not null,
  market text not null references public.rarity_markets (market),
  groups text[] not null default '{}'
);
insert into public.rarity_areas (area, name, market, groups) values
  -- high
  ('hk','Hong Kong','high','{}'), ('mo','Macao','high','{}'), ('ae','United Arab Emirates','high','{gcc}'),
  ('qa','Qatar','high','{gcc}'), ('kw','Kuwait','high','{gcc}'), ('bh','Bahrain','high','{gcc}'),
  ('mc','Monaco','high','{eu}'), ('sg','Singapore','high','{asean}'), ('lu','Luxembourg','high','{eu}'),
  -- west
  ('us','United States','west','{na}'), ('ca','Canada','west','{na}'), ('gb','United Kingdom','west','{eu}'),
  ('ie','Ireland','west','{eu}'), ('de','Germany','west','{eu}'), ('fr','France','west','{eu}'), ('it','Italy','west','{eu}'),
  ('es','Spain','west','{eu}'), ('pt','Portugal','west','{eu}'), ('nl','Netherlands','west','{eu}'), ('be','Belgium','west','{eu}'),
  ('ch','Switzerland','west','{eu}'), ('at','Austria','west','{eu}'), ('se','Sweden','west','{eu}'), ('no','Norway','west','{eu}'),
  ('dk','Denmark','west','{eu}'), ('fi','Finland','west','{eu}'), ('is','Iceland','west','{eu}'), ('cy','Cyprus','west','{eu}'),
  ('mt','Malta','west','{eu}'), ('li','Liechtenstein','west','{eu}'), ('au','Australia','west','{anz}'), ('nz','New Zealand','west','{anz}'),
  ('jp','Japan','west','{}'), ('kr','South Korea','west','{}'), ('tw','Taiwan','west','{}'), ('il','Israel','west','{}'),
  ('sa','Saudi Arabia','west','{gcc}'), ('om','Oman','west','{gcc}'), ('cn','China','west','{}'),
  -- middle
  ('cz','Czechia','middle','{eu}'), ('sk','Slovakia','middle','{eu}'), ('pl','Poland','middle','{eu}'), ('hu','Hungary','middle','{eu}'),
  ('ro','Romania','middle','{eu}'), ('bg','Bulgaria','middle','{eu}'), ('gr','Greece','middle','{eu}'), ('hr','Croatia','middle','{eu}'),
  ('si','Slovenia','middle','{eu}'), ('rs','Serbia','middle','{eu}'), ('ba','Bosnia and Herzegovina','middle','{eu}'),
  ('me','Montenegro','middle','{eu}'), ('mk','North Macedonia','middle','{eu}'), ('al','Albania','middle','{eu}'),
  ('lt','Lithuania','middle','{eu}'), ('lv','Latvia','middle','{eu}'), ('ee','Estonia','middle','{eu}'), ('tr','Turkiye','middle','{eu}'),
  ('md','Moldova','middle','{eu,cis}'), ('ua','Ukraine','middle','{cis}'), ('ru','Russia','middle','{cis}'), ('by','Belarus','middle','{cis}'),
  ('kz','Kazakhstan','middle','{cis}'), ('ge','Georgia','middle','{cis}'), ('az','Azerbaijan','middle','{cis}'), ('am','Armenia','middle','{cis}'),
  ('za','South Africa','middle','{}'), ('mu','Mauritius','middle','{}'), ('sc','Seychelles','middle','{}'),
  ('my','Malaysia','middle','{asean}'), ('th','Thailand','middle','{asean}'), ('bn','Brunei','middle','{asean}'),
  ('mx','Mexico','middle','{na}'), ('br','Brazil','middle','{}'), ('ar','Argentina','middle','{}'), ('cl','Chile','middle','{}'),
  ('uy','Uruguay','middle','{}'), ('pa','Panama','middle','{}'), ('cr','Costa Rica','middle','{}'), ('co','Colombia','middle','{}'),
  ('pe','Peru','middle','{}'), ('ec','Ecuador','middle','{}'), ('do','Dominican Republic','middle','{}'), ('cw','Curacao','middle','{}'),
  ('lc','Saint Lucia','middle','{}'), ('gu','Guam','middle','{}'), ('lb','Lebanon','middle','{}'), ('jo','Jordan','middle','{}'),
  ('ma','Morocco','middle','{}'), ('dz','Algeria','middle','{}'), ('tn','Tunisia','middle','{}'),
  -- lower
  ('in','India','lower','{sas}'), ('pk','Pakistan','lower','{sas}'), ('bd','Bangladesh','lower','{sas}'), ('lk','Sri Lanka','lower','{sas}'),
  ('np','Nepal','lower','{sas}'), ('bt','Bhutan','lower','{sas}'), ('id','Indonesia','lower','{asean}'), ('ph','Philippines','lower','{asean}'),
  ('vn','Viet Nam','lower','{asean}'), ('kh','Cambodia','lower','{asean}'), ('la','Laos','lower','{asean}'), ('mm','Myanmar','lower','{asean}'),
  ('mn','Mongolia','lower','{}'), ('uz','Uzbekistan','lower','{cis}'), ('kg','Kyrgyzstan','lower','{cis}'), ('tj','Tajikistan','lower','{cis}'),
  ('ke','Kenya','lower','{}'), ('eg','Egypt','lower','{}'), ('ng','Nigeria','lower','{}'), ('gh','Ghana','lower','{}'), ('et','Ethiopia','lower','{}'),
  ('ug','Uganda','lower','{}'), ('tz','Tanzania','lower','{}'), ('mw','Malawi','lower','{}'), ('zm','Zambia','lower','{}'),
  ('mg','Madagascar','lower','{}'), ('na','Namibia','lower','{}'), ('zw','Zimbabwe','lower','{}'), ('mz','Mozambique','lower','{}'),
  ('iq','Iraq','lower','{}'), ('sy','Syria','lower','{}'), ('ye','Yemen','lower','{}'), ('ps','Palestine','lower','{}'), ('ir','Iran','lower','{}'),
  ('ve','Venezuela','lower','{}'), ('fj','Fiji','lower','{}'), ('pg','Papua New Guinea','lower','{}')
on conflict (area) do nothing;

-- Names the app and the profiles use (English, local and translated), lower case and trimmed.
create table if not exists public.rarity_area_alias (
  alias text primary key check (alias = lower(btrim(alias))),
  area  text not null references public.rarity_areas (area)
);
insert into public.rarity_area_alias (alias, area)
select lower(btrim(name)), area from public.rarity_areas
on conflict (alias) do nothing;
insert into public.rarity_area_alias (alias, area) values
  ('united states of america','us'), ('usa','us'), ('u.s.a.','us'), ('america','us'), ('stati uniti d''america','us'),
  ('estados unidos da américa','us'), ('estados unidos de américa','us'), ('estados unidos','us'),
  ('united kingdom of great britain and northern ireland','gb'), ('uk','gb'), ('great britain','gb'), ('england','gb'),
  ('scotland','gb'), ('wales','gb'), ('northern ireland','gb'),
  ('česko','cz'), ('czech republic','cz'), ('slovensko','sk'), ('polska','pl'), ('magyarország','hu'), ('románia','ro'),
  ('românia','ro'), ('ελλάδα','gr'), ('hrvatska','hr'), ('србија','rs'), ('црна гора','me'), ('latvija','lv'),
  ('deutschland','de'), ('italia','it'), ('españa','es'), ('nederland','nl'), ('belgië','be'), ('suomi','fi'), ('sverige','se'),
  ('türkiye','tr'), ('turkey','tr'), ('szlovákia','sk'),
  ('sudafrica','za'), ('südafrika','za'), ('africa de sud','za'), ('afrique du sud','za'), ('güney afrika','za'),
  ('áfrica do sul','za'), ('zuid-afrika','za'), ('جنوب أفريقيا','za'), ('νότια αφρική','za'), ('sudáfrica','za'),
  ('jižní afrika','za'), ('republika południowej afryki','za'), ('južná afrika','za'), ('јужна африка','za'),
  ('แอฟริกาใต้','za'), ('南非','za'), ('dél-afrika','za'), ('남아프리카 공화국','za'), ('afrika selatan','za'),
  ('южная африка','za'), ('דרום אפריקה','za'),
  ('ישראל','il'), ('korea','kr'), ('republic of korea','kr'), ('대한민국','kr'), ('singapour','sg'), ('马来西亚','my'),
  ('brasil','br'), ('perú','pe'), ('oʻzbekiston','uz'), ('tanzania, the united republic of','tz'),
  ('palestine, state of','ps'), ('syrian arab republic','sy'), ('russian federation','ru'), ('vietnam','vn'),
  ('uae','ae'), ('hong kong sar','hk'), ('hong kong sar china','hk'), ('香港','hk'), ('macau','mo'), ('turkiye','tr')
on conflict (alias) do nothing;

-- 2. Brands sold only in some places (mode 'only') or everywhere but some places (mode 'except') ------------------------
-- markets: area codes or group names. shift: tiers rarer where the brand is not sold.
create table if not exists public.rarity_make_footprint (
  make    text primary key check (make = public.apex_norm_make(make) and make <> ''),
  mode    text not null check (mode in ('only', 'except')),
  markets text[] not null,
  shift   integer not null check (shift between 1 and 2),
  note    text
);
insert into public.rarity_make_footprint (make, mode, markets, shift, note) values
  ('maruti',        'only',   '{sas}',            2, 'sold in South Asia'),
  ('maruti suzuki', 'only',   '{sas}',            2, 'sold in South Asia'),
  ('tata',          'only',   '{sas}',            2, 'passenger cars sold in South Asia'),
  ('mahindra',      'only',   '{sas,za,au,ke}',   2, null),
  ('force',         'only',   '{sas}',            2, null),
  ('hindustan',     'only',   '{in}',             2, null),
  ('premier',       'only',   '{in}',             2, null),
  ('perodua',       'only',   '{my,bn}',          2, null),
  ('proton',        'only',   '{my,bn,pk}',       2, null),
  ('dacia',         'only',   '{eu,ma,dz,tn}',    2, null),
  ('lada',          'only',   '{cis}',            2, null),
  ('uaz',           'only',   '{cis}',            2, null),
  ('gaz',           'only',   '{cis}',            2, null),
  ('zaz',           'only',   '{ua}',             2, null),
  ('holden',        'only',   '{anz}',            2, null),
  ('vauxhall',      'only',   '{gb}',             2, 'the Opel badge elsewhere'),
  ('opel',          'except', '{us,ca}',          2, null),
  ('skoda',         'except', '{us,ca}',          2, null),
  ('seat',          'except', '{us,ca}',          2, null),
  ('peugeot',       'except', '{us,ca}',          2, null),
  ('citroen',       'except', '{us,ca}',          2, null),
  ('renault',       'except', '{us,ca}',          2, null),
  ('ds',            'except', '{us,ca}',          1, null),
  ('cupra',         'except', '{us,ca}',          1, null),
  ('suzuki',        'except', '{us,ca}',          1, 'left the US in 2012'),
  ('byd',           'except', '{us,ca}',          2, null),
  ('chery',         'except', '{us,ca}',          2, null),
  ('geely',         'except', '{us,ca}',          2, null),
  ('great wall',    'except', '{us,ca}',          2, null),
  ('haval',         'except', '{us,ca}',          2, null),
  ('changan',       'except', '{us,ca}',          2, null),
  ('hongqi',        'only',   '{cn,gcc}',         1, null),
  ('daihatsu',      'only',   '{jp,id,my}',       1, null),
  ('buick',         'only',   '{na,cn}',          1, null),
  ('gmc',           'only',   '{na,gcc}',         1, null),
  ('ram',           'only',   '{na,gcc}',         1, null),
  ('lincoln',       'only',   '{na,cn,gcc}',      1, null),
  ('chrysler',      'only',   '{na}',             1, null),
  ('dodge',         'only',   '{na,gcc}',         1, null),
  ('acura',         'only',   '{na,cn}',          1, null)
on conflict (make) do nothing;

-- 3. Single models: scope is an area code or a group name; the model name matches as a prefix ("innova" = "innova crysta").
create table if not exists public.rarity_area_models (
  scope text not null,
  make  text not null check (make = public.apex_norm_make(make) and make <> ''),
  model text not null check (model = public.apex_norm_name(model) and model <> ''),
  shift integer not null check (shift between -2 and 2),
  note  text,
  primary key (scope, make, model)
);
insert into public.rarity_area_models (scope, make, model, shift, note)
select s.scope, m.make, m.model, m.shift, 'not sold in the US or Canada'
  from (values ('us'), ('ca')) s (scope)
 cross join (values ('toyota','hilux',2), ('toyota','fortuner',2), ('toyota','innova',2), ('ford','everest',2),
                    ('ford','endeavour',2), ('honda','city',2), ('hyundai','creta',2), ('volkswagen','polo',2),
                    ('nissan','navara',2)) m (make, model, shift)
on conflict (scope, make, model) do nothing;
insert into public.rarity_area_models (scope, make, model, shift, note) values
  ('sas', 'tesla', 'model', 2, 'Tesla only arrived in India in 2025'),
  ('sas', 'tesla', 'cybertruck', 2, 'not sold in South Asia')
on conflict (scope, make, model) do nothing;

-- 4. Sightings per country (server-only). car_key = normalised make|model.
create table if not exists public.rarity_area_sightings (
  area         text not null,
  car_key      text not null,
  weight       numeric(10,2) not null default 0,
  contributors integer not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (area, car_key)
);
create table if not exists public.rarity_area_contributions (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  area       text not null,
  car_key    text not null,
  card_id    uuid,
  weight     numeric(4,2) not null,
  created_at timestamptz not null default now()
);
create index if not exists rarity_area_contributions_user on public.rarity_area_contributions (user_id, area, car_key);
create index if not exists rarity_area_contributions_area on public.rarity_area_contributions (area, user_id);

do $$
declare t text;
begin
  foreach t in array array['rarity_markets','rarity_areas','rarity_area_alias','rarity_make_footprint','rarity_area_models',
                           'rarity_area_sightings','rarity_area_contributions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- 5. Functions ---------------------------------------------------------------------------------------------------------
-- A country name or two-letter code -> area, or null ('Global', 'Local Area', unknown names).
create or replace function public.apex_area_key(p text)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select a.area from public.rarity_area_alias a where a.alias = lower(btrim(coalesce(p, '')))),
    (select r.area from public.rarity_areas r where r.area = lower(btrim(coalesce(p, '')))))
$$;

create or replace function public.apex_car_key(p_make text, p_model text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select public.apex_norm_make(p_make) || '|' || public.apex_norm_name(p_model)
$$;

-- Is the area one of these codes or in one of these groups?
create or replace function public.apex_area_in(p_area text, p_markets text[])
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_area = any (p_markets)
      or exists (select 1 from public.rarity_areas r where r.area = p_area and r.groups && p_markets)
$$;

-- The tier of a car in an area. p_world: the world tier. p_max: the highest tier allowed (outside the catalogue the
-- scanner shows at most legendary). Returns {tier, prior, world, area, shift, sightings, reason}.
create or replace function public.apex_area_rarity(p_world text, p_make text, p_model text, p_area text, p_max text default 'mythic')
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  tiers  constant text[] := array['common','uncommon','rare','epic','legendary','mythic'];
  g      integer := coalesce(public.apex_tier_index(p_world), 1);
  cap    integer := coalesce(public.apex_tier_index(p_max), 6);
  v_make text := public.apex_norm_make(p_make);
  v_model text := public.apex_norm_name(p_model);
  v_car  text := public.apex_car_key(p_make, p_model);
  v_mkt  public.rarity_markets%rowtype;
  seg    integer := 0;
  mk     integer := 0;
  md     integer := 0;
  s      integer;
  p      integer;
  f      integer;
  b      integer := 0;
  a_tot  numeric; a_users integer; c_area numeric; c_world numeric; w_tot numeric; gs numeric; ls numeric; ratio numeric;
  why    text[] := '{}';
begin
  if p_area is null or not exists (select 1 from public.rarity_areas where area = p_area) then
    f := least(g, cap);
    return jsonb_build_object('tier', tiers[f], 'prior', tiers[f], 'world', tiers[g], 'area', null, 'shift', 0,
                              'sightings', false, 'reason', 'no_area');
  end if;

  select m.* into v_mkt from public.rarity_markets m join public.rarity_areas r on r.market = m.market where r.area = p_area;
  seg := case when g in (2, 3) then v_mkt.premium_shift when g >= 4 then v_mkt.exotic_shift else 0 end;
  if seg <> 0 then why := why || ('market_' || v_mkt.market); end if;

  select case when (fp.mode = 'only') <> public.apex_area_in(p_area, fp.markets) then fp.shift else 0 end
    into mk from public.rarity_make_footprint fp where fp.make = v_make;
  mk := coalesce(mk, 0);
  if mk <> 0 then why := why || 'brand_not_sold_here'::text; end if;

  select am.shift into md
    from public.rarity_area_models am
   where am.make = v_make and (v_model = am.model or v_model like am.model || ' %')
     and (am.scope = p_area or public.apex_area_in(p_area, array[am.scope]))
   order by (am.scope = p_area) desc, length(am.model) desc
   limit 1;
  md := coalesce(md, 0);
  if md <> 0 then why := why || 'model_rule'::text; end if;

  s := greatest(-2, least(2, seg + mk + md));
  p := g + s;
  if g = 6 then p := 6; end if;                 -- a Mythic car is Mythic everywhere before sightings
  if g = 5 then p := greatest(p, 4); end if;    -- a Legendary car drops at most to Epic
  if g < 6 then p := least(p, 5); end if;       -- only a Mythic car is Mythic
  p := greatest(1, least(6, p));

  -- sightings: only once the area has enough of them, and the car is known around the world
  select coalesce(sum(weight), 0) into a_tot from public.rarity_area_sightings where area = p_area;
  if a_tot >= 200 then
    select count(distinct user_id) into a_users from public.rarity_area_contributions where area = p_area;
    select coalesce(sum(weight), 0) into c_world from public.rarity_area_sightings where car_key = v_car;
    if a_users >= 15 and c_world >= 10 then
      select coalesce(sum(weight), 0) into w_tot from public.rarity_area_sightings;
      select coalesce(sum(weight), 0) into c_area from public.rarity_area_sightings where area = p_area and car_key = v_car;
      gs := c_world / w_tot;
      ls := (c_area + 50 * gs) / (a_tot + 50);
      ratio := ls / gs;
      b := case when ratio >= 3 then -1 when ratio <= 1.0 / 3 then 1 else 0 end;
      if b <> 0 then why := why || (case when b < 0 then 'seen_often_here' else 'seldom_seen_here' end); end if;
    end if;
  end if;

  f := p + b;
  f := greatest(g - 2, least(g + 2, f));       -- never more than 2 tiers from the world tier in all
  if g = 6 then f := greatest(f, 5); end if;
  if g = 5 then f := greatest(f, 4); end if;
  if g < 6 then f := least(f, 5); end if;
  f := greatest(1, least(cap, least(6, f)));
  return jsonb_build_object('tier', tiers[f], 'prior', tiers[least(p, cap)], 'world', tiers[g], 'area', p_area,
                            'shift', f - g, 'sightings', f <> least(p, cap),
                            'reason', case when cardinality(why) = 0 then 'world_tier' else array_to_string(why, ',') end);
end $$;

-- One sighting of a car in an area. A player counts at most 3 times per car and area (1, 0.71, 0.58, ...).
create or replace function public.apex_area_note_sighting(p_user uuid, p_area text, p_car text, p_card uuid)
returns numeric language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer; m numeric; w numeric;
begin
  if p_user is null or p_area is null or p_car is null or p_car like '|%' or p_car like '%|' then return 0; end if;
  select count(*), coalesce(sum(weight), 0) into n, m from public.rarity_area_contributions
   where user_id = p_user and area = p_area and car_key = p_car;
  if m >= 3 then return 0; end if;
  w := round(least(1.0 / sqrt((n + 1)::numeric), 3 - m), 2);
  insert into public.rarity_area_contributions (user_id, area, car_key, card_id, weight) values (p_user, p_area, p_car, p_card, w);
  insert into public.rarity_area_sightings (area, car_key, weight, contributors) values (p_area, p_car, w, 1)
  on conflict (area, car_key) do update
     set weight = rarity_area_sightings.weight + excluded.weight,
         contributors = rarity_area_sightings.contributors + (n = 0)::integer,
         updated_at = now();
  return w;
end $$;

do $$
declare f text;
begin
  foreach f in array array['apex_area_key(text)','apex_car_key(text,text)','apex_area_in(text,text[])',
                           'apex_area_rarity(text,text,text,text,text)','apex_area_note_sighting(uuid,text,text,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
-- 5. PROTECTED EDIT: record_car_scan (area rarity v1). The 2026-12-22 body is in apex_function_backups.
CREATE OR REPLACE FUNCTION public.record_car_scan(p_make text, p_model text, p_year_estimate text, p_color text, p_image_url text, p_city text DEFAULT 'Local Area'::text, p_country text DEFAULT 'Global'::text, p_latitude double precision DEFAULT NULL::double precision, p_longitude double precision DEFAULT NULL::double precision, p_horsepower integer DEFAULT 0, p_top_speed_kmh integer DEFAULT 0, p_caption text DEFAULT NULL::text, p_image_hash text DEFAULT NULL::text, p_canonical_vehicle_id text DEFAULT NULL::text, p_geography_bucket text DEFAULT NULL::text, p_scanner_status text DEFAULT 'identified'::text, p_ai_confidence double precision DEFAULT 0.95, p_local_rarity_enabled boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- area rarity v1 (2026-12-30): the card's tier is the tier of the car in its area (apex_area_rarity).
  v_user_id UUID;
  v_global_rarity TEXT;
  v_global_base_xp INTEGER;
  v_global_score INTEGER;
  v_global_prior NUMERIC;
  v_local_tier TEXT;
  v_local_score INTEGER;
  v_confidence_state TEXT := 'LOCAL_UNKNOWN';
  v_confidence_weight NUMERIC := 0.0;
  v_local_modifier NUMERIC := 1.0;
  v_local_bonus_xp INTEGER := 0;
  v_xp_earned INTEGER;
  v_old_xp INTEGER;
  v_new_xp INTEGER;
  v_new_level INTEGER;
  v_card_id UUID;
  v_card_number TEXT;
  v_last_scan_time TIMESTAMP WITH TIME ZONE;
  v_daily_scans INTEGER;
  v_daily_reset TIMESTAMP WITH TIME ZONE;
  v_duplicate_count INTEGER;
  v_user_row profiles%ROWTYPE;
  v_canonical_id TEXT;
  v_geo_bucket TEXT;
  v_coarse_area TEXT;
  v_dedupe_key TEXT;
  v_is_eligible_contribution BOOLEAN := false;
  v_user_prior_spots INTEGER := 0;
  v_user_cumulative_mass NUMERIC := 0.0;
  v_contributor_diminishing_factor NUMERIC := 1.0;
  v_contribution_weight NUMERIC := 1.0;
  v_is_first_contributor_sighting BOOLEAN := false;
  v_current_agg vehicle_local_rarity_aggregates%ROWTYPE;
  v_bucket_total_mass NUMERIC := 0.0;
  v_bucket_contributors INTEGER := 0;
  v_new_obs_count NUMERIC := 0.0;
  v_new_user_count INTEGER := 0;
  v_local_prevalence NUMERIC;
  v_prev_ratio NUMERIC;
  v_log_ratio NUMERIC;
  v_raw_local_score INTEGER;
  v_tier_delta INTEGER;
  v_decision_reason TEXT := 'Universal rarity applied';
  v_outside_rarity TEXT; -- window 10 (D59)
  v_claude_rarity TEXT; -- Haiku scanner
  v_recognition_source TEXT; -- window 10 (D64)
  v_in_catalogue BOOLEAN; -- window 10 (D64)
  v_area TEXT; -- area rarity v1
  v_area_result JSONB; -- area rarity v1
  v_card_tier TEXT; -- area rarity v1
BEGIN
  -- 1. Verify User Authentication
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required: User must be signed in to record a scan.';
  END IF;

  -- 2. Lock User Row for Concurrency Protection
  SELECT * INTO v_user_row 
  FROM profiles 
  WHERE id = v_user_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found for ID %', v_user_id;
  END IF;

  -- 3. Canonical Identifiers & Geography Setup
  v_canonical_id := COALESCE(
    p_canonical_vehicle_id, 
    lower(regexp_replace(trim(p_make || '-' || p_model), '[^a-zA-Z0-9]+', '-', 'g'))
  );
  v_geo_bucket := COALESCE(p_geography_bucket, 'global');
  v_coarse_area := COALESCE(p_city, 'Global Region');

  -- 4. Authoritative Universal Rarity & Baseline XP
  v_global_rarity := derive_authoritative_rarity(p_make, p_model, p_year_estimate, p_ai_confidence);
  v_global_base_xp := calculate_scan_xp(v_global_rarity, 1.0);
  v_global_score := get_baseline_score_from_tier(v_global_rarity);
  v_global_prior := get_global_baseline_prevalence(v_global_rarity);

  -- 4b. Window 10 (D59): a CarNET answer for a car outside the catalogue that the server confirmed for this photo
  --     (/api/analyze wrote it with carnet_record_outside after its make check). Its rarity replaces the rule above;
  --     XP, rank and the receipt follow from it as for any card. Only the photo hash and the make come from the phone,
  --     and both must match the server's row; the make, model and years rated are the server's.
  IF p_scanner_status = 'not_in_catalogue' AND p_image_hash ~ '^[0-9a-f]{64}$' THEN
    SELECT public.apex_outside_rarity(a.carnet_make, a.carnet_model, a.carnet_years) INTO v_outside_rarity
      FROM carnet_answers a
     WHERE a.image_sha256 = p_image_hash
       AND a.mapped_canonical_id IS NULL
       AND public.apex_norm_make(a.carnet_make) = public.apex_norm_make(p_make);
    IF v_outside_rarity IS NOT NULL THEN
      v_global_rarity := v_outside_rarity;
      v_global_base_xp := calculate_scan_xp(v_global_rarity, 1.0);
      v_global_score := get_baseline_score_from_tier(v_global_rarity);
      v_global_prior := get_global_baseline_prevalence(v_global_rarity);
    END IF;
  END IF;

  -- 4b2. Haiku scanner: the server's own answer for this photo of a car outside the catalogue. Same checks and the
  --      same rarity rule as 4b; a CarNET row wins. The card's source stays 'ai_guess' (4c).
  IF v_outside_rarity IS NULL AND p_scanner_status = 'not_in_catalogue' AND p_image_hash ~ '^[0-9a-f]{64}$' THEN
    SELECT public.apex_outside_rarity(a.make, a.model, a.years) INTO v_claude_rarity
      FROM claude_answers a
     WHERE a.image_sha256 = p_image_hash
       AND public.apex_norm_make(a.make) = public.apex_norm_make(p_make);
    IF v_claude_rarity IS NOT NULL THEN
      v_global_rarity := v_claude_rarity;
      v_global_base_xp := calculate_scan_xp(v_global_rarity, 1.0);
      v_global_score := get_baseline_score_from_tier(v_global_rarity);
      v_global_prior := get_global_baseline_prevalence(v_global_rarity);
    END IF;
  END IF;

  -- 4c. Window 10 (D64): the card's recognition source, from the server's own rows only (saved with the card).
  IF v_outside_rarity IS NOT NULL THEN
    v_recognition_source := 'carnet';
    v_in_catalogue := false;
  ELSIF p_scanner_status = 'not_in_catalogue' THEN
    v_recognition_source := 'ai_guess';
    v_in_catalogue := false;
  ELSIF p_image_hash ~ '^[0-9a-f]{64}$' AND EXISTS (
          SELECT 1 FROM carnet_answers a
           WHERE a.image_sha256 = p_image_hash
             AND a.mapped_canonical_id IS NOT NULL
             AND lower(a.mapped_canonical_id) = lower(v_canonical_id)) THEN
    v_recognition_source := 'carnet';
    v_in_catalogue := true;
  ELSE
    v_recognition_source := 'pipeline';
    v_in_catalogue := true;
  END IF;

  -- 4d. Area rarity v1: the area is the card's country, else the player's profile country. A rarity the server rated
  --     for a car outside the catalogue (4b, 4b2) stays at most legendary, as the scanner shows it.
  --     If anything here fails, the card keeps the world tier (a scan never fails because of area rarity).
  BEGIN
    v_area := COALESCE(public.apex_area_key(p_country), public.apex_area_key(v_user_row.country));
    v_area_result := public.apex_area_rarity(v_global_rarity, p_make, p_model, v_area,
                       CASE WHEN v_outside_rarity IS NOT NULL OR v_claude_rarity IS NOT NULL THEN 'legendary' ELSE 'mythic' END);
  EXCEPTION WHEN OTHERS THEN
    v_area := NULL;
    v_area_result := NULL;
  END;
  v_card_tier := COALESCE(v_area_result->>'tier', v_global_rarity);

  -- 5. Anti-Abuse Rate Limiter & Duplicate Check
  IF p_image_hash IS NOT NULL AND length(p_image_hash) > 8 THEN
    SELECT COUNT(*) INTO v_duplicate_count
    FROM garage
    WHERE user_id = v_user_id 
      AND image_hash = p_image_hash
      AND scanned_at > (now() - INTERVAL '24 hours');

    IF v_duplicate_count > 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'duplicate', true,
        'message', 'Duplicate scan detected within 24 hours. Zero XP awarded.',
        'rarity', v_card_tier,
        'xp_earned', 0
      );
    END IF;
  END IF;

  -- 6. Local Rarity Processing (Gated by eligibility & feature flag)
  IF p_local_rarity_enabled AND v_geo_bucket <> 'global' AND p_scanner_status IN ('identified', 'probable') AND p_ai_confidence >= 0.70 THEN
    v_is_eligible_contribution := true;

    -- Query existing aggregate record
    SELECT * INTO v_current_agg
    FROM vehicle_local_rarity_aggregates
    WHERE geography_bucket_id = v_geo_bucket 
      AND canonical_vehicle_id = v_canonical_id
    FOR UPDATE;

    -- Query total bucket observations and active contributors
    SELECT 
      COALESCE(SUM(weighted_observation_count), 0),
      COALESCE(SUM(unique_contributor_count), 0)
    INTO v_bucket_total_mass, v_bucket_contributors
    FROM vehicle_local_rarity_aggregates
    WHERE geography_bucket_id = v_geo_bucket;

    -- Query user's prior sightings in this bucket
    SELECT 
      COUNT(*),
      COALESCE(SUM(contribution_weight), 0.0)
    INTO v_user_prior_spots, v_user_cumulative_mass
    FROM sighting_contributions
    WHERE user_id = v_user_id
      AND geography_bucket_id = v_geo_bucket
      AND canonical_vehicle_id = v_canonical_id;

    -- Compute contributor diminishing weight
    IF v_user_cumulative_mass >= 3.0 THEN
      v_contribution_weight := 0.0;
      v_is_first_contributor_sighting := false;
    ELSE
      v_contributor_diminishing_factor := 1.0 / sqrt(v_user_prior_spots + 1);
      v_contribution_weight := LEAST(v_contributor_diminishing_factor, 3.0 - v_user_cumulative_mass);
      v_is_first_contributor_sighting := (v_user_prior_spots = 0);
    END IF;

    -- Evaluate Statistical Confidence Gating (N >= 15 AND K >= 3)
    IF v_bucket_total_mass < 15.0 OR v_bucket_contributors < 3 THEN
      v_confidence_state := 'LOCAL_UNKNOWN';
      v_confidence_weight := 0.0;
    ELSIF v_bucket_total_mass < 50.0 OR v_bucket_contributors < 6 THEN
      v_confidence_state := 'LOCAL_EMERGING';
      v_confidence_weight := 0.25;
    ELSIF v_bucket_total_mass < 150.0 OR v_bucket_contributors < 12 THEN
      v_confidence_state := 'LOCAL_ESTABLISHED';
      v_confidence_weight := 0.55;
    ELSE
      v_confidence_state := 'LOCAL_HIGH_CONFIDENCE';
      v_confidence_weight := 1.0;
    END IF;

    -- Apply Bayesian Shrinkage Prevalence
    v_new_obs_count := COALESCE(v_current_agg.weighted_observation_count, 0) + v_contribution_weight;
    v_local_prevalence := (v_new_obs_count + (10.0 * v_global_prior)) / (v_bucket_total_mass + v_contribution_weight + 10.0);

    -- Compute Log Prevalence Ratio
    v_prev_ratio := v_local_prevalence / v_global_prior;
    v_prev_ratio := GREATEST(0.02, LEAST(50.0, v_prev_ratio));
    v_log_ratio := ln(v_prev_ratio);

    -- Calculate Raw Local Score
    v_raw_local_score := round(v_global_score - (15.0 * v_log_ratio));
    v_raw_local_score := GREATEST(10, LEAST(98, v_raw_local_score));

    -- Blend with Universal Baseline
    v_local_score := round((v_global_score * (1.0 - v_confidence_weight)) + (v_raw_local_score * v_confidence_weight));
    v_local_score := GREATEST(10, LEAST(98, v_local_score));
    v_local_tier := get_tier_from_rarity_score(v_local_score);

    -- Compute Bounded XP Modifier
    v_tier_delta := get_tier_rank(v_local_tier) - get_tier_rank(v_global_rarity);
    IF v_tier_delta > 0 THEN
      v_local_modifier := 1.0 + LEAST(0.50, v_tier_delta * 0.15 * v_confidence_weight);
    ELSE
      v_local_modifier := GREATEST(0.90, 1.0 - (abs(v_tier_delta) * 0.05 * v_confidence_weight));
    END IF;

    -- Record Audit Contribution
    v_dedupe_key := v_user_id::text || '_' || v_canonical_id || '_' || v_geo_bucket || '_' || to_char(now(), 'YYYYMMDD_HH24MI');
    INSERT INTO sighting_contributions (
      user_id, canonical_vehicle_id, geography_bucket_id, image_hash,
      contribution_weight, dedupe_key, scanner_status, ai_confidence, model_version
    ) VALUES (
      v_user_id, v_canonical_id, v_geo_bucket, p_image_hash,
      v_contribution_weight, v_dedupe_key, p_scanner_status, p_ai_confidence, 2
    ) ON CONFLICT DO NOTHING;

    -- Update or Insert Aggregate Record
    INSERT INTO vehicle_local_rarity_aggregates (
      geography_bucket_id, coarse_area_name, canonical_vehicle_id, make, model_family,
      weighted_observation_count, unique_contributor_count, active_sighting_days,
      bucket_total_mass, local_prevalence, local_rarity_score, local_rarity_tier,
      confidence_state, confidence_score, model_version, last_sighting_at, updated_at
    ) VALUES (
      v_geo_bucket, v_coarse_area, v_canonical_id, p_make, p_model,
      v_contribution_weight, CASE WHEN v_is_first_contributor_sighting THEN 1 ELSE 0 END, 1,
      v_contribution_weight, v_local_prevalence, v_local_score, v_local_tier,
      v_confidence_state, v_confidence_weight, 2, timezone('utc'::text, now()), timezone('utc'::text, now())
    )
    ON CONFLICT (geography_bucket_id, canonical_vehicle_id) DO UPDATE SET
      weighted_observation_count = vehicle_local_rarity_aggregates.weighted_observation_count + EXCLUDED.weighted_observation_count,
      unique_contributor_count = vehicle_local_rarity_aggregates.unique_contributor_count + EXCLUDED.unique_contributor_count,
      bucket_total_mass = vehicle_local_rarity_aggregates.bucket_total_mass + EXCLUDED.weighted_observation_count,
      local_prevalence = EXCLUDED.local_prevalence,
      local_rarity_score = EXCLUDED.local_rarity_score,
      local_rarity_tier = EXCLUDED.local_rarity_tier,
      confidence_state = EXCLUDED.confidence_state,
      confidence_score = EXCLUDED.confidence_score,
      model_version = 2,
      last_sighting_at = EXCLUDED.last_sighting_at,
      updated_at = EXCLUDED.updated_at;

  ELSE
    -- Universal Rarity Fallback
    v_local_tier := v_global_rarity;
    v_local_score := v_global_score;
    v_confidence_state := 'LOCAL_UNKNOWN';
    v_confidence_weight := 0.0;
    v_local_modifier := 1.0;
  END IF;

  -- 6b. Area rarity v1: the card takes the area tier. The 5 km bucket above keeps collecting, but no longer decides.
  --     XP: the world tier's base with the local bonus of Module 6 (+15% per tier rarer here, up to 1.5x;
  --     -5% per tier commoner, down to 0.9x).
  v_local_tier := v_card_tier;
  v_local_score := get_baseline_score_from_tier(v_card_tier);
  v_tier_delta := get_tier_rank(v_card_tier) - get_tier_rank(v_global_rarity);
  IF v_tier_delta > 0 THEN
    v_local_modifier := 1.0 + LEAST(0.50, v_tier_delta * 0.15);
  ELSE
    v_local_modifier := GREATEST(0.90, 1.0 - abs(v_tier_delta) * 0.05);
  END IF;
  v_confidence_state := CASE WHEN v_area IS NULL THEN 'LOCAL_UNKNOWN'
                             WHEN COALESCE((v_area_result->>'sightings')::boolean, false) THEN 'AREA_SIGHTINGS'
                             ELSE 'AREA_PRIOR' END;

  -- 7. Calculate Final Authoritative XP
  v_xp_earned := GREATEST(10, LEAST(2000, round(v_global_base_xp * v_local_modifier)));
  v_local_bonus_xp := GREATEST(0, v_xp_earned - v_global_base_xp);

  -- 8. Mint Collectible into Garage
  v_card_id := gen_random_uuid();
  v_card_number := 'APX-' || upper(substring(v_card_id::text, 1, 4)) || '-' || lpad((floor(random() * 9000 + 1000))::text, 4, '0');

  INSERT INTO garage (
    id, user_id, make, model, year_estimate, color, rarity,
    card_number, image_url, horsepower, top_speed_kmh, city,
    country, latitude, longitude, xp_awarded, caption, image_hash,
    recognition_source, in_catalogue
  ) VALUES (
    v_card_id, v_user_id, p_make, p_model, p_year_estimate, p_color, v_local_tier,
    v_card_number, p_image_url, p_horsepower, p_top_speed_kmh, p_city,
    p_country, p_latitude, p_longitude, v_xp_earned, p_caption, p_image_hash,
    v_recognition_source, v_in_catalogue
  );

  -- 8b. Area rarity v1: count the sighting for its area (a confident answer only; at most 3 per player, car and area).
  IF v_area IS NOT NULL AND p_ai_confidence >= 0.70
     AND p_scanner_status IN ('identified', 'probable', 'not_in_catalogue') THEN
    BEGIN
      PERFORM public.apex_area_note_sighting(v_user_id, v_area, public.apex_car_key(p_make, p_model), v_card_id);
    EXCEPTION WHEN OTHERS THEN
      NULL; -- the card is minted; this sighting is not counted
    END;
  END IF;

  -- 9. Update Profile Stats Authoritatively
  v_old_xp := v_user_row.xp;
  v_new_xp := v_old_xp + v_xp_earned;
  v_new_level := calculate_level_from_xp(v_new_xp);

  PERFORM set_config('apex.internal_authorized_call', 'true', true);

  UPDATE profiles SET
    xp = v_new_xp,
    level = v_new_level,
    total_spots = total_spots + 1,
    rarest_find = CASE 
      WHEN get_tier_rank(v_local_tier) > get_tier_rank(COALESCE(rarest_find, 'common')) THEN v_local_tier 
      ELSE COALESCE(rarest_find, v_local_tier) 
    END,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_user_id;

  PERFORM set_config('apex.internal_authorized_call', 'false', true);

  -- 10. Write Audit Receipts & Economy Ledger
  INSERT INTO scan_receipts (
    user_id, card_id, make, model, rarity, xp_earned,
    client_ip, ai_confidence, image_hash
  ) VALUES (
    v_user_id, v_card_id, p_make, p_model, v_local_tier, v_xp_earned,
    'client_rpc', p_ai_confidence, p_image_hash
  );

  INSERT INTO economy_ledger (
    user_id, currency_type, amount, reason, reference_id, balance_after
  ) VALUES (
    v_user_id, 'xp', v_xp_earned, 'car_scan', v_card_id, v_new_xp
  );

  RETURN jsonb_build_object(
    'success', true,
    'card_id', v_card_id,
    'card_number', v_card_number,
    'rarity', v_local_tier,
    'global_rarity', v_global_rarity,
    'rarity_score', v_local_score,
    'xp_earned', v_xp_earned,
    'local_bonus_xp', v_local_bonus_xp,
    'local_modifier', v_local_modifier,
    'confidence_state', v_confidence_state,
    'coarse_area', v_coarse_area,
    'area', v_area,
    'area_rarity', v_card_tier,
    'area_reason', v_area_result->>'reason',
    'new_xp', v_new_xp,
    'new_level', v_new_level
  );
END;
$function$;

-- 6. PROTECTED EDIT: claude_record_outside(..., p_country). p_country is Vercel's two-letter country of the scan, used
--    only to rate the car for that area; it is not stored. Without it the rarity is the area-free one, as before.
--    The 2026-12-22 body is in apex_function_backups.
drop function if exists public.claude_record_outside(text, text, text, text, text, text);
create or replace function public.claude_record_outside(p_image_sha256 text, p_make text, p_model text, p_generation text,
                                                        p_years text, p_confidence text, p_country text default null)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_image_sha256 is null or p_image_sha256 !~ '^[0-9a-f]{64}$' then return null; end if;
  if public.apex_norm_make(p_make) in ('', 'other') or public.apex_norm_name(p_model) in ('', 'other') then return null; end if;
  insert into public.claude_answers (image_sha256, make, model, generation, years, confidence)
  values (p_image_sha256, left(p_make, 80), left(p_model, 80), left(p_generation, 80), left(p_years, 20), p_confidence)
  on conflict (image_sha256) do update
     set make = excluded.make, model = excluded.model, generation = excluded.generation, years = excluded.years,
         confidence = excluded.confidence, created_at = now();
  delete from public.claude_answers where created_at < now() - interval '180 days';
  return public.apex_area_rarity(public.apex_outside_rarity(left(p_make, 80), left(p_model, 80), left(p_years, 20)),
                                 left(p_make, 80), left(p_model, 80), public.apex_area_key(p_country), 'legendary') ->> 'tier';
end $$;
revoke all on function public.claude_record_outside(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.claude_record_outside(text, text, text, text, text, text, text) to service_role;

-- 7. Hypercars and icons outside the catalogue: model rules (the scanner shows at most Legendary outside the catalogue;
--    catalogue hypercars such as the F40 are already Mythic through the server model rule).
insert into public.model_rarity_overrides (make, model, year_from, year_to, rarity, note)
select v.make, v.model, null, null, v.rarity, v.note
  from (values
  ('ferrari', '288 gto', 'legendary', 'area rarity v1: 272 built'),
  ('ferrari', '250 gto', 'legendary', 'area rarity v1: 36 built'),
  ('ferrari', 'f12tdf', 'legendary', 'area rarity v1: 799 built'),
  ('ferrari', 'fxx', 'legendary', 'area rarity v1'),
  ('ferrari', 'fxx k', 'legendary', 'area rarity v1'),
  ('ferrari', '599xx', 'legendary', 'area rarity v1'),
  ('porsche', '959', 'legendary', 'area rarity v1: 337 built'),
  ('mclaren', 'f1', 'legendary', 'area rarity v1: 106 built'),
  ('lamborghini', 'sesto elemento', 'legendary', 'area rarity v1: 20 built'),
  ('lamborghini', 'reventon', 'legendary', 'area rarity v1: 36 built'),
  ('mercedes benz', 'clk gtr', 'legendary', 'area rarity v1'),
  ('jaguar', 'xj220', 'legendary', 'area rarity v1: 275 built'),
  ('bmw', 'm1', 'legendary', 'area rarity v1: 453 built'),
  ('lancia', 'stratos', 'legendary', 'area rarity v1'),
  ('lancia', '037', 'legendary', 'area rarity v1'),
  ('audi', 'sport quattro', 'legendary', 'area rarity v1: 214 built'),
  ('aston martin', 'one 77', 'legendary', 'area rarity v1: 77 built'),
  ('nissan', 'r390', 'legendary', 'area rarity v1')) v (make, model, rarity, note)
 where not exists (select 1 from public.model_rarity_overrides o
                    where o.make = v.make and o.model = v.model and o.year_from is null and o.year_to is null);

-- 8. Backfill: count the cards already in garages (once), each in its card country or else its owner's country.
do $$
declare r record; v_hidden boolean;
begin
  if exists (select 1 from public.rarity_area_contributions) then
    raise notice 'apex: area sightings already filled, backfill skipped';
    return;
  end if;
  v_hidden := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'garage' and column_name = 'hidden_at');
  for r in execute format(
    'select g.id, g.user_id, g.make, g.model, coalesce(public.apex_area_key(g.country), public.apex_area_key(p.country)) as area
       from public.garage g join public.profiles p on p.id = g.user_id
      where coalesce(g.make, '''') <> '''' and coalesce(g.model, '''') <> '''' %s
      order by g.scanned_at, g.id', case when v_hidden then 'and g.hidden_at is null' else '' end)
  loop
    if r.area is not null then
      perform public.apex_area_note_sighting(r.user_id, r.area, public.apex_car_key(r.make, r.model), r.id);
    end if;
  end loop;
end $$;

-- 9. Final checks
do $$
begin
  if public.apex_area_key('India') <> 'in' or public.apex_area_key('Global') is not null
     or public.apex_area_rarity('mythic', 'Ferrari', 'F40', 'hk') ->> 'tier' <> 'mythic'
     or public.apex_area_rarity('common', 'Maruti Suzuki', 'Swift', 'us') ->> 'tier' <> 'rare'
     or has_function_privilege('authenticated', 'public.apex_area_rarity(text,text,text,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.rarity_area_contributions', 'select')
     or position('area rarity v1' in (select prosrc from pg_proc where oid = to_regprocedure('public.record_car_scan(text,text,text,text,text,text,text,double precision,double precision,integer,integer,text,text,text,text,text,double precision,boolean)'))) = 0
     or to_regprocedure('public.claude_record_outside(text,text,text,text,text,text,text)') is null
     or to_regprocedure('public.claude_record_outside(text,text,text,text,text,text)') is not null then
    raise exception 'area_rarity: final check failed, rolled back';
  end if;
end $$;

commit;

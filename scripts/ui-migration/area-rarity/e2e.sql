\set ON_ERROR_STOP 1
-- players: A India (card country Global), B Hong Kong profile, C no country anywhere
insert into profiles (id, username, country) values
  ('00000000-0000-4000-8000-0000000000b1','in_user','India'),
  ('00000000-0000-4000-8000-0000000000b2','hk_user','Hong Kong'),
  ('00000000-0000-4000-8000-0000000000b3','nowhere','Global') on conflict (id) do update set country = excluded.country;
create temp table out (who text, car text, res jsonb);
grant all on out to authenticated;
create or replace function pg_temp.scan(u uuid, mk text, md text, country text, status text, hash text default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  set local role authenticated;
  r := public.record_car_scan(mk, md, '2020', 'red', 'x', 'Somewhere', country, null, null, 0, 0, null, hash, null, null, status, 0.95, true);
  reset role;
  return r;
end $$;
insert into out select 'IN', 'F40',    pg_temp.scan('00000000-0000-4000-8000-0000000000b1','Ferrari','F40','Global','identified');
insert into out select 'IN', '911',    pg_temp.scan('00000000-0000-4000-8000-0000000000b1','Porsche','911 Carrera','Global','identified');
insert into out select 'HK', '911',    pg_temp.scan('00000000-0000-4000-8000-0000000000b2','Porsche','911 Carrera','Global','identified');
insert into out select 'US card','Swift', pg_temp.scan('00000000-0000-4000-8000-0000000000b2','Maruti Suzuki','Swift','United States of America','identified');
insert into out select 'none', '911',  pg_temp.scan('00000000-0000-4000-8000-0000000000b3','Porsche','911 Carrera','Global','identified');
-- outside the catalogue: the server's Claude row for this photo (288 GTO), in India
select public.claude_record_outside(repeat('a',64),'Ferrari','288 GTO',null,'1984-1987','high','IN') as reveal_in,
       public.claude_record_outside(repeat('b',64),'Ferrari','288 GTO',null,'1984-1987','high','HK') as reveal_hk,
       public.claude_record_outside(repeat('c',64),'Ferrari','288 GTO',null,'1984-1987','high') as reveal_no_country;
insert into out select 'IN outside','288 GTO', pg_temp.scan('00000000-0000-4000-8000-0000000000b1','Ferrari','288 GTO','Global','not_in_catalogue', repeat('a',64));
insert into out select 'HK outside','288 GTO', pg_temp.scan('00000000-0000-4000-8000-0000000000b2','Ferrari','288 GTO','Global','not_in_catalogue', repeat('b',64));
select who, car, res->>'rarity' rarity, res->>'global_rarity' world, res->>'area' area, res->>'area_reason' why, res->>'xp_earned' xp, res->>'local_modifier' modx, res->>'confidence_state' st from out;
select g.make, g.model, g.rarity, g.xp_awarded, p.country from garage g join profiles p on p.id=g.user_id order by g.scanned_at;
select area, car_key, weight, contributors from rarity_area_sightings order by 1,2;

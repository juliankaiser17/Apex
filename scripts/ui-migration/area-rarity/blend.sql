\set ON_ERROR_STOP 1
-- 20 UK players; 300 UK sightings; world: also 300 Indian sightings. The 911 Carrera is 20% of UK sightings, 1% in India.
insert into profiles (id, username, country) select ('00000000-0000-4000-8000-1000000000'||lpad(i::text,2,'0'))::uuid, 'gb'||i, 'United Kingdom' from generate_series(1,20) i;
insert into profiles (id, username, country) select ('00000000-0000-4000-8000-2000000000'||lpad(i::text,2,'0'))::uuid, 'in'||i, 'India' from generate_series(1,20) i;
-- each player: 3 sightings of each of 5 cars (weights 1 + 0.71 + 0.58)
do $$ declare u record; c text; k int; begin
  for u in select id, country from profiles where username ~ '^(gb|in)[0-9]+$' loop
    foreach c in array case when u.country = 'United Kingdom'
       then array['porsche|911 carrera','ford|fiesta','vauxhall|corsa','bmw|3 series','toyota|yaris']
       else array['maruti suzuki|swift','hyundai|creta','tata|nexon','mahindra|thar','honda|city'] end loop
      for k in 1..3 loop perform apex_area_note_sighting(u.id, apex_area_key(u.country), c, null); end loop;
    end loop;
  end loop;
  -- India sees the 911 a little: 3 players once each
  for u in select id from profiles where username in ('in1','in2','in3') loop perform apex_area_note_sighting(u.id, 'in', 'porsche|911 carrera', null); end loop;
  -- anti-spam: one player 10 more 911 sightings in gb adds nothing beyond 3.0
  for k in 1..10 loop perform apex_area_note_sighting('00000000-0000-4000-8000-100000000001', 'gb', 'porsche|911 carrera', null); end loop;
end $$;
select area, round(sum(weight),1) total from rarity_area_sightings group by 1 order by 1;
select sum(weight) as one_player_911_gb from rarity_area_contributions where user_id='00000000-0000-4000-8000-100000000001' and car_key='porsche|911 carrera';
select 'gb 911' c, apex_area_rarity('rare','Porsche','911 Carrera','gb') r union all
select 'in 911', apex_area_rarity('rare','Porsche','911 Carrera','in') union all
select 'gb swift(unseen in gb, common in in)', apex_area_rarity('common','Maruti Suzuki','Swift','gb') union all
select 'in swift', apex_area_rarity('common','Maruti Suzuki','Swift','in') union all
select 'gb F40 (never seen)', apex_area_rarity('mythic','Ferrari','F40','gb');

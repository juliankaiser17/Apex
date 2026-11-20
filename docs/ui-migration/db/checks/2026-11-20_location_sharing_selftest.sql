-- Self-test for 2026-11-20_location_sharing.sql. Run it in the Supabase SQL editor AFTER applying the migration.
-- It saves NOTHING: the whole test runs inside one DO block that always ends with an exception, which rolls back
-- every row it wrote (test cards, test post, profile settings). The result is that exception's message:
--   "APEX SELF-TEST PASSED: 11 checks ..."        -> all good (it also says what the scan RPC did)
--   "APEX SELF-TEST FAILED [Tn] ..."               -> send me the whole message
-- It uses the first two profiles in your database as user A and user B, and your newest garage row as a template
-- for test cards (so it works with the garage columns your database really has); all only inside the rolled-back
-- block. It briefly locks the garage table for test 9 (well under a second).
--
-- Test cards are written the way the app writes them today: a direct garage insert / upsert. The scan RPC
-- record_car_scan fails on your database before it reaches its garage insert (B-5: it uses garage.image_hash,
-- xp_awarded, caption, which do not exist), so it is only tried at the end (T12) and reported, not counted.
--
-- What it checks (NEXT_SESSION_PROMPT A2 "Tests"):
--   another user never gets coordinates before the delay, never any for Hidden, and gets the same approximate
--   point every time; the true position is readable by its owner only; the ring is 800 m - 2.5 km.

do $selftest$
declare
  a uuid;
  b uuid;
  tpl jsonb;   -- a real garage row; each test card = this row with its own id, owner, position and specs
  lat0 constant double precision := 51.507400;
  lng0 constant double precision := -0.127800;
  res jsonb;
  c_approx uuid := gen_random_uuid();
  c_hidden uuid := gen_random_uuid();
  c_spec uuid := gen_random_uuid();
  c_legacy uuid := gen_random_uuid();
  c_pending uuid := gen_random_uuid();
  c_rpc uuid;
  p1 uuid;
  s record;
  pub_lat double precision;
  pub_lng double precision;
  v_lat double precision;
  v_lng double precision;
  v_txt text;
  n int;
  checks int := 0;
  d double precision;
  dmin double precision := 1e9;
  dmax double precision := 0;
  has_specs boolean := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'garage' and column_name = 'specs');
  claims_a text;
  claims_b text;
  rpc_note text;
begin
  select id into a from public.profiles order by id limit 1;
  select id into b from public.profiles where id <> a order by id limit 1;
  if b is null then raise exception 'APEX SELF-TEST FAILED [T0] needs at least two profiles'; end if;
  select to_jsonb(g) into tpl from public.garage g order by g.scanned_at desc nulls last limit 1;
  if tpl is null then raise exception 'APEX SELF-TEST FAILED [T0] needs at least one garage row as a template'; end if;
  -- keys that are not garage columns (e.g. image_hash) are ignored by jsonb_populate_record
  tpl := tpl || jsonb_build_object('user_id', a, 'scanned_at', now(), 'specs', '{}'::jsonb, 'latitude', null, 'longitude', null);
  claims_a := json_build_object('sub', a, 'role', 'authenticated')::text;
  claims_b := json_build_object('sub', b, 'role', 'authenticated')::text;
  update public.profiles set location_sharing = 'approx' where id in (a, b);

  -- T1. A spot saved the way the app saves it (direct garage insert, Approx.): no coordinates on the row yet.
  insert into public.garage select (jsonb_populate_record(null::public.garage, tpl || jsonb_build_object(
    'id', c_approx, 'model', 'SELFTEST Approx', 'card_number', 'APX-ST-' || left(c_approx::text, 8),
    'latitude', lat0, 'longitude', lng0, 'image_hash', 'selftest_' || c_approx::text))).*;
  select latitude, longitude into v_lat, v_lng from public.garage where id = c_approx;
  if v_lat is not null or v_lng is not null then raise exception 'APEX SELF-TEST FAILED [T1] garage shows coordinates right after the save: % %', v_lat, v_lng; end if;
  checks := checks + 1;

  -- T2. The true position is stored privately, and the public point is 800 m - 2.5 km away, due in 5 minutes.
  select * into s from public.spot_locations where card_id = c_approx;
  if not found or s.mode <> 'approx' or s.lat <> lat0 or s.lng <> lng0 or s.published_at is not null then
    raise exception 'APEX SELF-TEST FAILED [T2] spot_locations row: %', to_jsonb(s);
  end if;
  d := public.apex_distance_m(lat0, lng0, s.public_lat, s.public_lng);
  if d < 799 or d > 2501 then raise exception 'APEX SELF-TEST FAILED [T2] public point is % m away', round(d::numeric); end if;
  if s.publish_at < now() + interval '4 minutes 59 seconds' then raise exception 'APEX SELF-TEST FAILED [T2] publish_at %', s.publish_at; end if;
  pub_lat := s.public_lat;
  pub_lng := s.public_lng;
  checks := checks + 1;

  -- T3. User B: no true position, no coordinates on the card before the delay.
  set local role authenticated;
  perform set_config('request.jwt.claims', claims_b, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  select count(*) into n from public.spot_locations where card_id = c_approx;
  if n <> 0 then reset role; raise exception 'APEX SELF-TEST FAILED [T3] user B can read A''s true position'; end if;
  select latitude into v_lat from public.garage where id = c_approx;
  if v_lat is not null then reset role; raise exception 'APEX SELF-TEST FAILED [T3] user B sees coordinates before the delay'; end if;
  -- A can read their own
  perform set_config('request.jwt.claims', claims_a, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  select count(*) into n from public.spot_locations where card_id = c_approx;
  reset role;
  if n <> 1 then raise exception 'APEX SELF-TEST FAILED [T3] user A cannot read their own true position'; end if;
  checks := checks + 1;

  -- T4. The app's upsert again with raw coordinates (as useApexStore does after a scan) changes nothing.
  insert into public.garage select (jsonb_populate_record(null::public.garage, tpl || jsonb_build_object(
    'id', c_approx, 'model', 'SELFTEST Approx', 'card_number', 'APX-ST-' || left(c_approx::text, 8),
    'latitude', lat0 + 0.001, 'longitude', lng0 + 0.001, 'image_hash', 'selftest_' || c_approx::text))).*
  on conflict (id) do update set latitude = excluded.latitude, longitude = excluded.longitude;
  select latitude into v_lat from public.garage where id = c_approx;
  select * into s from public.spot_locations where card_id = c_approx;
  if v_lat is not null or s.lat <> lat0 or s.public_lat <> pub_lat or s.public_lng <> pub_lng then
    raise exception 'APEX SELF-TEST FAILED [T4] an upsert changed the spot: garage %, spot %', v_lat, to_jsonb(s);
  end if;
  -- a direct write of coordinates is overridden too
  update public.garage set latitude = lat0, longitude = lng0 where id = c_approx;
  select latitude into v_lat from public.garage where id = c_approx;
  if v_lat is not null then raise exception 'APEX SELF-TEST FAILED [T4] a direct update put coordinates on the card'; end if;
  checks := checks + 1;

  -- T5. After the delay the job publishes the PUBLIC point, never the true one, and the same point every time.
  update public.spot_locations set publish_at = now() - interval '1 second' where card_id = c_approx;
  res := public.apex_publish_due_locations();
  if (res ->> 'spots')::int < 1 then raise exception 'APEX SELF-TEST FAILED [T5] job published nothing: %', res; end if;
  set local role authenticated;
  perform set_config('request.jwt.claims', claims_b, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  select latitude, longitude into v_lat, v_lng from public.garage where id = c_approx;
  if not found then
    reset role;
    raise exception 'APEX SELF-TEST FAILED [T5] user B cannot read the card at all (garage RLS); send me this, the point could not be checked as B';
  end if;
  reset role;
  if v_lat is distinct from pub_lat or v_lng is distinct from pub_lng then
    raise exception 'APEX SELF-TEST FAILED [T5] user B sees % % (expected the public point % %)', v_lat, v_lng, pub_lat, pub_lng;
  end if;
  -- again: the job, another write with raw coordinates, an unrelated update
  perform public.apex_publish_due_locations();
  update public.garage set latitude = lat0, longitude = lng0 where id = c_approx;
  update public.garage set color = 'SELFTEST' where id = c_approx;
  select latitude, longitude into v_lat, v_lng from public.garage where id = c_approx;
  if v_lat is distinct from pub_lat or v_lng is distinct from pub_lng then
    raise exception 'APEX SELF-TEST FAILED [T5] the public point changed: % % (was % %)', v_lat, v_lng, pub_lat, pub_lng;
  end if;
  checks := checks + 1;

  -- T6. Hidden by the profile setting: a true position is kept for the owner, nobody else ever gets one.
  update public.profiles set location_sharing = 'hidden' where id = a;
  insert into public.garage select (jsonb_populate_record(null::public.garage, tpl || jsonb_build_object(
    'id', c_hidden, 'model', 'SELFTEST Hidden', 'card_number', 'APX-ST-' || left(c_hidden::text, 8),
    'latitude', lat0, 'longitude', lng0, 'image_hash', 'selftest_' || c_hidden::text))).*;
  select * into s from public.spot_locations where card_id = c_hidden;
  if not found or s.mode <> 'hidden' or s.public_lat is not null then raise exception 'APEX SELF-TEST FAILED [T6] hidden spot row: %', to_jsonb(s); end if;
  update public.spot_locations set publish_at = now() - interval '1 hour' where card_id = c_hidden;
  perform public.apex_publish_due_locations();
  update public.garage set latitude = lat0, longitude = lng0 where id = c_hidden;
  select latitude into v_lat from public.garage where id = c_hidden;
  if v_lat is not null then raise exception 'APEX SELF-TEST FAILED [T6] a Hidden spot shows coordinates'; end if;
  update public.profiles set location_sharing = 'approx' where id = a;
  checks := checks + 1;

  -- T7. Hidden picked on the spot itself (the app's privacyLevel 'no_hunt_private'), with the profile on Approx.
  if has_specs then
    insert into public.garage select (jsonb_populate_record(null::public.garage, tpl || jsonb_build_object(
      'id', c_spec, 'model', 'SELFTEST Spec hidden', 'card_number', 'APX-ST-' || left(c_spec::text, 8),
      'latitude', lat0, 'longitude', lng0, 'image_hash', 'selftest_' || c_spec::text,
      'specs', '{"privacyLevel":"no_hunt_private"}'::jsonb))).*;
    select mode into v_txt from public.spot_locations where card_id = c_spec;
    select latitude into v_lat from public.garage where id = c_spec;
    if v_txt is distinct from 'hidden' or v_lat is not null then raise exception 'APEX SELF-TEST FAILED [T7] spot marked Hidden: mode %, lat %', v_txt, v_lat; end if;
    checks := checks + 1;
  end if;

  -- T8. set_location_sharing: signed out is refused; switching to Hidden holds back a spot still waiting.
  begin
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform public.set_location_sharing('hidden');
    raise exception 'APEX SELF-TEST FAILED [T8] set_location_sharing worked without a user';
  exception when others then
    if sqlerrm like 'APEX SELF-TEST FAILED%' then raise; end if;
  end;
  insert into public.garage select (jsonb_populate_record(null::public.garage, tpl || jsonb_build_object(
    'id', c_pending, 'model', 'SELFTEST Pending', 'card_number', 'APX-ST-' || left(c_pending::text, 8),
    'latitude', lat0, 'longitude', lng0, 'image_hash', 'selftest_' || c_pending::text))).*;
  perform set_config('request.jwt.claims', claims_a, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  v_txt := public.set_location_sharing('hidden');
  select location_sharing into v_txt from public.profiles where id = a;
  if v_txt <> 'hidden' then raise exception 'APEX SELF-TEST FAILED [T8] profile setting is %', v_txt; end if;
  select mode into v_txt from public.spot_locations where card_id = c_pending;
  if v_txt <> 'hidden' then raise exception 'APEX SELF-TEST FAILED [T8] a waiting spot was not held back (%)', v_txt; end if;
  select mode into v_txt from public.spot_locations where card_id = c_approx;
  if v_txt <> 'approx' then raise exception 'APEX SELF-TEST FAILED [T8] an already shown spot changed (%)', v_txt; end if;
  begin
    perform public.set_location_sharing('exact');
    raise exception 'APEX SELF-TEST FAILED [T8] mode exact was accepted';
  exception when others then
    if sqlerrm like 'APEX SELF-TEST FAILED%' then raise; end if;
  end;
  update public.profiles set location_sharing = 'approx' where id = a;
  checks := checks + 1;

  -- T9. A row from before the migration keeps its point (D19 C) when it is updated.
  -- (ALTER TABLE refuses while deferred checks are queued: run them now, and defer again afterwards)
  set constraints all immediate;
  alter table public.garage disable trigger zz_apex_location_guard;
  insert into public.garage select (jsonb_populate_record(null::public.garage, tpl || jsonb_build_object(
    'id', c_legacy, 'model', 'SELFTEST Legacy', 'card_number', 'APX-ST-' || left(c_legacy::text, 8),
    'latitude', 51.6, 'longitude', -0.2, 'image_hash', 'selftest_' || c_legacy::text))).*;
  alter table public.garage enable trigger zz_apex_location_guard;
  set constraints all deferred;
  update public.garage set color = 'SELFTEST legacy', latitude = 51.0, longitude = -1.0 where id = c_legacy;
  select latitude, longitude into v_lat, v_lng from public.garage where id = c_legacy;
  if v_lat <> 51.6 or v_lng <> -0.2 then raise exception 'APEX SELF-TEST FAILED [T9] legacy point changed to % %', v_lat, v_lng; end if;
  checks := checks + 1;

  -- T10. Post location label: hidden from everyone until at least 5 minutes, then the label only.
  insert into public.posts (user_id, caption, media_type, media_url, thumbnail_url, likes_count, comments_count,
                            show_location, location_label, location_precision, location_visible_at)
  values (a, 'SELFTEST', 'image', '', '', 0, 0, true, 'London', 'exact', now())
  returning id into p1;
  select location_label into v_txt from public.posts where id = p1;
  if v_txt is not null then raise exception 'APEX SELF-TEST FAILED [T10] the label shows at once'; end if;
  select visible_at into s from public.post_locations where post_id = p1;
  if s.visible_at < now() + interval '4 minutes 59 seconds' then raise exception 'APEX SELF-TEST FAILED [T10] visible_at %', s.visible_at; end if;
  set local role authenticated;
  perform set_config('request.jwt.claims', claims_b, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  select count(*) into n from public.post_locations where post_id = p1;
  reset role;
  if n <> 0 then raise exception 'APEX SELF-TEST FAILED [T10] user B can read the waiting label'; end if;
  update public.post_locations set visible_at = now() - interval '1 second' where post_id = p1;
  perform public.apex_publish_due_locations();
  select location_label into v_txt from public.posts where id = p1;
  if v_txt is distinct from 'London' then raise exception 'APEX SELF-TEST FAILED [T10] label after the delay: %', v_txt; end if;
  checks := checks + 1;

  -- T11. The ring: 300 points, all 800 m - 2.5 km, spread over the whole ring.
  for n in 1 .. 300 loop
    select r.lat, r.lng into v_lat, v_lng from public.apex_ring_point(lat0, lng0) r;
    d := public.apex_distance_m(lat0, lng0, v_lat, v_lng);
    dmin := least(dmin, d);
    dmax := greatest(dmax, d);
  end loop;
  if dmin < 799 or dmax > 2501 or dmin > 1000 or dmax < 2300 then
    raise exception 'APEX SELF-TEST FAILED [T11] ring distances % - % m', round(dmin::numeric), round(dmax::numeric);
  end if;
  checks := checks + 1;

  -- T12 (reported, not counted). The scan RPC: if it works, its card must not show coordinates either.
  begin
    perform set_config('request.jwt.claims', claims_a, true);
    perform set_config('request.jwt.claim.sub', a::text, true);
    res := public.record_car_scan(
      p_make => 'SELFTEST', p_model => 'RPC', p_year_estimate => '2020', p_color => 'Red', p_image_url => '',
      p_city => 'London', p_country => 'United Kingdom', p_latitude => lat0, p_longitude => lng0,
      p_image_hash => 'selftest_' || gen_random_uuid()::text, p_local_rarity_enabled => false);
    c_rpc := (res ->> 'card_id')::uuid;
    if c_rpc is null then
      rpc_note := 'scan RPC returned no card: ' || coalesce(res::text, 'null');
    else
      select latitude into v_lat from public.garage where id = c_rpc;
      if v_lat is not null then raise exception 'APEX SELF-TEST FAILED [T12] the scan RPC''s card shows coordinates at once'; end if;
      rpc_note := 'scan RPC works, its card has no coordinates';
    end if;
  exception when others then
    if sqlerrm like 'APEX SELF-TEST FAILED%' then raise; end if;
    rpc_note := 'scan RPC fails on its own, before the location step (B-5): ' || sqlerrm;
  end;

  raise exception 'APEX SELF-TEST PASSED: % checks (ring % - % m%). %. This message is raised on purpose: nothing was saved.',
    checks, round(dmin::numeric), round(dmax::numeric), case when has_specs then '' else '; T7 skipped: garage has no specs column' end, rpc_note;
end
$selftest$;

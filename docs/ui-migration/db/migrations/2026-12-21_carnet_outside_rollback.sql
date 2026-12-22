-- Undo 2026-12-21_carnet_outside.sql (window 10, D59 / D64). NOT APPLIED by Claude. One transaction.
-- record_car_scan goes back to the live text with the 2026-12-06 uuid fix (no branch 4b); outside answers are deleted
-- from carnet_answers (their cards keep the rarity and XP they were given); the seed tables, the rule and the view go.
-- carnet_record_answer and carnet_count_path go back to their window 9 text. The garage columns recognition_source and
-- in_catalogue and their lock go (the cards themselves stay; their card back says "AI guess" again after a restart).
begin;

-- 1. PROTECTED (guard-lift window): record_car_scan without branch 4b, as in 2026-12-06_record_car_scan_uuid_fix.sql
CREATE OR REPLACE FUNCTION public.record_car_scan(p_make text, p_model text, p_year_estimate text, p_color text, p_image_url text, p_city text DEFAULT 'Local Area'::text, p_country text DEFAULT 'Global'::text, p_latitude double precision DEFAULT NULL::double precision, p_longitude double precision DEFAULT NULL::double precision, p_horsepower integer DEFAULT 0, p_top_speed_kmh integer DEFAULT 0, p_caption text DEFAULT NULL::text, p_image_hash text DEFAULT NULL::text, p_canonical_vehicle_id text DEFAULT NULL::text, p_geography_bucket text DEFAULT NULL::text, p_scanner_status text DEFAULT 'identified'::text, p_ai_confidence double precision DEFAULT 0.95, p_local_rarity_enabled boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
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
        'rarity', v_global_rarity,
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

  -- 7. Calculate Final Authoritative XP
  v_xp_earned := GREATEST(10, LEAST(2000, round(v_global_base_xp * v_local_modifier)));
  v_local_bonus_xp := GREATEST(0, v_xp_earned - v_global_base_xp);

  -- 8. Mint Collectible into Garage
  v_card_id := gen_random_uuid();
  v_card_number := 'APX-' || upper(substring(v_card_id::text, 1, 4)) || '-' || lpad((floor(random() * 9000 + 1000))::text, 4, '0');

  INSERT INTO garage (
    id, user_id, make, model, year_estimate, color, rarity,
    card_number, image_url, horsepower, top_speed_kmh, city,
    country, latitude, longitude, xp_awarded, caption, image_hash
  ) VALUES (
    v_card_id, v_user_id, p_make, p_model, p_year_estimate, p_color, v_local_tier,
    v_card_number, p_image_url, p_horsepower, p_top_speed_kmh, p_city,
    p_country, p_latitude, p_longitude, v_xp_earned, p_caption, p_image_hash
  );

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
    'new_xp', v_new_xp,
    'new_level', v_new_level
  );
END;
$function$;

-- 2. Window 9 functions as they were
create or replace function public.carnet_count_path(p_path text, p_reset_utc_hour integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_day date := public.carnet_day(p_reset_utc_hour);
begin
  if p_path is null or p_path not in ('carnet', 'fallback', 'gated', 'quota_exhausted', 'busy', 'timeout', 'error') then
    return;
  end if;
  insert into public.carnet_usage (day) values (v_day) on conflict (day) do nothing;
  update public.carnet_usage
     set by_path = jsonb_set(by_path, array[p_path], to_jsonb(coalesce((by_path ->> p_path)::integer, 0) + 1))
   where day = v_day;
end $$;

create or replace function public.carnet_record_answer(
  p_image_sha256 text, p_make text, p_model text, p_generation text, p_years text, p_probability numeric, p_canonical_id text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_image_sha256 is null or p_image_sha256 !~ '^[0-9a-f]{64}$' then return; end if;
  insert into public.carnet_answers (image_sha256, carnet_make, carnet_model, carnet_generation, carnet_years, probability, mapped_canonical_id)
  values (p_image_sha256, left(coalesce(p_make, ''), 80), left(coalesce(p_model, ''), 80), left(p_generation, 80), left(p_years, 20),
          least(1, greatest(0, coalesce(p_probability, 0))), left(coalesce(p_canonical_id, ''), 120))
  on conflict (image_sha256) do update
     set carnet_make = excluded.carnet_make, carnet_model = excluded.carnet_model, carnet_generation = excluded.carnet_generation,
         carnet_years = excluded.carnet_years, probability = excluded.probability,
         mapped_canonical_id = excluded.mapped_canonical_id, created_at = now();
  delete from public.carnet_answers where created_at < now() - interval '180 days';
end $$;

-- 3. Outside answers, then the column back to not null
drop view if exists public.carnet_unmapped_weekly;
delete from public.carnet_answers where mapped_canonical_id is null;
alter table public.carnet_answers alter column mapped_canonical_id set not null;
comment on column public.carnet_answers.mapped_canonical_id is null;

-- 4. The rule and its tables
drop function if exists public.carnet_record_outside(text, text, text, text, text, numeric);
drop function if exists public.apex_outside_rarity(text, text, text);
drop function if exists public.apex_tier_index(text);
drop table if exists public.model_rarity_overrides;
drop table if exists public.make_rarity_tiers;
drop function if exists public.apex_years_last(text);
drop function if exists public.apex_years_first(text);
drop function if exists public.apex_norm_make(text);
drop function if exists public.apex_norm_name(text);

-- 5. The card's recognition source (after record_car_scan no longer writes it)
drop trigger if exists ab_apex_garage_source_lock on public.garage;
drop function if exists public.apex_garage_source_lock();
alter table public.garage drop constraint if exists garage_recognition_source_check;
alter table public.garage drop column if exists recognition_source;
alter table public.garage drop column if exists in_catalogue;

commit;

drop function if exists public.calculate_scan_xp(text,numeric); drop function if exists public.get_baseline_score_from_tier(text); drop function if exists public.get_tier_rank(text); drop function if exists public.derive_authoritative_rarity(text,text,text,double precision);
alter table public.profiles add column if not exists country text, add column if not exists city text;
alter table public.garage add column if not exists hidden_at timestamptz;
CREATE OR REPLACE FUNCTION public.calculate_scan_xp(p_rarity text, p_confidence numeric DEFAULT 1.0) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE v_base INTEGER; BEGIN CASE lower(p_rarity) WHEN 'mythic' THEN v_base := 1000; WHEN 'legendary' THEN v_base := 600; WHEN 'epic' THEN v_base := 350; WHEN 'rare' THEN v_base := 200; WHEN 'uncommon' THEN v_base := 100; ELSE v_base := 50; END CASE; RETURN GREATEST(10, round(v_base * p_confidence)); END; $f$;
CREATE OR REPLACE FUNCTION public.get_baseline_score_from_tier(p_tier text) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $f$
BEGIN CASE lower(p_tier) WHEN 'mythic' THEN RETURN 98; WHEN 'legendary' THEN RETURN 88; WHEN 'epic' THEN RETURN 75; WHEN 'rare' THEN RETURN 55; WHEN 'uncommon' THEN RETURN 35; ELSE RETURN 15; END CASE; END; $f$;
CREATE OR REPLACE FUNCTION public.get_tier_rank(p_tier text) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $f$
BEGIN CASE lower(p_tier) WHEN 'mythic' THEN RETURN 6; WHEN 'legendary' THEN RETURN 5; WHEN 'epic' THEN RETURN 4; WHEN 'rare' THEN RETURN 3; WHEN 'uncommon' THEN RETURN 2; ELSE RETURN 1; END CASE; END; $f$;
CREATE OR REPLACE FUNCTION public.derive_authoritative_rarity(p_make text, p_model text, p_year_estimate text, p_ai_confidence double precision DEFAULT 0.95) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE v_make_clean TEXT := lower(trim(p_make)); v_model_clean TEXT := lower(trim(p_model));
BEGIN
  IF v_model_clean ~* 'chiron|veyron|tourbillon|centodieci|divo|la voiture noire|bolide|jesko|agera|regera|cc850|gemera|one:1|valkyrie|amg one|f40|f50|enzo|laferrari|daytona sp3|monza sp|veneno|centenario|sian|countach lpi|speedtail|senna|elva|solus|p1|zonda|huayra|utopia' THEN RETURN 'mythic'; END IF;
  IF v_model_clean ~* '911 gt3 rs|911 gt2 rs|918 spyder|carrera gt|aventador|revuelto|hurac[aá]n sto|hurac[aá]n tecnica|488 pista|458 speciale|812 competizione|sf90|296 gtb|gt-r nismo|lfa|ford gt|mc20|slr stirling moss' THEN RETURN 'legendary'; END IF;
  IF v_model_clean ~* '911 gt3|911 turbo|cayman gt4|hurac[aá]n|gallardo|murci[eé]lago|diablo|458|488|f8 tributo|roma|812|db11|db12|dbs|vantage|r8|nsx|sls amg|amg gt r|corvette z06|corvette zr1|viper|granturismo|ghibli trofeo|taycan turbo' THEN RETURN 'epic'; END IF;
  IF v_model_clean ~* '911 carrera|718 cayman|718 boxster|cayman|boxster|m3|m4|m5|m8|c63|e63|s63|amg gt|rs3|rs4|rs5|rs6|rs7|r8 v8|supra|gr supra|skyline gt-r|corvette|lc 500|f-type|alfa romeo 4c|giulia quadrifoglio|lotus emira|lotus evora' THEN RETURN 'rare'; END IF;
  IF v_model_clean ~* 'm240i|m340i|m550i|c43|e53|s5|s4|tts|z4|mustang gt|camaro ss|challenger r/t|wrx sti|civic type r|golf r|focus rs|gr yaris|gr corolla|miata|mx-5|brz|gr86' THEN RETURN 'uncommon'; END IF;
  RETURN 'common';
END; $f$;

/**
 * CarNET-first recognition for /api/analyze (window 9, D57).
 *
 * tryCarnet() decides whether CarNET answers this scan. Anything short of a confident, mapped, post-1995 answer is a
 * fallback to today's pipeline, which then runs exactly as before. It never throws and never fails a scan.
 *   off              CARNET_ENABLED is not true (no log, no count, response bytes unchanged)
 *   gated            client build < CARNET_MIN_APP_BUILD, web, or no header (the app can't show the credit)
 *   quota_exhausted  daily count reached, or CarNET answered 429
 *   busy             the next 1-per-second slot is further away than CARNET_MAX_WAIT_MS
 *   timeout | error  CarNET too slow, unreachable, a bad answer, no key, or the budget table missing
 *   fallback         CarNET answered but low probability, "Other", pre-1995, or not in the mapping table
 *   carnet           CarNET answered; `answer` carries the registry generation
 *
 * Window 10 (D59 / D64): a `fallback` for a car CarNET named confidently but that is not in the catalogue (pre-1995,
 * unmapped, not in the registry) can carry an `outside` candidate, when CARNET_OUTSIDE_ENABLED is true, the app build
 * is at least CARNET_OUTSIDE_MIN_APP_BUILD (39) and the probability at least CARNET_OUTSIDE_MIN_PROBABILITY (0.85).
 * The pipeline still runs; mergeOutside() uses the candidate only if the pipeline found no catalogue card and names the
 * same make.
 */
import { canonicalVehicleRegistry } from '../../ai-engine/canonical/canonicalVehicleRegistry';
import type { CarnetConfig } from './carnetConfig';
import { callCarnet, type CarnetDetection } from './carnetClient';
import { takeSlot, countPath, recordAnswer, recordOutside } from './carnetBudget';
import { mapCarnet, firstYear, normMake, normName, type CarnetMapMiss } from './carnetMapping';

export type CarnetPathName = 'off' | 'gated' | 'quota_exhausted' | 'busy' | 'timeout' | 'error' | 'fallback' | 'carnet';

export interface CarnetAnswer {
  ids: string[];                 // the generation's registry variants, base first
  detection: CarnetDetection;
  probability: number;
}

export interface CarnetOutcome {
  path: CarnetPathName;
  reason: string;
  prob: number | null;
  ms: number;
  answer?: CarnetAnswer;
  /** Window 10: CarNET's answer for a car outside the catalogue (see mergeOutside). */
  outside?: CarnetOutside;
}

/** A confident CarNET answer for a car the catalogue does not have (window 10, D59). */
export interface CarnetOutside {
  make: string;            // as CarNET wrote it ("Mercedes-Benz")
  model: string;
  generation: string;      // '' when CarNET gave none
  years: string;           // CarNET's "years" ("1961-1968", "2018-")
  probability: number;
  color: string | null;
  miss: CarnetMapMiss;     // why the catalogue path did not take it
  resetUtcHour: number;    // for the 'outside' path count
}

const OUTSIDE_MISSES: CarnetMapMiss[] = ['pre_1995', 'unmapped', 'not_in_registry'];

/** The outside candidate for a CarNET answer the mapping did not take, or undefined. */
export function outsideCandidate(
  cfg: CarnetConfig, appBuild: number | null, detection: CarnetDetection, prob: number, miss: CarnetMapMiss,
): CarnetOutside | undefined {
  const mmg = detection.mmg;
  if (!cfg.outsideEnabled || appBuild === null || appBuild < cfg.outsideMinAppBuild) return undefined;
  if (!(prob >= cfg.outsideMinProbability) || !OUTSIDE_MISSES.includes(miss) || !mmg) return undefined;
  const make = String(mmg.make_name ?? '').trim().slice(0, 80);
  const model = String(mmg.model_name ?? '').trim().slice(0, 80);
  if (!normMake(make) || !normName(model) || normMake(make) === 'other' || normName(model) === 'other') return undefined;
  if (firstYear(mmg.years) === null) return undefined;
  const gen = String(mmg.generation_name ?? '').trim().slice(0, 80);
  return {
    make, model, generation: /^(other|-)?$/i.test(gen) ? '' : gen, years: String(mmg.years ?? '').trim().slice(0, 20),
    probability: prob, color: detection.color || null, miss, resetUtcHour: cfg.resetUtcHour,
  };
}

export const CARNET_CREDIT = { text: 'Powered by CarNET', url: 'https://carnet.ai' } as const;

export async function tryCarnet(o: {
  cfg: CarnetConfig;
  appBuild: number | null;
  bytes: Uint8Array;
  imageSha256: string;
  db: any;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}): Promise<CarnetOutcome> {
  const now = o.now ?? Date.now;
  const start = now();
  const done = async (path: CarnetPathName, reason: string, prob: number | null = null, answer?: CarnetAnswer, outside?: CarnetOutside): Promise<CarnetOutcome> => {
    const out: CarnetOutcome = { path, reason, prob, ms: now() - start, ...(answer ? { answer } : {}), ...(outside ? { outside } : {}) };
    if (path !== 'off') await countPath(o.db, o.cfg, path);
    return out;
  };
  try {
    if (!o.cfg.enabled) return { path: 'off', reason: 'disabled', prob: null, ms: 0 };
    if (o.appBuild === null || o.appBuild < o.cfg.minAppBuild) return done('gated', o.appBuild === null ? 'no_build' : `build_${o.appBuild}`);
    if (!o.cfg.apiKey) return done('error', 'no_key');

    const slot = await takeSlot(o.db, o.cfg);
    if (!slot.ok) return done(slot.reason === 'budget_unavailable' ? 'error' : slot.reason, slot.reason);
    if (slot.waitMs > 0) await (o.sleep ?? (ms => new Promise(r => setTimeout(r, ms))))(slot.waitMs);

    const call = await callCarnet(o.bytes, { apiKey: o.cfg.apiKey, timeoutMs: o.cfg.timeoutMs, fetchImpl: o.fetchImpl, now });
    if (!call.ok) {
      return done(call.code === 'timeout' ? 'timeout' : call.code === 'http_429' ? 'quota_exhausted' : 'error', call.code);
    }
    const mmg = call.detection?.mmg;
    if (!call.detection || !mmg) return done('fallback', 'no_car');
    const prob = Number.isFinite(mmg.probability) ? Number(mmg.probability) : 0;
    if (prob < o.cfg.minProbability) return done('fallback', 'low_probability', prob);
    const mapped = mapCarnet(mmg);
    if ('miss' in mapped) return done('fallback', mapped.miss, prob, undefined, outsideCandidate(o.cfg, o.appBuild, call.detection, prob, mapped.miss));

    const answer: CarnetAnswer = { ids: mapped.ids, detection: call.detection, probability: prob };
    await recordAnswer(o.db, {
      imageSha256: o.imageSha256, make: String(mmg.make_name), model: String(mmg.model_name),
      generation: String(mmg.generation_name), years: String(mmg.years), probability: prob, canonicalId: mapped.ids[0],
    });
    return done('carnet', mapped.ids.length === 1 ? 'single_variant' : 'multi_variant', prob, answer);
  } catch {
    return done('error', 'exception');
  }
}

/**
 * A pipeline-shaped result for formatScanResponse, so specs, rarity and the collectible rules come from the registry
 * exactly as for today's answers. `variantUncertain`: the generation is known, the variant is not (no trim, status
 * identified_model, specificity model_family).
 */
export function carnetScanResult(id: string, answer: CarnetAnswer, imageSha256: string, variantUncertain: boolean): any | null {
  const rec: any = canonicalVehicleRegistry.getById(id);
  if (!rec) return null;
  const year = Number.isFinite(rec.yearStart) ? String(rec.yearStart) : 'Unknown';
  const p = answer.probability;
  const displayName = variantUncertain
    ? `${rec.make} ${rec.model}${rec.generation ? ` (${rec.generation})` : ''}`
    : (rec.displayName || undefined);
  return {
    status: 'completed',
    scanId: `carnet_${imageSha256.slice(0, 16)}`,
    traceId: `carnet_${imageSha256.slice(0, 8)}`,
    make: rec.make,
    model: rec.model,
    generation: rec.generation || null,
    trim: variantUncertain ? null : (rec.trim || null),
    vehicleId: rec.vehicleId,
    yearEstimate: year,
    color: answer.detection.color || undefined,
    bodyStyle: rec.bodyStyle,
    confidence: { totalScore: p },
    topCandidates: [],
    v2Result: {
      status: variantUncertain ? 'identified_model' : 'identified',
      make: rec.make,
      model: rec.model,
      generation: rec.generation || null,
      variant: variantUncertain ? null : (rec.trim || null),
      canonicalVehicleId: rec.vehicleId,
      inCatalogue: true,
      displayName,
      calibratedConfidence: { make: p, model: p, generation: p, variant: variantUncertain ? 0 : p, overall: p },
      candidateOptions: [],
    },
  };
}

/** Adds the two window-9 fields. Only used while CARNET_ENABLED=true. */
export function withSource<T extends object>(payload: T, source: 'carnet' | 'pipeline'): T & { recognition_source: string; credit?: typeof CARNET_CREDIT } {
  return source === 'carnet'
    ? { ...payload, recognition_source: 'carnet', credit: CARNET_CREDIT }
    : { ...payload, recognition_source: 'pipeline' };
}

/**
 * Several variants: the pipeline ran. Its variant is used only if it is one of CarNET's generation's variants;
 * otherwise the answer stays at the generation (base record, variant uncertain). Never a guessed variant.
 */
export function mergeMultiVariant(
  pipelinePayload: any,
  answer: CarnetAnswer,
  imageSha256: string,
  format: (r: any) => any,
): { payload: any; agreed: boolean } {
  const pid = pipelinePayload?.canonical_vehicle_id;
  if (pid && answer.ids.includes(pid)) return { payload: withSource(pipelinePayload, 'carnet'), agreed: true };
  const r = carnetScanResult(answer.ids[0], answer, imageSha256, true);
  return r ? { payload: withSource(format(r), 'carnet'), agreed: false } : { payload: withSource(pipelinePayload, 'pipeline'), agreed: false };
}

/** "1961-1968" → "1961–1968", "2018-" / "2016 - Now" → "2018–"; '' when CarNET gave no year. */
export function yearsLabel(years: unknown): string {
  const s = String(years ?? '');
  const m = s.match(/(\d{4})(?:\D+(\d{4}))?/);
  if (!m) return '';
  if (m[2]) return `${m[1]}–${m[2]}`;
  return /now|present|[-–—]\s*$/i.test(s) ? `${m[1]}–` : m[1];
}

export type OutsideMerge = { payload: any; used: boolean; reason: 'used' | 'catalogue' | 'make_mismatch' | 'rarity_unavailable' };

/**
 * Window 10 (D59 / D64): the pipeline ran; CarNET named a car outside the catalogue. Used only when the pipeline found
 * no catalogue card and names the same make (normalised). The server keeps CarNET's answer for this photo and rates it
 * (carnet_record_outside → apex_outside_rarity); record_car_scan later takes the same rarity from that row. The card is
 * a non-catalogue card: no specs, not collectible as a catalogue card, CarNET's credit. Anything else: the pipeline's
 * answer, unchanged apart from recognition_source.
 */
export async function mergeOutside(
  pipelinePayload: any,
  outside: CarnetOutside,
  o: { imageSha256: string; db: any },
): Promise<OutsideMerge> {
  const keep = (reason: OutsideMerge['reason']): OutsideMerge => ({ payload: withSource(pipelinePayload, 'pipeline'), used: false, reason });
  const p = pipelinePayload ?? {};
  if (p.in_catalogue === true || p.collectible_eligible === true || p.canonical_vehicle_id) return keep('catalogue');
  const pipelineMake = String(p.identification?.make || p.make || '');
  if (!pipelineMake || /^unknown|^uncatalogued/i.test(pipelineMake.trim()) || normMake(pipelineMake) !== normMake(outside.make)) {
    return keep('make_mismatch');
  }
  const rarity = await recordOutside(o.db, {
    imageSha256: o.imageSha256, make: outside.make, model: outside.model, generation: outside.generation,
    years: outside.years, probability: outside.probability,
  });
  if (!rarity) return keep('rarity_unavailable');
  try {
    await o.db?.rpc?.('carnet_count_path', { p_path: 'outside', p_reset_utc_hour: outside.resetUtcHour });
  } catch { /* usage view only */ }

  const prob = Math.max(0, Math.min(1, outside.probability));
  const years = yearsLabel(outside.years);
  const first = firstYear(outside.years);
  const generationLine = [outside.generation, years].filter(Boolean).join(' · ') || null;
  const name = `${outside.make} ${outside.model}`;
  return {
    used: true,
    reason: 'used',
    payload: withSource({
      ...p,
      status: 'not_in_catalogue',
      in_catalogue: false,
      collectible_eligible: false,
      vehicle_present: true,
      is_car: true,
      make: outside.make,
      model: outside.model,
      generation: generationLine,
      trim: null,
      identification: { make: outside.make, model_family: outside.model, generation: generationLine, variant: null },
      canonical_vehicle_id: null,
      canonical_display_name: name,
      canonical_identity: null,
      specificity_level: 'model_family',
      specificity_level_numeric: 0,
      year_estimate: first !== null ? String(first) : 'Unknown',
      production_years: years || 'Unknown',
      color: outside.color || p.color,
      rarity,
      engine: 'Standard Engine',
      horsepower: 0,
      torque_nm: 0,
      top_speed_kmh: 0,
      zero_to_hundred_seconds: 0,
      kerb_weight_kg: 0,
      origin_country: 'Global',
      historical_information: '',
      interesting_facts: '',
      confidence: { ...(p.confidence || {}), make_score: prob, model_score: prob, generation_score: prob, variant_score: 0, overall_score: prob },
      legacy_confidence: prob,
      needs_retake: false,
      needs_better_angle: false,
      angle_instruction: null,
      reason: `CarNET: ${name}${outside.generation ? ` ${outside.generation}` : ''}. Not an Apex catalogue card, so it has no specs.`,
    }, 'carnet'),
  };
}

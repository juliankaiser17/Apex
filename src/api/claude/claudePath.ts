/**
 * The Haiku scanner for /api/analyze. tryClaude() returns no response only when Claude is switched off or not
 * offered in the visitor's country: then today's pipeline (or Gemma) runs. Switched on and offered, it always answers:
 * a failure gets one retry if it may pass, then a 503 SCANNER_BUSY. It never throws.
 *
 *   catalogue    the car is in the catalogue: its record, specs and rarity, as for any catalogue card
 *   outside      not in the catalogue: a not_in_catalogue card with estimated specs and the server's rarity
 *   unclear      low confidence, or no model: asks for another photo (nothing is spent on specs)
 *   no_car       no car in the photo
 *   not_real     a screen, toy or poster: no card ("unsure" counts as real, so a real car is not refused on a guess)
 *   off          no response (switched off, or region); the old scanner runs
 *   error        a 503 SCANNER_BUSY response; `reason` says why (daily_limit, timeout, no_key, ...)
 */
import { canonicalVehicleRegistry } from '../../ai-engine/canonical/canonicalVehicleRegistry';
import { OUTSIDE_RARITIES } from '../carnet/carnetBudget';
import { carnetScanResult, yearsLabel } from '../carnet/carnetPath';
import { call, type Rpc } from './claudeBudget';
import { matchCatalogue, yearRange } from './catalogueMatch';
import type { ClaudeConfig } from './claudeConfig';
import { identifyCar, type CarAnswer } from './identify';
import { claudeAllowedIn } from './regions';
import { hasSpecs, specsFor, type Specs } from './specs';

export const HAIKU_SOURCE = 'haiku';
/** The app gives up after 35 s: no specs request may still be running then. */
const ANSWER_BY_MS = 28000;
const NOT_REAL: Partial<Record<CarAnswer['photo_type'], string>> = {
  screen: 'That looks like a photo of a screen. Please photograph the real car.',
  toy: 'That looks like a toy or model car. Please photograph a real, full-size car.',
  poster: 'That looks like a poster or printed picture. Please photograph the real car.',
};
const SCORE = { high: 0.95, medium: 0.8, low: 0.4 } as const;
/** Failures worth one more Claude call: a slow or lost answer, a busy or failing server, an answer cut short. Not a
 *  spending limit, a missing key or a photo type Claude cannot read: those fail the same way twice. */
const RETRY = new Set(['timeout', 'network', 'bad_json', 'max_tokens', 'http_429', 'http_500', 'http_502', 'http_503', 'http_504', 'http_529']);

export interface ClaudeOutcome {
  path: 'off' | 'error' | 'no_car' | 'not_real' | 'unclear' | 'catalogue' | 'outside';
  reason: string;
  ms: number;
  response?: { status: number; body: any };
}

export async function tryClaude(o: {
  cfg: ClaudeConfig;
  appBuild: number | null;
  bytes: Uint8Array;
  imageSha256: string;
  db: Rpc | null;
  startedMs: number;                  // when the request came in
  format: (r: any) => any;            // formatScanResponse
  country?: unknown;                  // x-vercel-ip-country; missing = not allowed
}): Promise<ClaudeOutcome> {
  if (!o.cfg.enabled) return { path: 'off', reason: 'disabled', ms: 0 };
  if (!claudeAllowedIn(o.country)) return { path: 'off', reason: 'region', ms: 0 };
  const start = Date.now();
  // Claude every time (owner, 2026-12-29): where Claude is on and offered, a failure is never handed to the old
  // scanner, which names cars wrong. A passing hiccup gets one more try; anything else is a 503 "try again".
  const busy = (reason: string): ClaudeOutcome => ({
    path: 'error', reason, ms: Date.now() - start,
    response: { status: 503, body: { error: 'Scanner is busy, try again in a moment.', code: 'SCANNER_BUSY', maintenance: false } },
  });
  try {
    let answer = await identifyCar(o);
    if (!answer.ok && RETRY.has(answer.code) && Date.now() - o.startedMs + o.cfg.scanTimeoutMs <= ANSWER_BY_MS) {
      answer = await identifyCar(o);
    }
    if (!answer.ok) return busy(answer.code);
    const out = await cardFor(answer.value, {
      ...o, idPrefix: 'haiku', start,
      specsOf: (make, model, generation, year) => specsFor({
        db: o.db, cfg: o.cfg, make, model, generation, year,
        mayWrite: o.cfg.specsEnabled && (o.appBuild ?? 0) >= o.cfg.specsMinAppBuild,
        timeoutMs: Math.min(o.cfg.specsTimeoutMs, ANSWER_BY_MS - (Date.now() - o.startedMs)),
      }),
    });
    return out.response ? out : busy(out.reason);
  } catch {
    return busy('exception');
  }
}

/**
 * The response for a named car: the same rules for Haiku and for Gemma (gemma/gemmaPath.ts). Both send
 * recognition_source 'haiku': the released apps know that value and need it to show cards outside the catalogue right.
 */
export async function cardFor(car: CarAnswer, o: {
  imageSha256: string;
  db: Rpc | null;
  format: (r: any) => any;
  idPrefix: 'haiku' | 'gemma';
  start: number;
  specsOf?: (make: string, model: string, generation: string, year: number) => ReturnType<typeof specsFor>; // none: no estimates
  country?: unknown;                  // x-vercel-ip-country: the card's rarity is the car's rarity in this country
}): Promise<ClaudeOutcome> {
  const done = (path: ClaudeOutcome['path'], reason: string, body?: any): ClaudeOutcome =>
    ({ path, reason, ms: Date.now() - o.start, ...(body ? { response: { status: 200, body } } : {}) });
  try {
    const ids = { scanId: `${o.idPrefix}_${o.imageSha256.slice(0, 16)}`, traceId: `${o.idPrefix}_${o.imageSha256.slice(0, 8)}` };

    const notReal = NOT_REAL[car.photo_type];
    if (notReal || !car.is_car) {
      return done(notReal ? 'not_real' : 'no_car', notReal ? car.photo_type : 'no_car', {
        status: 'rejected', is_car: false, vehicle_present: false, scan_id: ids.scanId, trace_id: ids.traceId,
        recognition_source: HAIKU_SOURCE, reason: notReal ?? 'No car found in this photo. Please photograph a real car.',
      });
    }
    const years = yearRange(car.years);
    if (car.confidence === 'low' || !car.make || !car.model || !years) {
      // An 'uncertain' answer without a name: every app version shows angle_instruction and makes no card.
      // (Not the 400 code PHOTO_UNCLEAR: the scanner screen would show its raw "couldnt_tell".)
      const text = "Couldn't tell what car that is. Try another angle.";
      return done('unclear', car.confidence === 'low' ? 'low_confidence' : 'incomplete', {
        status: 'uncertain', is_car: true, vehicle_present: true, make: null, model: null, in_catalogue: false,
        collectible_eligible: false, canonical_vehicle_id: null, confidence: 0, needs_retake: true, needs_better_angle: true,
        abstention_reason: 'LOW_CONFIDENCE', reason: text, angle_instruction: text, scan_id: ids.scanId, trace_id: ids.traceId,
        recognition_source: HAIKU_SOURCE,
      });
    }

    const specsOf = async (make: string, model: string) =>
      o.specsOf ? o.specsOf(make, model, car.generation, years[0]) : { specs: null, how: 'none' };

    const match = matchCatalogue(car);
    if (match) {
      const p = SCORE[car.confidence];
      const r = carnetScanResult(match.id, { ids: [match.id], probability: p, detection: { mmg: null, color: car.color || null, angle: null } }, o.imageSha256, match.variantUncertain);
      if (car.confidence === 'medium' && !match.variantUncertain) r.v2Result.status = 'probable';
      const body = { ...o.format({ ...r, ...ids }), recognition_source: HAIKU_SOURCE };
      if (!match.placeholderSpecs) return done('catalogue', match.id, body);
      const rec = canonicalVehicleRegistry.getById(match.id)!;
      const { specs, how } = await specsOf(rec.make, rec.model);
      return done('catalogue', `${match.id} specs:${how}`, { ...body, year_estimate: String(years[0]), ...specFields(specs, car) });
    }

    // Area rarity (2026-12-30_area_rarity.sql): the rarity of this car in the scan's country, which the card then gets
    // too. The country is not stored. Without the migration (or the country) the call is made as before.
    const outsideArgs = {
      p_image_sha256: o.imageSha256, p_make: car.make, p_model: car.model, p_generation: car.generation, p_years: car.years, p_confidence: car.confidence,
    };
    const country = typeof o.country === 'string' && /^[A-Za-z]{2}$/.test(o.country.trim()) ? o.country.trim().toUpperCase() : null;
    const rateOutside = async () =>
      (country ? await call(o.db, 'claude_record_outside', { ...outsideArgs, p_country: country }) : null)
      ?? call(o.db, 'claude_record_outside', outsideArgs);
    const [rarity, { specs, how }] = await Promise.all([
      rateOutside(),
      specsOf(car.make, car.model),
    ]);
    // Without the saved answer the card would get another rarity than the one shown
    if (!(OUTSIDE_RARITIES as readonly unknown[]).includes(rarity)) return done('error', 'rarity_unavailable');
    return done('outside', `${car.make} ${car.model} specs:${how}`, outsideBody(o.format, ids, car, years[0], rarity, specs));
  } catch {
    return done('error', 'exception');
  }
}

/** Estimated specs in the response's fields. A missing value is 0 or '', which the app does not show. */
function specFields(specs: Specs | null, car: CarAnswer) {
  const s = hasSpecs(specs) ? specs : null;
  return {
    engine: s?.engine ?? '',
    horsepower: s?.horsepower ?? 0,
    torque_nm: s?.torque_nm ?? 0,
    top_speed_kmh: s?.top_speed_kmh ?? 0,
    zero_to_hundred_seconds: s?.zero_to_hundred_seconds ?? 0,
    kerb_weight_kg: s?.kerb_weight_kg ?? 0,
    production_years: s?.production_years ?? (yearsLabel(car.years) || 'Unknown'),
    origin_country: s?.origin_country ?? 'Global',
    ...(s?.body_style ? { body_style: s.body_style } : {}),
    specs_estimated: s !== null,
    specs_version: s?.version ?? null,
  };
}

function outsideBody(format: (r: any) => any, ids: { scanId: string; traceId: string }, car: CarAnswer, year: number, rarity: string, specs: Specs | null) {
  const name = `${car.make} ${car.model}`;
  const p = SCORE[car.confidence];
  const generation = [car.generation, yearsLabel(car.years)].filter(Boolean).join(' · ') || null;
  const body = format({
    ...ids, status: 'completed', make: car.make, model: car.model, color: car.color || undefined, confidence: { totalScore: p }, topCandidates: [],
    v2Result: { status: 'not_in_catalogue', make: car.make, model: car.model, generation, variant: null, inCatalogue: false, displayName: name, candidateOptions: [] },
  });
  return {
    ...body,
    ...specFields(specs, car),
    year_estimate: String(year),
    rarity,
    confidence: { ...body.confidence, make_score: p, model_score: p, generation_score: p, variant_score: 0, overall_score: p },
    needs_retake: false,
    needs_better_angle: false,
    angle_instruction: null,
    reason: `AI identification: ${name}. Not an Apex catalogue card${hasSpecs(specs) ? '; its specs are estimates' : ''}.`,
    recognition_source: HAIKU_SOURCE,
  };
}

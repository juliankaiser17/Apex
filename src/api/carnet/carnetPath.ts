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
 */
import { canonicalVehicleRegistry } from '../../ai-engine/canonical/canonicalVehicleRegistry';
import type { CarnetConfig } from './carnetConfig';
import { callCarnet, type CarnetDetection } from './carnetClient';
import { takeSlot, countPath, recordAnswer } from './carnetBudget';
import { mapCarnet } from './carnetMapping';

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
  const done = async (path: CarnetPathName, reason: string, prob: number | null = null, answer?: CarnetAnswer): Promise<CarnetOutcome> => {
    const out: CarnetOutcome = { path, reason, prob, ms: now() - start, ...(answer ? { answer } : {}) };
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
    if ('miss' in mapped) return done('fallback', mapped.miss, prob);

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

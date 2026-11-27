/**
 * Scanner decision V6 (window 6, docs/ui-migration/recognition/WINDOW6_PROPOSAL.md). Pure post-processing of the
 * /api/analyze response; no I/O, no model calls. Used by src/api/analyze.ts behind SCANNER_DECISION_V6=off|shadow|on.
 * The same code is inlined by hand in api/analyze.js (the esbuild bundle); a test checks both behave identically.
 *
 * What "on" changes (each change is listed in decision_v6.changes):
 *  1. A placeholder generation ("Unknown", "Model Family Uncertain", ...) becomes null instead of being shown.
 *  2. On an AI-guess result, the make keeps the model's own spelling (e.g. "McLaren", not "Mclaren").
 *  3. An AI-guess result gets an additive catalogue_candidate_id when the catalogue knows the guessed name.
 *     Status, specs, rarity and collectible eligibility are NOT changed (that is the owner's product decision).
 * Nothing else changes; no field is removed or renamed.
 */
export type ScannerDecisionMode = 'off' | 'shadow' | 'on';

export function scannerDecisionMode(value: unknown): ScannerDecisionMode {
  const v = String(value ?? '').trim().toLowerCase();
  return v === 'on' || v === 'shadow' ? v : 'off';
}

const PLACEHOLDER_GEN = /^(unknown|unknown generation|model family uncertain|uncatalogued model|null|n\/?a|none)$/i;

export interface DecisionV6Context {
  rawIdentity?: string | null;          // canonicalResult.raw_provider_identity
  classifierReason?: string | null;
  aiGuess?: string | null;              // aiGuessModelFor(...)
  aiGuessConfirmed?: boolean;
  secondOpinion?: { make?: string; model?: string } | null;
  lookup?: (name: string, make: string) => { vehicleId?: string } | null;
}

function fixGeneration(obj: any, key: string, where: string, changes: string[]) {
  if (obj && typeof obj[key] === 'string' && PLACEHOLDER_GEN.test(obj[key].trim())) {
    changes.push(`generation_placeholder_removed:${where}`);
    obj[key] = null;
  }
}

export function decisionV6(payload: any, ctx: DecisionV6Context = {}) {
  const out = JSON.parse(JSON.stringify(payload ?? {}));
  const changes: string[] = [];
  fixGeneration(out, 'generation', 'generation', changes);
  fixGeneration(out.identification, 'generation', 'identification', changes);
  fixGeneration(out.canonical_identity, 'generation', 'canonical_identity', changes);

  let catalogueCandidateId: string | null = null;
  if (out.status === 'not_in_catalogue' && ctx.aiGuess) {
    const raw = typeof ctx.rawIdentity === 'string' ? ctx.rawIdentity.trim() : '';
    const make = String(out.make ?? '');
    const rawMake = raw.slice(0, make.length);
    if (make && rawMake.toLowerCase() === make.toLowerCase() && rawMake !== make && /^[\p{L}\p{N} .&'-]+$/u.test(rawMake)) {
      const swap = (s: any) => (typeof s === 'string' && s.startsWith(make) ? rawMake + s.slice(make.length) : s);
      const swapIn = (s: any) => (typeof s === 'string' ? s.split(make).join(rawMake) : s);
      out.make = rawMake;
      if (out.identification) out.identification.make = swap(out.identification.make);
      if (out.canonical_identity) {
        out.canonical_identity.make = swap(out.canonical_identity.make);
        out.canonical_identity.displayName = swap(out.canonical_identity.displayName);
      }
      out.canonical_display_name = swap(out.canonical_display_name);
      out.reason = swapIn(out.reason);
      changes.push('make_spelling_from_model');
    }
    if (ctx.lookup && out.model) {
      try {
        const rec = ctx.lookup(`${out.make} ${out.model}`, String(out.make));
        catalogueCandidateId = rec?.vehicleId ?? null;
      } catch { catalogueCandidateId = null; }
    }
    if (catalogueCandidateId) changes.push('catalogue_candidate_found');
    out.catalogue_candidate_id = catalogueCandidateId;
  }
  out.decision_v6 = { version: 1, changes };
  const pick = (p: any) => ({ status: p?.status ?? null, make: p?.make ?? null, model: p?.model ?? null, generation: p?.generation ?? null, specificity: p?.specificity_level ?? null });
  const trace = {
    old: pick(payload), v6: pick(out), changes,
    raw: ctx.rawIdentity ? String(ctx.rawIdentity).slice(0, 80) : null,
    classifierReason: ctx.classifierReason ? String(ctx.classifierReason).slice(0, 160) : null,
    aiGuess: ctx.aiGuess ?? null, aiGuessConfirmed: Boolean(ctx.aiGuessConfirmed),
    secondOpinion: ctx.secondOpinion ? `${ctx.secondOpinion.make ?? ''} ${ctx.secondOpinion.model ?? ''}`.trim().slice(0, 60) : null,
    catalogueCandidateId,
  };
  return { payload: out, trace };
}

/**
 * Optional extra agreement (measured in the replay before use): the guess and the second opinion name different strings
 * that the catalogue resolves to the same record (e.g. an alias). Both lookups must succeed and match.
 */
export function agreesViaCatalogue(lookup: DecisionV6Context['lookup'], make: string, guess: string, scout: { make?: string; model?: string } | null) {
  if (!lookup || !scout || !scout.make || !scout.model || !make || !guess) return false;
  try {
    const a = lookup(`${make} ${guess}`, make);
    const b = lookup(`${scout.make} ${scout.model}`, scout.make);
    return Boolean(a?.vehicleId && b?.vehicleId && a.vehicleId === b.vehicleId);
  } catch { return false; }
}

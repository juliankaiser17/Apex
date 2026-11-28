function scannerDecisionMode(value) {
  const v = String(value ?? "").trim().toLowerCase();
  return v === "on" || v === "shadow" ? v : "off";
}
const PLACEHOLDER_GEN = /^(unknown|unknown generation|model family uncertain|uncatalogued model|null|n\/?a|none)$/i;
function fixGeneration(obj, key, where, changes) {
  if (obj && typeof obj[key] === "string" && PLACEHOLDER_GEN.test(obj[key].trim())) {
    changes.push(`generation_placeholder_removed:${where}`);
    obj[key] = null;
  }
}
function decisionV6(payload, ctx = {}) {
  const out = JSON.parse(JSON.stringify(payload ?? {}));
  const changes = [];
  fixGeneration(out, "generation", "generation", changes);
  fixGeneration(out.identification, "generation", "identification", changes);
  fixGeneration(out.canonical_identity, "generation", "canonical_identity", changes);
  let catalogueCandidateId = null;
  if (out.status === "not_in_catalogue" && ctx.aiGuess) {
    const raw = typeof ctx.rawIdentity === "string" ? ctx.rawIdentity.trim() : "";
    const make = String(out.make ?? "");
    const rawMake = raw.slice(0, make.length);
    if (make && rawMake.toLowerCase() === make.toLowerCase() && rawMake !== make && /^[\p{L}\p{N} .&'-]+$/u.test(rawMake)) {
      const swap = (s) => typeof s === "string" && s.startsWith(make) ? rawMake + s.slice(make.length) : s;
      const swapIn = (s) => typeof s === "string" ? s.split(make).join(rawMake) : s;
      out.make = rawMake;
      if (out.identification) out.identification.make = swap(out.identification.make);
      if (out.canonical_identity) {
        out.canonical_identity.make = swap(out.canonical_identity.make);
        out.canonical_identity.displayName = swap(out.canonical_identity.displayName);
      }
      out.canonical_display_name = swap(out.canonical_display_name);
      out.reason = swapIn(out.reason);
      changes.push("make_spelling_from_model");
    }
    if (ctx.lookup && out.model) {
      try {
        const rec = ctx.lookup(`${out.make} ${out.model}`, String(out.make));
        catalogueCandidateId = rec?.vehicleId ?? null;
      } catch {
        catalogueCandidateId = null;
      }
    }
    if (catalogueCandidateId) changes.push("catalogue_candidate_found");
    out.catalogue_candidate_id = catalogueCandidateId;
  }
  out.decision_v6 = { version: 1, changes };
  const pick = (p) => ({ status: p?.status ?? null, make: p?.make ?? null, model: p?.model ?? null, generation: p?.generation ?? null, specificity: p?.specificity_level ?? null });
  const trace = {
    old: pick(payload),
    v6: pick(out),
    changes,
    raw: ctx.rawIdentity ? String(ctx.rawIdentity).slice(0, 80) : null,
    classifierReason: ctx.classifierReason ? String(ctx.classifierReason).slice(0, 160) : null,
    aiGuess: ctx.aiGuess ?? null,
    aiGuessConfirmed: Boolean(ctx.aiGuessConfirmed),
    secondOpinion: ctx.secondOpinion ? `${ctx.secondOpinion.make ?? ""} ${ctx.secondOpinion.model ?? ""}`.trim().slice(0, 60) : null,
    catalogueCandidateId
  };
  return { payload: out, trace };
}
function agreesViaCatalogue(lookup, make, guess, scout) {
  if (!lookup || !scout || !scout.make || !scout.model || !make || !guess) return false;
  try {
    const a = lookup(`${make} ${guess}`, make);
    const b = lookup(`${scout.make} ${scout.model}`, scout.make);
    return Boolean(a?.vehicleId && b?.vehicleId && a.vehicleId === b.vehicleId);
  } catch {
    return false;
  }
}

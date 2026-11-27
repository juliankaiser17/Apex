// Decision policy fitted on the dev set: exact / broader / candidates / retake.
// Signals: the model's own confidence, agreement with a second configuration, and the margin to its next candidate.
// The fitted thresholds are then applied unchanged to the held-out set.
import { wilson } from './stats.mjs';
import { showsModel, answersAgree } from './metrics.mjs';
import { isUnknown } from './score.mjs';

export function features(row, partnerRow = null) {
  const a = row.answer || {};
  const conf = Number.isFinite(Number(a.confidence)) ? Number(a.confidence) : null;
  const c2 = Array.isArray(a.candidates) && a.candidates.length > 1 ? Number(a.candidates[1]?.confidence) : null;
  return {
    showsModel: showsModel(a),
    namesMake: Boolean(a.make && !isUnknown(a.make) && a.is_car !== false),
    hasCandidates: Array.isArray(a.candidates) && a.candidates.filter(c => c && c.model).length >= 2,
    conf,
    familyConf: Number.isFinite(Number(a.level_confidence?.family)) ? Number(a.level_confidence.family) : conf,
    margin: conf !== null && Number.isFinite(c2) ? conf - c2 : null,
    agree: partnerRow ? answersAgree(a, partnerRow.answer) : null,
  };
}

/** Apply a policy { tExact, tBroader, requireAgree, minMargin } to one row. */
export function decide(policy, f) {
  if (!f.namesMake) return 'retake';
  const confOk = t => f.conf === null ? t <= 0 : f.conf >= t;
  const agreeOk = !policy.requireAgree || f.agree === true;
  const marginOk = policy.minMargin == null || f.margin === null || f.margin >= policy.minMargin;
  if (f.showsModel && confOk(policy.tExact) && agreeOk && marginOk) return 'exact';
  if (f.hasCandidates && confOk(policy.tCandidates ?? 1.01)) return 'candidates';
  if ((f.familyConf === null ? policy.tBroader <= 0 : f.familyConf >= policy.tBroader)) return 'broader';
  return 'retake';
}

/**
 * Outcome of a policy over rows: exact coverage, exact precision, and the false confident rate
 * (exact shown but wrong, or a non-car / retake photo named, over ALL photos).
 */
export function evaluatePolicy(policy, rows, partnerByPhoto = null) {
  let exact = 0, exactRight = 0, wrongShown = 0, broader = 0, candidates = 0, retake = 0;
  const carRows = rows.filter(r => (r.label.expected || 'car') === 'car');
  for (const r of rows) {
    const f = features(r, partnerByPhoto ? partnerByPhoto.get(r.photo) : null);
    const d = decide(policy, f);
    const isCar = (r.label.expected || 'car') === 'car';
    if (d === 'exact') { if (isCar) { exact++; if (r.score.exact) exactRight++; else wrongShown++; } else wrongShown++; }
    else if (d === 'broader') { broader++; if (!isCar) wrongShown++; }
    else if (d === 'candidates') candidates++;
    else retake++;
  }
  return {
    policy,
    coverageExact: wilson(exact, carRows.length),
    precisionExact: wilson(exactRight, exact),
    falseConfident: wilson(wrongShown, rows.length),
    counts: { exact, exactRight, wrongShown, broader, candidates, retake, n: rows.length },
  };
}

/**
 * Grid search on dev rows: the policy with the most correct exact answers whose false confident rate
 * is <= target (point estimate). Ties go to the stricter policy. Returns null if none meets the target.
 */
export function fitPolicy(rows, { target = 0.03, partnerByPhoto = null } = {}) {
  const grid = [];
  const ts = [0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];
  for (const tExact of ts) for (const requireAgree of partnerByPhoto ? [false, true] : [false]) for (const minMargin of [null, 0.1, 0.2]) {
    for (const tBroader of [0.5, 0.7, 0.9]) grid.push({ tExact, tBroader, requireAgree, minMargin, tCandidates: 0.3 });
  }
  let best = null;
  for (const p of grid) {
    const e = evaluatePolicy(p, rows, partnerByPhoto);
    if (e.falseConfident.p === null || e.falseConfident.p > target) continue;
    if (!best || e.counts.exactRight > best.counts.exactRight ||
      (e.counts.exactRight === best.counts.exactRight && e.counts.wrongShown < best.counts.wrongShown)) best = e;
  }
  return best;
}

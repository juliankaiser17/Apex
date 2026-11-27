// Metrics for scored benchmark rows. Every proportion comes with a Wilson interval and its n.
import { wilson, quantile, ece } from './stats.mjs';
import { norm, isUnknown, MAKE_ALIASES, scoreAnswer } from './score.mjs';

export const SEGMENT_FIELDS = ['category', 'region', 'lighting', 'distance', 'occlusion', 'modified', 'in_catalogue', 'group', 'set', 'angle'];
export const SMALL_N = 10;

const rate = (rows, pred) => {
  const k = rows.filter(pred).length;
  return wilson(k, rows.length);
};

/** Does this answer show a specific model (not just a make)? */
export const showsModel = a => Boolean(a && !isUnknown(a.make) && a.is_car !== false && a.retake !== true && a.model && !isUnknown(a.model));

/**
 * Core metrics for rows of ONE configuration. Each row: { photo, label, answer, score, ms, neurons, retries }.
 * decide(row) -> 'exact' | 'broader' | 'candidates' | 'retake' (default: exact when a model is shown, else retake).
 */
export function summarise(rows, { decide = r => (showsModel(r.answer) ? 'exact' : 'retake') } = {}) {
  const car = rows.filter(r => (r.label.expected || 'car') === 'car');
  const open = rows.filter(r => (r.label.expected || 'car') !== 'car');
  const withGen = car.filter(r => r.label.generation);
  const decided = rows.map(r => ({ ...r, decision: decide(r) }));
  const exactShown = decided.filter(r => r.decision === 'exact');
  const wrongShown = exactShown.filter(r => (r.label.expected || 'car') !== 'car' || !r.score.exact);
  const carExact = exactShown.filter(r => (r.label.expected || 'car') === 'car');
  const answeredConf = carExact.map(r => r.answer?.confidence);
  const neurons = rows.reduce((s, r) => s + (Number(r.neurons) || 0), 0);
  const exactRight = car.filter(r => r.score.exact).length;
  return {
    n: rows.length,
    nCar: car.length,
    nOpen: open.length,
    make: rate(car, r => r.score.make),
    family: rate(car, r => r.score.family),
    exact: rate(car, r => r.score.exact),
    generation: rate(withGen, r => r.score.generation),
    top3: rate(car, r => r.score.top3),
    openFalseIdentification: rate(open, r => r.score.falseIdentification),
    openCorrectAbstain: rate(open, r => r.score.correctAbstain),
    coverage: wilson(carExact.length, car.length),
    selectiveAccuracy: wilson(carExact.filter(r => r.score.exact).length, carExact.length),
    falseConfident: wilson(wrongShown.length, rows.length),
    calibration: ece(answeredConf, carExact.map(r => r.score.exact)),
    latencyMs: { p50: quantile(rows.map(r => r.ms), 0.5), p95: quantile(rows.map(r => r.ms), 0.95), max: quantile(rows.map(r => r.ms), 1) },
    tokens: { inAvg: avg(rows.map(r => r.promptTokens)), outAvg: avg(rows.map(r => r.outputTokens)) },
    retries: rows.reduce((s, r) => s + (Number(r.retries) || 0), 0),
    errors: rows.filter(r => r.ok === false).length,
    neurons: { total: round1(neurons), perPhoto: rows.length ? round1(neurons / rows.length) : null, perCorrectExact: exactRight ? round1(neurons / exactRight) : null },
  };
}

const avg = xs => { const v = xs.filter(x => typeof x === 'number' && Number.isFinite(x)); return v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const round1 = x => Math.round(x * 10) / 10;

/** summarise() per value of each segment field. Small segments are flagged, never hidden. */
export function bySegment(rows, opts) {
  const out = {};
  for (const f of SEGMENT_FIELDS) {
    const vals = [...new Set(rows.map(r => segValue(r.label, f)))];
    out[f] = {};
    for (const v of vals) {
      const sub = rows.filter(r => segValue(r.label, f) === v);
      out[f][v] = { ...summarise(sub, opts), tooSmall: sub.length < SMALL_N };
    }
  }
  return out;
}

export function segValue(label, f) {
  const v = label[f];
  if (v === undefined || v === null || v === '') return 'unlabelled';
  return String(v);
}

function makeKey(m) {
  const k = norm(m).trim();
  for (const [canon, aliases] of Object.entries(MAKE_ALIASES)) if (k === canon || aliases.includes(k)) return canon;
  return k.split(' ')[0];
}

/** Do two answers name the same car family? Independent of the label. */
export function answersAgree(a, b) {
  if (!showsModel(a) || !showsModel(b)) return false;
  if (makeKey(a.make) !== makeKey(b.make)) return false;
  const strip = (ans) => {
    let k = norm(ans.model).trim();
    for (const p of [norm(a.make).trim(), norm(b.make).trim()]) if (p && k.startsWith(p + ' ')) k = k.slice(p.length + 1);
    return k;
  };
  const x = strip(a), y = strip(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 2 && ` ${l} `.includes(` ${s} `);
}

/**
 * Agreement analysis for two configurations on the same photos (car labels only).
 * Agreement is a signal, not ground truth: report correctness given agreement and given disagreement.
 */
export function agreement(rowsA, rowsB) {
  const bByPhoto = new Map(rowsB.map(r => [r.photo, r]));
  const pairs = rowsA.filter(r => (r.label.expected || 'car') === 'car' && bByPhoto.has(r.photo)).map(r => ({ a: r, b: bByPhoto.get(r.photo) }));
  const agree = pairs.filter(p => answersAgree(p.a.answer, p.b.answer));
  const disagree = pairs.filter(p => !answersAgree(p.a.answer, p.b.answer));
  return {
    nPairs: pairs.length,
    agreeRate: wilson(agree.length, pairs.length),
    correctGivenAgree: wilson(agree.filter(p => p.a.score.family).length, agree.length),
    exactGivenAgree: wilson(agree.filter(p => p.a.score.exact).length, agree.length),
    bothWrongGivenAgree: wilson(agree.filter(p => !p.a.score.family && !p.b.score.family).length, agree.length),
    aCorrectGivenDisagree: wilson(disagree.filter(p => p.a.score.family).length, disagree.length),
    bCorrectGivenDisagree: wilson(disagree.filter(p => p.b.score.family).length, disagree.length),
    agreeButWrong: agree.filter(p => !p.a.score.family).map(p => ({ photo: p.a.photo, a: `${p.a.answer?.make} ${p.a.answer?.model}`, b: `${p.b.answer?.make} ${p.b.answer?.model}` })),
  };
}

/**
 * Majority vote over 2+ configurations: the first answer that at least `need` configurations agree with.
 * Returns synthetic rows (config 'vote:...') that can be passed to summarise(). Cost and latency add up
 * (the calls would run in parallel in production, so latency is also reported as the max).
 */
export function vote(rowSets, { need = 2, name } = {}) {
  const photos = [...new Set(rowSets[0].map(r => r.photo))];
  const index = rowSets.map(rs => new Map(rs.map(r => [r.photo, r])));
  return photos.filter(p => index.every(m => m.has(p))).map(p => {
    const rs = index.map(m => m.get(p));
    let winner = null;
    for (const r of rs) {
      if (rs.filter(o => answersAgree(r.answer, o.answer)).length >= need) { winner = r; break; }
    }
    const label = rs[0].label;
    const answer = winner ? winner.answer : { make: 'unknown', model: null, is_car: true, retake: true };
    return {
      photo: p, label, config: name || `vote${need}of${rs.length}`, answer,
      score: scoreAnswer(label, answer),
      ms: Math.max(...rs.map(r => r.ms || 0)), msSum: rs.reduce((s, r) => s + (r.ms || 0), 0),
      neurons: rs.reduce((s, r) => s + (Number(r.neurons) || 0), 0),
      promptTokens: rs.reduce((s, r) => s + (r.promptTokens || 0), 0), outputTokens: rs.reduce((s, r) => s + (r.outputTokens || 0), 0),
      ok: rs.every(r => r.ok !== false),
    };
  });
}

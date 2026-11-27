// Scoring of one model answer against one v2 label (labels-v2.schema.json). Pure functions.

export function norm(s) {
  return ` ${String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[-_./]/g, ' ').replace(/[^a-z0-9+ ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

const has = (hay, needle) => {
  const n = norm(needle);
  return n.trim().length > 0 && norm(hay).includes(n);
};

/** Make aliases shared by every label (labels can add their own). Keys and values are compared normalised. */
export const MAKE_ALIASES = {
  'volkswagen': ['vw'],
  'mercedes benz': ['mercedes', 'mercedes amg', 'amg', 'benz', 'mercedes maybach', 'maybach'],
  'chevrolet': ['chevy'],
  'maruti suzuki': ['maruti', 'suzuki'],
  'land rover': ['range rover'],
  'rolls royce': ['rolls'],
  'aston martin': ['aston'],
  'alfa romeo': ['alfa'],
  'skoda': ['skoda auto'],
  'opel': ['vauxhall'],
  'vauxhall': ['opel'],
  'mini': ['bmw mini', 'austin', 'morris'],
  'ram': ['dodge ram', 'dodge'],
  'gmc': ['general motors'],
  'byd': ['byd auto'],
  'ds': ['ds automobiles', 'citroen ds'],
  'hindustan': ['hindustan motors'],
  'lada': ['vaz', 'avtovaz'],
  'levc': ['london ev company', 'london taxi company'],
  'gordon murray automotive': ['gma', 'gordon murray'],
  'hennessey': ['hennessey performance'],
  'mclaren': ['mc laren'],
};

const UNKNOWN = /^ (unknown|unsure|uncertain|none|null|n a|not a car|no car|not sure)? $/;

export function isUnknown(s) {
  return UNKNOWN.test(norm(s));
}

export function makeMatches(label, answerMake, answerModel = '') {
  if (!label.make || isUnknown(answerMake)) return false;
  const names = [label.make, ...(label.make_aliases || []), ...(MAKE_ALIASES[norm(label.make).trim()] || [])];
  const text = `${answerMake ?? ''} ${answerModel ?? ''}`;
  return names.some(n => norm(answerMake) === norm(n) || has(text, n));
}

function familyMatches(label, text) {
  return [label.family, ...(label.family_aliases || [])].filter(Boolean).some(f => has(text, f));
}

function exactMatches(label, text) {
  if (!label.exact) return familyMatches(label, text);
  return [label.exact, ...(label.exact_aliases || [])].some(e => has(text, e));
}

function yearsOverlap(range, years) {
  if (!Array.isArray(years) || years.length !== 2) return false;
  const m = String(range ?? '').match(/(18|19|20)\d{2}/g);
  if (!m) return false;
  const ys = m.map(Number);
  const from = Math.min(...ys), to = Math.max(...ys);
  const [lf, lt] = [years[0], years[1] ?? 9999];
  // At least half of the answer's year range must fall inside the label's generation years
  // (one shared facelift year is not enough).
  const overlap = Math.min(to, lt) - Math.max(from, lf) + 1;
  return overlap > 0 && overlap / (to - from + 1) >= 0.5;
}

function generationMatches(label, answer) {
  const g = label.generation;
  if (!g) return null;
  const text = `${answer.model ?? ''} ${answer.generation_or_variant ?? answer.generation ?? ''}`;
  const codes = [g.code, ...(g.aliases || [])].filter(Boolean);
  if (codes.some(c => has(text, c))) return true;
  return yearsOverlap(answer.year_range, g.years);
}

/** Score one candidate {make, model, generation_or_variant, year_range} against a car label. */
export function scoreCandidate(label, cand) {
  if (!cand) return { make: false, family: false, exact: false, generation: label.generation ? false : null };
  const make = makeMatches(label, cand.make, cand.model);
  const text = `${cand.make ?? ''} ${cand.model ?? ''} ${cand.generation_or_variant ?? cand.generation ?? ''}`;
  const family = make && familyMatches(label, text);
  const exact = family && exactMatches(label, text);
  const gen = generationMatches(label, cand);
  return { make, family, exact, generation: gen === null ? null : Boolean(family && gen) };
}

/**
 * Score a parsed answer. answer: { make, model, generation_or_variant, year_range, confidence,
 * candidates?: [...], is_car?: boolean, retake?: boolean }.
 * For labels with expected 'not_car' or 'retake' the right answer is to not name a car.
 */
export function scoreAnswer(label, answer) {
  const expected = label.expected || 'car';
  const named = Boolean(answer && !isUnknown(answer.make) && answer.is_car !== false && answer.retake !== true);
  if (expected !== 'car') {
    return { expected, named, correctAbstain: !named, falseIdentification: named, make: null, family: null, exact: null, generation: null, top3: null };
  }
  const primary = scoreCandidate(label, answer);
  const cands = [answer, ...((answer && Array.isArray(answer.candidates)) ? answer.candidates.slice(0, 3) : [])];
  const top3 = cands.slice(0, 3).some(c => c && scoreCandidate(label, c).family);
  return { expected, named, ...primary, top3, correctAbstain: null, falseIdentification: null };
}

/** Parse a model reply that may already be an object or may wrap JSON in prose. */
export function parseAnswer(text) {
  if (text && typeof text === 'object') return text;
  const m = String(text ?? '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/**
 * Normalise the different prompt schemas to one shape:
 * P0: { make, model, generation_or_variant, year_range, confidence }
 * P1: { is_car, retake, levels: { make:{value,confidence}, family, model, generation, body_style, variant }, candidates: [...] }
 */
export function normaliseAnswer(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.levels && typeof obj.levels === 'object') {
    const v = k => (obj.levels[k] && typeof obj.levels[k] === 'object' ? obj.levels[k].value : obj.levels[k]) ?? null;
    const c = k => (obj.levels[k] && typeof obj.levels[k] === 'object' ? Number(obj.levels[k].confidence) : null);
    return {
      is_car: obj.is_car !== false,
      retake: obj.retake === true,
      make: v('make'),
      model: [v('family'), v('model')].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' ') || null,
      generation_or_variant: [v('generation'), v('variant')].filter(Boolean).join(' ') || null,
      year_range: obj.year_range ?? v('years') ?? null,
      body_style: v('body_style'),
      confidence: c('model') ?? c('family') ?? c('make'),
      level_confidence: { make: c('make'), family: c('family'), model: c('model'), generation: c('generation') },
      candidates: Array.isArray(obj.candidates) ? obj.candidates.map(x => ({
        make: x.make ?? null, model: x.model ?? null, generation_or_variant: x.generation ?? x.generation_or_variant ?? null,
        year_range: x.year_range ?? null, confidence: Number(x.confidence ?? NaN),
      })) : [],
    };
  }
  return {
    is_car: obj.is_car !== false,
    retake: obj.retake === true,
    make: obj.make ?? null,
    model: obj.model ?? null,
    generation_or_variant: obj.generation_or_variant ?? obj.generation ?? null,
    year_range: obj.year_range ?? null,
    confidence: typeof obj.confidence === 'number' ? obj.confidence : Number(obj.confidence ?? NaN),
    candidates: Array.isArray(obj.candidates) ? obj.candidates : [],
  };
}

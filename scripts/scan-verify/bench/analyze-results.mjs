// Turns stored run results into the phase 1 tables. Offline only: reads results.json files, makes no calls.
//
//   node scripts/scan-verify/bench/analyze-results.mjs --labels=<file>[,..] [--provider=<run dir>[,..]] [--e2e=<run dir>[,..]]
//        [--out=<dir>] [--target=0.03] [--partner=<config>]
//
// Provider-only and end-to-end results are reported in separate sections. Every proportion has a 95 % Wilson
// interval and its n; segments with n < 10 are marked; pairwise differences use exact McNemar with Holm adjustment.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLabels, readRows, writeJson } from './lib/manifest.mjs';
import { scoreAnswer, normaliseAnswer } from './lib/score.mjs';
import { summarise, bySegment, agreement, vote, SEGMENT_FIELDS } from './lib/metrics.mjs';
import { pairedMcnemar, holm, bootstrapDiff } from './lib/stats.mjs';
import { fitPolicy, evaluatePolicy } from './lib/policy.mjs';

const pct = w => (w && w.p !== null ? `${(w.p * 100).toFixed(1)} % [${(w.lo * 100).toFixed(1)}–${(w.hi * 100).toFixed(1)}] (${w.k}/${w.n})` : `n/a (0/${w?.n ?? 0})`);

export function attachLabels(rows, labels) {
  const by = new Map(labels.map(l => [l.photo, l]));
  // One row per photo x configuration: a later answered row replaces an earlier one (reruns after a failure).
  const latest = new Map();
  for (const r of rows) {
    const key = `${r.photo}|${r.config || `${r.model}/P0`}`;
    const prev = latest.get(key);
    const answered = x => Boolean(x?.answer && (x.answer.make || x.answer.model));
    if (!prev || answered(r) || !answered(prev)) latest.set(key, r);
  }
  return [...latest.values()].filter(r => by.has(r.photo)).map(r => {
    const label = by.get(r.photo);
    // Rows from benchmark-open.mjs (2026-11-27) have no config field; their prompt is byte-identical to P0.
    const config = r.config || `${r.model}/P0`;
    return { ...r, config, label, answer: normaliseAnswer(r.answer) || {}, score: scoreAnswer(label, normaliseAnswer(r.answer) || {}) };
  });
}

/** Expand e2e rows into two configurations on the same photos: the raw main-call answer and what the user got. */
export function e2eConfigs(rows, labels) {
  const by = new Map(labels.map(l => [l.photo, l]));
  const out = { 'e2e:raw-main': [], 'e2e:final': [] };
  for (const r of rows) {
    const label = by.get(r.photo);
    if (!label) continue;
    const base = { photo: r.photo, label, ms: r.ms, neurons: r.neurons, ok: r.httpStatus === 200 };
    out['e2e:raw-main'].push({ ...base, config: 'e2e:raw-main', answer: r.rawMain || {}, score: scoreAnswer(label, r.rawMain || {}) });
    out['e2e:final'].push({ ...base, config: 'e2e:final', answer: r.final || {}, score: scoreAnswer(label, r.final || {}) });
  }
  return out;
}

/** How the production pipeline changed the model's own answer, photo by photo. */
export function downgradeTable(rows, labels) {
  const by = new Map(labels.map(l => [l.photo, l]));
  const t = { rawRightFinalRight: 0, rawRightFinalMakeOnly: 0, rawRightFinalWrong: 0, rawWrongFinalRight: 0, rawWrongFinalWrong: 0, rawWrongFinalMakeOnly: 0, n: 0, examples: [] };
  for (const r of rows) {
    const label = by.get(r.photo);
    if (!label || (label.expected || 'car') !== 'car') continue;
    const raw = scoreAnswer(label, r.rawMain || {}), fin = scoreAnswer(label, r.final || {});
    const makeOnly = !r.final?.model;
    t.n++;
    if (raw.family && fin.family) t.rawRightFinalRight++;
    else if (raw.family && makeOnly) { t.rawRightFinalMakeOnly++; t.examples.push({ photo: r.photo, raw: `${r.rawMain?.make} ${r.rawMain?.model}`, final: `${r.final?.status} ${r.final?.make}`, calls: r.callKinds?.join('+') }); }
    else if (raw.family) t.rawRightFinalWrong++;
    else if (fin.family) t.rawWrongFinalRight++;
    else if (makeOnly) t.rawWrongFinalMakeOnly++;
    else t.rawWrongFinalWrong++;
  }
  return t;
}

/** Test-retest: the same photos in two passes (fresh processes). Flips come from the uncontrolled pairwise order. */
export function retest(rows) {
  const by = new Map();
  for (const r of rows) { if (!by.has(r.photo)) by.set(r.photo, []); by.get(r.photo).push(r); }
  let pairs = 0, flips = 0;
  const flipped = [];
  for (const [photo, rs] of by) {
    if (rs.length < 2) continue;
    pairs++;
    const key = r => `${r.final?.status}|${r.final?.make}|${r.final?.model}`;
    if (new Set(rs.map(key)).size > 1) { flips++; flipped.push({ photo, results: rs.map(key) }); }
  }
  return { pairs, flips, flipped };
}

function summaryLine(name, s) {
  return `| ${name} | ${s.nCar} | ${pct(s.exact)} | ${pct(s.family)} | ${pct(s.make)} | ${pct(s.generation)} | ${pct(s.top3)} | ${pct(s.falseConfident)} | ${pct(s.openFalseIdentification)} | ${s.latencyMs.p50 == null ? 'n/a' : Math.round(s.latencyMs.p50)} / ${s.latencyMs.p95 == null ? 'n/a' : Math.round(s.latencyMs.p95)} | ${s.neurons.perPhoto ?? 'n/a'} | ${s.neurons.perCorrectExact ?? 'n/a'} |`;
}
const HEAD = '| Configuration | n cars | Exact model | Family | Make | Generation | Top-3 | False confident (all photos) | Open set: false ID | p50 / p95 ms | Neurons / photo | Neurons / correct |\n|---|---|---|---|---|---|---|---|---|---|---|---|';

export function analyse({ labels, providerRows = [], e2eRows = [], target = 0.03, partner = null }) {
  const configs = {};
  for (const r of attachLabels(providerRows, labels)) (configs[r.config] ||= []).push(r);
  const e2e = e2eRows.length ? e2eConfigs(e2eRows, labels) : {};
  const out = { provider: {}, e2e: {}, pairs: [], votes: [], policy: null };
  const lines = ['# Recognition phase 1: measured results', '', `Generated ${new Date().toISOString()} from stored runs (no calls). Intervals: 95 % Wilson. "False confident" = an exact model shown that is wrong, or a car named on a non-car / retake photo, over all photos.`, ''];

  lines.push('## A. Provider-only (what the models answer)', '', HEAD);
  for (const [k, rows] of Object.entries(configs)) { const s = summarise(rows); out.provider[k] = s; lines.push(summaryLine(k, s)); }
  lines.push('');

  const keys = Object.keys(configs);
  if (keys.length > 1) {
    lines.push('### Paired differences in exact accuracy (same photos; exact McNemar, Holm-adjusted)', '', '| A | B | A right, B wrong | A wrong, B right | p | p (Holm) | Exact diff A−B [bootstrap 95 %] |', '|---|---|---|---|---|---|---|');
    const tests = [];
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const bMap = new Map(configs[keys[j]].map(r => [r.photo, r]));
      const common = configs[keys[i]].filter(r => (r.label.expected || 'car') === 'car' && bMap.has(r.photo));
      const a = common.map(r => Boolean(r.score.exact)), b = common.map(r => Boolean(bMap.get(r.photo).score.exact));
      const mc = pairedMcnemar(a, b);
      const bs = bootstrapDiff(a, b, xs => (xs.length ? xs.filter(Boolean).length / xs.length : 0), { B: 10000 });
      tests.push({ nameA: keys[i], nameB: keys[j], aOnly: mc.b, bOnly: mc.c, n: mc.n, p: mc.p, boot: bs, agreement: agreement(configs[keys[i]], configs[keys[j]]) });
    }
    const adj = holm(tests.map(t => t.p));
    tests.forEach((t, i) => { t.pHolm = adj[i]; lines.push(`| ${t.nameA} | ${t.nameB} | ${t.aOnly} | ${t.bOnly} | ${t.p.toFixed(4)} | ${t.pHolm.toFixed(4)} | ${t.boot.diff === null ? 'n/a' : `${(t.boot.diff * 100).toFixed(1)} pts [${(t.boot.lo * 100).toFixed(1)}, ${(t.boot.hi * 100).toFixed(1)}]`} |`); });
    out.pairs = tests;
    lines.push('', '### Agreement is a signal, not proof: correctness given agreement and disagreement', '', '| A | B | Agree | A right given agree | Both wrong given agree | A right given disagree | B right given disagree |', '|---|---|---|---|---|---|---|');
    for (const t of tests) lines.push(`| ${t.nameA} | ${t.nameB} | ${pct(t.agreement.agreeRate)} | ${pct(t.agreement.correctGivenAgree)} | ${pct(t.agreement.bothWrongGivenAgree)} | ${pct(t.agreement.aCorrectGivenDisagree)} | ${pct(t.agreement.bCorrectGivenDisagree)} |`);
    lines.push('');
  }
  if (keys.length >= 3) {
    const ranked = [...keys].sort((x, y) => (out.provider[y].exact.p ?? 0) - (out.provider[x].exact.p ?? 0)).slice(0, 3);
    const v = vote(ranked.map(k => configs[k]), { need: 2, name: `vote 2 of 3 (${ranked.join(', ')})` });
    const s = summarise(v);
    out.votes.push({ members: ranked, summary: s });
    lines.push('### Majority vote of the three most accurate configurations', '', HEAD, summaryLine(v[0]?.config ?? 'vote', s), '', 'Vote cost is the sum of the three calls; latency is the slowest of the three (they would run in parallel).', '');
  }

  lines.push('### Segments (provider-only, exact model)', '');
  for (const [k, rows] of Object.entries(configs)) {
    const seg = bySegment(rows);
    lines.push(`#### ${k}`, '', '| Field | Value | n | Exact model | Make | False confident |', '|---|---|---|---|---|---|');
    for (const f of SEGMENT_FIELDS) for (const [v, s] of Object.entries(seg[f])) lines.push(`| ${f} | ${v}${s.tooSmall ? ' (n < 10: too small to conclude)' : ''} | ${s.n} | ${pct(s.exact)} | ${pct(s.make)} | ${pct(s.falseConfident)} |`);
    lines.push('');
  }

  if (e2eRows.length) {
    lines.push('## B. End-to-end (what users get from the unmodified production handler)', '', HEAD);
    for (const [k, rows] of Object.entries(e2e)) { const s = summarise(rows); out.e2e[k] = s; lines.push(summaryLine(k, s)); }
    const dg = downgradeTable(e2eRows, labels);
    out.downgrade = dg;
    lines.push('', '### How the pipeline changed the model\'s own answer (family level, car photos)', '', '| Raw right → final right | Raw right → make only | Raw right → final wrong | Raw wrong → final right | Raw wrong → make only | Raw wrong → final wrong | n |', '|---|---|---|---|---|---|---|',
      `| ${dg.rawRightFinalRight} | ${dg.rawRightFinalMakeOnly} | ${dg.rawRightFinalWrong} | ${dg.rawWrongFinalRight} | ${dg.rawWrongFinalMakeOnly} | ${dg.rawWrongFinalWrong} | ${dg.n} |`, '');
    if (dg.examples.length) { lines.push('Right raw answers the user never saw:', ''); for (const e of dg.examples.slice(0, 40)) lines.push(`- ${e.photo}: model said ${e.raw}; user got ${e.final} (calls ${e.calls})`); lines.push(''); }
    const rt = retest(e2eRows);
    out.retest = rt;
    if (rt.pairs) lines.push(`### Test-retest: ${rt.flips} of ${rt.pairs} photos gave a different final result in the second pass.`, '');
  }

  // Calibrated decision policy: fitted on dev only, then applied unchanged to held-out.
  const policyKey = partner ? keys.find(k => k !== partner) : keys[0];
  if (policyKey) {
    const dev = configs[policyKey].filter(r => (r.label.set || r.set || 'dev') === 'dev');
    const held = configs[policyKey].filter(r => (r.label.set || r.set) === 'heldout');
    const partnerMap = partner && configs[partner] ? new Map(configs[partner].map(r => [r.photo, r])) : null;
    const fit = fitPolicy(dev, { target, partnerByPhoto: partnerMap });
    out.policy = { config: policyKey, partner, target, dev: fit, heldout: fit && held.length ? evaluatePolicy(fit.policy, held, partnerMap) : null };
    lines.push('## C. Decision policy (fitted on dev, checked on held-out)', '', `Configuration ${policyKey}${partner ? ` with agreement from ${partner}` : ''}; target false confident rate ≤ ${(target * 100).toFixed(1)} %.`, '');
    if (!fit) lines.push('No policy on the grid meets the target on dev.', '');
    else {
      lines.push(`Policy: ${JSON.stringify(fit.policy)}`, '', '| Set | Exact coverage | Exact precision | False confident | Broader | Candidates | Retake |', '|---|---|---|---|---|---|---|',
        `| dev | ${pct(fit.coverageExact)} | ${pct(fit.precisionExact)} | ${pct(fit.falseConfident)} | ${fit.counts.broader} | ${fit.counts.candidates} | ${fit.counts.retake} |`);
      if (out.policy.heldout) { const h = out.policy.heldout; lines.push(`| held-out | ${pct(h.coverageExact)} | ${pct(h.precisionExact)} | ${pct(h.falseConfident)} | ${h.counts.broader} | ${h.counts.candidates} | ${h.counts.retake} |`); }
      lines.push('');
    }
  }
  return { out, markdown: lines.join('\n') };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const get = (k, d) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  const labels = get('labels', '').split(',').filter(Boolean).flatMap(f => loadLabels(f));
  const providerRows = get('provider', '').split(',').filter(Boolean).flatMap(d => readRows(d));
  const e2eRows = get('e2e', '').split(',').filter(Boolean).flatMap(d => readRows(d));
  if (!labels.length) { console.error('usage: see the header of scripts/scan-verify/bench/analyze-results.mjs'); process.exit(2); }
  const { out, markdown } = analyse({ labels, providerRows, e2eRows, target: Number(get('target', '0.03')), partner: get('partner', null) });
  const dir = get('out', '');
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'RESULTS.md'), markdown); writeJson(path.join(dir, 'results-summary.json'), out); console.log(`wrote ${path.join(dir, 'RESULTS.md')}`); }
  else console.log(markdown);
}

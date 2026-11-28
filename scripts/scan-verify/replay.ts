/**
 * Window 6 offline replay (zero neurons). Feeds the RECORDED 2026-11-27 benchmark answers through the UNMODIFIED
 * production handler (src/api/analyze.ts -> engine -> worker pool -> CloudflareVisionProvider -> discriminator ->
 * hierarchical classifier -> confidence -> formatScanResponse -> window 5 second opinion). Only Cloudflare is faked
 * (scripts/scan-verify/replay-fake.mjs) and Supabase is the bench stub. Nothing protected is imported for editing.
 *
 * Run (PowerShell or bash):
 *   BENCH_E2E_FAKE=scripts/scan-verify/replay-fake.mjs BENCH_STUB_RATELIMIT=off node node_modules/tsx/dist/cli.mjs \
 *     --import ./scripts/ui-migration/no-network.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs \
 *     scripts/scan-verify/replay.ts [--out=docs/ui-migration/recognition] [--tag=baseline] [--verify=echo] [--pairwise=raw]
 *
 * Honest limits (also written into the outputs):
 *  - The recorded answers come from the benchmark's simple P0 prompt, not the production two-pass prompt. They are
 *    wrapped into the production schema with EMPTY pass-1 observations (none were recorded): SYNTHETIC wrapper.
 *    Rules that read observation text (keyword locks, "coach"/"bus", livery) therefore cannot fire in this replay.
 *  - Verify A and the pairwise call have no recorded answers: they are stubbed (modes below) and reported.
 *  - Image bytes are synthetic noise (one per photo and mode); nothing downstream reads pixels except the size gate.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { loadLabels, REPO } from './bench/lib/manifest.mjs';
import { scoreAnswer, normaliseAnswer } from './bench/lib/score.mjs';
import { answersAgree } from './bench/lib/metrics.mjs';
import { splitByIdentity } from './bench/lib/split.mjs';
import { wilson } from './bench/lib/stats.mjs';
import { prepareEnv, mockReqRes } from './bench/run-e2e.mjs';

const argv = process.argv.slice(2);
const get = (k: string, d: string) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const OUT = path.join(REPO, get('out', 'docs/ui-migration/recognition'));
const TAG = get('tag', 'baseline');
const VERIFY = get('verify', 'echo');
const PAIRWISE = get('pairwise', 'raw');
const FIXTURE = path.join(REPO, 'scripts/scan-verify/fixtures/recorded-2026-11-27/answers.json');
export const HELDOUT_SEED = 20261127;

/** Build the fixture file from the stored benchmark runs (docs/ui-migration/test-runs is untracked). */
function buildFixtures() {
  const runs = ['accuracy-2026-11-27T03-52-48-248Z', 'accuracy-2026-11-27T03-56-43-962Z', 'accuracy-2026-11-27T10-53-14-365Z'];
  const out: Record<string, any> = {};
  for (const r of runs) {
    const p = path.join(REPO, 'docs/ui-migration/test-runs', r, 'results.json');
    if (!fs.existsSync(p)) continue;
    for (const row of JSON.parse(fs.readFileSync(p, 'utf8')).rows) {
      const ans = normaliseAnswer(row.answer);
      if (!ans || !(ans.make || ans.model)) { out[row.photo] ||= {}; continue; } // failed / unparsed row: a later run fills it
      (out[row.photo] ||= {})[row.model] = { make: ans.make, model: ans.model, generation_or_variant: ans.generation_or_variant || null, confidence: ans.confidence, run: r };
    }
  }
  fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
  fs.writeFileSync(FIXTURE, JSON.stringify({ _about: 'Recorded Llama 3.2 11B (llama32) and Llama 4 Scout (scout) answers to the benchmark P0 prompt, 2026-11-27 (owner-approved live runs). Source: docs/ui-migration/test-runs/accuracy-*/results.json.', photos: out }, null, 1));
  return out;
}

function noiseJpeg(seed: number) {
  const w = 640, h = 400, buf = Buffer.alloc(w * h * 3);
  let s = seed >>> 0;
  for (let i = 0; i < buf.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; buf[i] = s >>> 24; }
  return sharp(buf, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 80 }).toBuffer();
}

const level = (r: any) => (!r || !r.model ? (r?.make && !/unknown/i.test(r.make) ? 'make' : 'none') : (r.generation ? 'generation' : 'model'));
const shows = (r: any) => Boolean(r && r.model);
const csv = (v: any) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function scan(handler: any, photo: string, idx: number, mode: number, current: any, guessEnabled: boolean) {
  globalThis.__replayCurrent = { photo, ...current };
  if (guessEnabled) delete process.env.AI_GUESS_ENABLED; else process.env.AI_GUESS_ENABLED = 'false';
  const img = await noiseJpeg(idx * 1000 + mode);
  const before = (globalThis.__benchCalls || []).length;
  const logs: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  const capLog = (...a: any[]) => { const l = a.map(x => (typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(' '); if (/HierarchicalClassifier|Suspicious|pairwise|lock|abstain|ai_guess_check|discriminator/i.test(l)) logs.push(l.slice(0, 400)); };
  console.log = capLog; console.warn = capLog; console.error = capLog;
  const { req, res, done } = mockReqRes({ imageBase64: img.toString('base64'), idempotencyKey: `replay-${TAG}-${idx}-${mode}-${Date.now()}`, authed: false });
  try { await Promise.race([Promise.resolve(handler(req, res)).then(() => done), done]); }
  finally { console.log = orig.log; console.warn = orig.warn; console.error = orig.error; }
  const calls = (globalThis.__benchCalls || []).slice(before).map((c: any) => c.kind);
  return { http: res.statusCode, body: res.body || {}, calls, logs };
}

async function main() {
  const fixtures = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).photos : buildFixtures();
  const labels = [...loadLabels('scripts/scan-verify/labels-2026-11-27.json'), ...loadLabels('scripts/scan-verify/labels-rare-2026-11-27.json')];
  const split = splitByIdentity(labels, { seed: HELDOUT_SEED, heldoutShare: 1 / 3, stratifyBy: 'schema' });
  const { canonicalVehicleRegistry } = await import('../../src/ai-engine/canonical/canonicalVehicleRegistry');
  prepareEnv({ live: false, cred: null });
  const handler = (await import('../../src/api/analyze')).default;

  const rows: any[] = [];
  for (const [idx, label] of labels.entries()) {
    const fx = fixtures[label.photo] || {};
    const llama = fx.llama32 || null;
    const scout = fx.scout || null;
    const inCat = Boolean(canonicalVehicleRegistry.lookupByTextOrAlias(`${label.make} ${label.family}`, label.make));
    const cur = { llama: llama || { make: 'unknown', model: 'unknown' }, scout, verify: VERIFY, pairwise: PAIRWISE, observations: null };
    const post = await scan(handler, label.photo, idx, 1, cur, false); // window 5 off: what the classifier produced
    const fin = await scan(handler, label.photo, idx, 2, cur, true);   // window 5 on: what the user sees today
    const rawS = scoreAnswer(label, llama || {});
    const scoutS = scoreAnswer(label, scout || {});
    const pb = post.body, fb = fin.body;
    const postId = { make: pb.make, model: pb.model, generation: pb.generation };
    const finId = { make: fb.make, model: fb.model, generation: fb.generation };
    // A result only counts as right when it shows a model: a make-only answer whose make text contains the model name
    // (e.g. make "Lykan Hypersport") must not score as a right model.
    const postS0 = scoreAnswer(label, postId), finS0 = scoreAnswer(label, finId);
    const postS = { ...postS0, family: Boolean(shows(pb) && postS0.family) }, finS = { ...finS0, family: Boolean(shows(fb) && finS0.family) };
    let stage = 'kept';
    if (rawS.family && !shows(pb)) stage = shows(fb) && finS.family ? 'classifier -> make-only; rescued by window 5' : 'classifier -> make-only';
    else if (rawS.family && shows(pb) && !postS.family) stage = 'classifier -> different model';
    else if (rawS.family && shows(pb) && postS.family && !finS.family) stage = 'lost after classifier';
    else if (!rawS.family) stage = shows(fb) ? (finS.family ? 'raw wrong, final right' : 'raw wrong, shown') : 'raw wrong, make-only';
    rows.push({
      photo: label.photo, set: split.assignment[label.photo], truth: label.display || `${label.make} ${label.family}`, in_catalogue: inCat,
      raw: llama ? `${llama.make} ${llama.model}` : 'NO RECORDED ANSWER', raw_conf: llama?.confidence ?? null, raw_correct: rawS.family,
      scout: scout ? `${scout.make} ${scout.model}` : null, scout_correct: scoutS.family, agree: answersAgree(llama, scout),
      post_status: pb.status, post_identity: [pb.make, pb.model, pb.generation].filter(Boolean).join(' '), post_level: level(postId), post_correct: postS.family,
      final_status: fb.status, final_identity: [fb.make, fb.model, fb.generation].filter(Boolean).join(' '), final_level: level(finId), final_correct: finS.family,
      final_overall_conf: fb.confidence?.overall_score ?? null, final_specificity: fb.specificity_level,
      stage, reason: pb.reason, calls_post: post.calls.join('+'), calls_final: fin.calls.join('+'), http: `${post.http}/${fin.http}`,
      logs: post.logs.slice(0, 4).join(' | '),
    });
  }

  const cols = Object.keys(rows[0]);
  const write = (file: string, rs: any[]) => fs.writeFileSync(file, [cols.join(','), ...rs.map(r => cols.map(c => csv(r[c])).join(','))].join('\n'));
  fs.mkdirSync(OUT, { recursive: true });
  const name = TAG === 'baseline' ? 'REPLAY_BASELINE' : `REPLAY_${TAG.toUpperCase()}`;
  write(path.join(OUT, `${name}.csv`), rows.filter(r => r.set === 'dev'));
  write(path.join(OUT, `${name}_HELDOUT.csv`), rows.filter(r => r.set === 'heldout'));

  const summarise = (rs: any[]) => {
    const car = rs.filter(r => r.raw !== 'NO RECORDED ANSWER');
    const k = (f: (r: any) => boolean) => car.filter(f).length;
    return {
      n: car.length,
      rawModelAccuracy: wilson(k(r => r.raw_correct), car.length),
      postClassifierModelAccuracy: wilson(k(r => r.post_correct), car.length),
      finalModelAccuracy: wilson(k(r => r.final_correct), car.length),
      A1_rawRight_postMakeOnly: k(r => r.raw_correct && r.post_level === 'make'),
      A1_rawRight_finalMakeOnly: k(r => r.raw_correct && r.final_level === 'make'),
      A2_rawRight_finalWrong: k(r => r.raw_correct && r.final_level !== 'make' && !r.final_correct),
      B_rawWrong: k(r => !r.raw_correct),
      C_llamaScoutDisagree: k(r => !r.agree),
      D_rawRight_notInCatalogue: k(r => r.raw_correct && !r.in_catalogue),
      rawRight_inCatalogue: k(r => r.raw_correct && r.in_catalogue),
      wrongConfident_raw: k(r => !r.raw_correct && (r.raw_conf ?? 0) >= 0.7),
      wrongConfident_post: k(r => r.post_level !== 'make' && r.post_level !== 'none' && !r.post_correct),
      wrongConfident_final: k(r => r.final_level !== 'make' && r.final_level !== 'none' && !r.final_correct),
      finalStatuses: car.reduce((m: any, r: any) => { m[r.final_status] = (m[r.final_status] || 0) + 1; return m; }, {}),
      postStatuses: car.reduce((m: any, r: any) => { m[r.post_status] = (m[r.post_status] || 0) + 1; return m; }, {}),
      callPatterns: car.reduce((m: any, r: any) => { m[r.calls_post] = (m[r.calls_post] || 0) + 1; return m; }, {}),
      distinctFinalOverallConf: [...new Set(car.map(r => r.final_overall_conf))].slice(0, 10),
    };
  };
  const summary = {
    tag: TAG, verify: VERIFY, pairwise: PAIRWISE, heldoutSeed: HELDOUT_SEED,
    heldoutPhotos: rows.filter(r => r.set === 'heldout').length, devPhotos: rows.filter(r => r.set === 'dev').length,
    all: summarise(rows), dev: summarise(rows.filter(r => r.set === 'dev')), heldout: summarise(rows.filter(r => r.set === 'heldout')),
    blocked: (globalThis as any).__benchBlocked || [], pairwiseCalls: (globalThis as any).__replayPairwise || [],
    limits: 'Recorded P0 answers wrapped into the production schema with empty observations (SYNTHETIC wrapper); Verify A / pairwise stubbed; image bytes synthetic.',
  };
  fs.writeFileSync(path.join(OUT, `${name}_summary.json`), JSON.stringify(summary, null, 1));
  // Print the dev split per photo; held-out only as totals (it is not inspected while tuning).
  for (const r of rows.filter(r => r.set === 'dev')) console.log(`${r.raw_correct ? 'R+' : 'R-'} ${String(r.truth).slice(0, 30).padEnd(30)} raw ${String(r.raw).slice(0, 28).padEnd(28)} post ${String(r.post_status).padEnd(16)} ${String(r.post_identity).slice(0, 26).padEnd(26)} final ${String(r.final_status).padEnd(16)} ${String(r.final_identity).slice(0, 26).padEnd(26)} cat=${r.in_catalogue ? 'Y' : 'n'} ${r.calls_post}`);
  console.log(JSON.stringify({ dev: summary.dev, heldout: { n: summary.heldout.n, finalModelAccuracy: summary.heldout.finalModelAccuracy, wrongConfident_final: summary.heldout.wrongConfident_final } }, null, 1));
  setTimeout(() => process.exit(0), 50);
}
const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch(e => { console.error(e); process.exit(1); });

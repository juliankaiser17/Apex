// Recognition phase 1, harness B: what users actually get. Runs the UNMODIFIED /api/analyze handler
// (src/api/analyze.ts default export) in-process on labelled photos. Only external services are replaced:
// Supabase by e2e/supabase-stub.mjs (no writes), and the network is limited to api.cloudflare.com (live) or
// to a fake Cloudflare module (offline tests). Every Cloudflare call is recorded by e2e/register.mjs.
//
//   node node_modules/tsx/dist/cli.mjs --import ./scripts/scan-verify/bench/e2e/register.mjs \
//        scripts/scan-verify/bench/run-e2e.mjs --labels=<file> --folder=<dir> [--live] [--cap=3000] [--pilot=N]
//
// DRY RUN by default. --live needs BENCH_E2E_MODE=live in the environment as well, and the owner's OK for THIS run
// (this script makes paid live calls; PROTECTED_FILES.md's "never run" rule covers such scripts by default).
// Options: --set=dev|heldout(+--final-heldout)|all, --resume=<dir>, --pace-ms=2500 (stays under the handler's own
// 30/minute limit, which the stub enforces), --pass=<label> (for test-retest: run twice in fresh processes).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MODELS, neuronsFromUsage } from './lib/adapters.mjs';
import { scoreAnswer, parseAnswer } from './lib/score.mjs';
import { sha256 } from './lib/hashes.mjs';
import { selectPhotos } from './run-provider.mjs';
import { readCloudflareCred, newRunDir, writeJson, readRows, buildManifest, REPO } from './lib/manifest.mjs';

// Measured production cost (V1_HEALTH): about 165 neurons per scan, plus about 45 for the window 5 Scout check.
export const E2E_EST_NEURONS = 210;

export function parseArgs(argv) {
  const get = (k, d) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  return {
    labels: get('labels', '').split(',').filter(Boolean),
    folders: get('folder', '').split(',').filter(Boolean),
    set: get('set', 'dev'),
    finalHeldout: argv.includes('--final-heldout'),
    pilot: Number(get('pilot', '0')) || 0,
    cap: Number(get('cap', '3000')),
    resume: get('resume', ''),
    paceMs: Number(get('pace-ms', '2500')),
    pass: get('pass', 'p1'),
    live: argv.includes('--live'),
    authed: argv.includes('--authed'),
    photos: get('photos', '').split(',').map(x => x.trim()).filter(Boolean),
  };
}

/** Set the environment the handler reads at import time. Real Supabase / Gemini values are removed. */
export function prepareEnv({ live, cred }) {
  for (const k of Object.keys(process.env)) if (/^(GEMINI_|SUPABASE_|VITE_SUPABASE|GOOGLE_)/i.test(k)) delete process.env[k];
  process.env.SUPABASE_URL = 'https://bench-stub.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'bench-stub-key';
  process.env.VISION_PROVIDER = 'cloudflare';
  process.env.AI_PIPELINE = 'v1';
  delete process.env.CLOUDFLARE_MODEL;
  delete process.env.AI_GUESS_ENABLED;
  process.env.CLOUDFLARE_ACCOUNT_ID = live ? cred.accountId : 'bench-account';
  process.env.CLOUDFLARE_AUTH_TOKEN = live ? cred.token : 'bench-token';
}

export function mockReqRes({ imageBase64, idempotencyKey, authed }) {
  let resolveDone;
  const done = new Promise(r => { resolveDone = r; });
  const req = {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'user-agent': 'apex-recognition-bench', ...(authed ? { authorization: 'Bearer bench-user-token' } : {}) },
    body: { imageBase64, mimeType: 'image/jpeg', fileName: 'scan.jpg', idempotencyKey },
    socket: { remoteAddress: '127.0.0.1' },
  };
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; resolveDone(); return this; },
    send(o) { this.body = o; resolveDone(); return this; },
    end() { resolveDone(); return this; },
  };
  return { req, res, done };
}

function parseCloudflareText(responseText) {
  try {
    const j = JSON.parse(responseText);
    const inner = j?.result?.response ?? j?.choices?.[0]?.message?.content ?? null;
    return parseAnswer(inner);
  } catch { return null; }
}

/** Turn the recorded calls and the response into raw-vs-final answers for scoring. */
export function interpret(calls, response) {
  const by = k => calls.filter(c => c.kind === k);
  const main = by('main')[0];
  const mainJson = main ? parseCloudflareText(main.responseText) : null;
  const p2 = mainJson?.pass2_identification || mainJson || null;
  const rawMain = p2 ? { make: p2.make ?? null, model: p2.model ?? null, generation_or_variant: p2.generation ?? null, confidence: Number(p2.confidence ?? NaN), is_car: mainJson?.vehicle_present !== false } : null;
  const v = by('verify_a')[0];
  const vJson = v ? parseCloudflareText(v.responseText) : null;
  const pw = by('pairwise')[0];
  const pwJson = pw ? parseCloudflareText(pw.responseText) : null;
  const so = by('second_opinion')[0];
  const soJson = so ? parseCloudflareText(so.responseText) : null;
  const r = response || {};
  const shown = ['identified', 'probable', 'not_in_catalogue', 'identified_model'].includes(r.status) && r.model;
  const final = {
    make: r.status === 'rejected' || r.status === 'invalid_image' ? 'unknown' : (r.make ?? null),
    model: shown ? r.model : null,
    generation_or_variant: shown ? (r.generation ?? null) : null,
    confidence: Number(r.confidence?.overall_score ?? r.confidence?.model_score ?? NaN),
    is_car: r.status !== 'rejected' && r.is_car !== false,
    status: r.status ?? null,
    specificity: r.specificity_level ?? null,
  };
  return {
    rawMain,
    verifyA: vJson ? { make: vJson.make ?? null, model: vJson.model ?? null } : null,
    pairwise: pwJson ? { winner: pwJson.selected_winner ?? null, name: pwJson.winner_name ?? null } : null,
    secondOpinion: soJson ? { make: soJson.make ?? null, model: soJson.model ?? null } : null,
    final,
    callKinds: calls.map(c => c.kind),
  };
}

export function callNeurons(calls) {
  let total = 0, measured = true;
  for (const c of calls) {
    const m = /scout/.test(c.model || '') ? MODELS.scout : MODELS.llama32;
    const u = neuronsFromUsage(m, c.usage);
    if (!u.measured) measured = false;
    total += u.neurons;
  }
  return { neurons: Math.round(total * 10) / 10, measured };
}

const KEEP_LOG = /ai_guess_check|Production Debug Trace|vision_provider_response|\[CloudflareVisionProvider\]|\[HierarchicalClassifier\]|abstain|Suspicious/;

export async function runE2E(opts, { cred = null, log = console.log, handlerUrl = null, runDir = null } = {}) {
  const sel = selectPhotos(opts);
  const done = new Set(opts.resume ? readRows(opts.resume).filter(r => r.httpStatus).map(r => r.photo) : []);
  const wanted = opts.photos && opts.photos.length ? new Set(opts.photos) : null;
  const jobs = sel.photos.filter(p => !done.has(p.photo) && (!wanted || wanted.has(p.photo) || [...wanted].some(w => (p.display || '').toLowerCase() === w.toLowerCase())));
  log(`${jobs.length} photos to scan through the real handler (${sel.missing.length} labelled but missing, ${done.size} already done); set ${opts.set}; pass ${opts.pass}`);
  log(`estimated neurons: about ${jobs.length * E2E_EST_NEURONS} (${E2E_EST_NEURONS} per scan); cap ${opts.cap}`);
  if (!opts.live && !opts.fakeOk) {
    for (const j of jobs.slice(0, 50)) log(`  would scan ${j.photo}`);
    log('\nDry run only: nothing sent, nothing written. --live (plus BENCH_E2E_MODE=live) only after the owner OKs this run.');
    return { dryRun: true, jobs };
  }
  if (opts.live && opts.fakeOk) throw new Error('--live and the offline fake mode cannot be combined');
  if (opts.live && process.env.BENCH_E2E_MODE !== 'live') throw new Error('live e2e needs BENCH_E2E_MODE=live (set it only after the owner OKs this run)');
  if (!globalThis.__benchCalls) throw new Error('run under --import ./scripts/scan-verify/bench/e2e/register.mjs');
  prepareEnv({ live: process.env.BENCH_E2E_MODE === 'live', cred });
  const mod = await import(handlerUrl || pathToFileURL(path.join(REPO, 'src/api/analyze.ts')).href);
  const handler = mod.default;
  const dir = runDir || opts.resume || newRunDir('recognition-e2e');
  const rows = opts.resume ? readRows(opts.resume) : [];
  const photosMeta = {};
  let used = rows.reduce((s, r) => s + (Number(r.neurons) || 0), 0);
  let stopped = null;
  for (const [i, ph] of jobs.entries()) {
    if (used + E2E_EST_NEURONS > opts.cap) { stopped = `cap ${opts.cap} reached (${Math.round(used)} used) before ${ph.photo}`; break; }
    if (i > 0 && opts.paceMs > 0) await new Promise(r => setTimeout(r, opts.paceMs));
    const { prepareImage } = await import('./lib/hashes.mjs');
    const img = await prepareImage(ph.file);
    photosMeta[ph.photo] = { sha256Source: sha256(fs.readFileSync(ph.file)), sha256Sent: img.sha256Sent, set: ph.set || 'dev' };
    const callStart = globalThis.__benchCalls.length;
    const sbStart = (globalThis.__benchSupabaseCalls || []).length;
    const logs = [];
    const orig = { log: console.log, warn: console.warn, error: console.error };
    const cap = level => (...a) => {
      const line = a.map(x => (typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(' ');
      if (KEEP_LOG.test(line)) logs.push({ level, line: line.slice(0, 1500) });
    };
    console.log = cap('log'); console.warn = cap('warn'); console.error = cap('error');
    const t0 = Date.now();
    const { req, res, done: finished } = mockReqRes({ imageBase64: img.bytes.toString('base64'), idempotencyKey: `bench-${opts.pass}-${img.sha256Sent.slice(0, 16)}-${Date.now()}`, authed: opts.authed });
    let thrown = null;
    try { await Promise.race([Promise.resolve(handler(req, res)).then(() => finished), finished]); }
    catch (e) { thrown = String(e?.message || e).slice(0, 300); }
    finally { console.log = orig.log; console.warn = orig.warn; console.error = orig.error; }
    const ms = Date.now() - t0;
    const calls = globalThis.__benchCalls.slice(callStart);
    const sb = (globalThis.__benchSupabaseCalls || []).slice(sbStart).map(c => c.name);
    const it = interpret(calls, res.body);
    const cost = callNeurons(calls);
    used += cost.neurons;
    const row = {
      photo: ph.photo, set: ph.set || 'dev', pass: opts.pass, httpStatus: res.statusCode, thrown, ms,
      imageSha256Sent: img.sha256Sent, response: res.body, calls, supabaseCalls: sb, logs,
      ...it, neurons: cost.neurons, neuronsMeasured: cost.measured,
      scoreRawMain: scoreAnswer(ph, it.rawMain || {}), scoreFinal: scoreAnswer(ph, it.final || {}),
      blocked: (globalThis.__benchBlocked || []).slice(), ts: new Date().toISOString(),
    };
    rows.push(row);
    const tag = s => (s.exact ? 'exact' : s.family ? 'family' : s.make ? 'make' : s.correctAbstain ? 'abstain-ok' : 'x');
    log(`${ph.photo.slice(0, 40).padEnd(40)} raw ${`${it.rawMain?.make ?? '?'} ${it.rawMain?.model ?? ''}`.slice(0, 28).padEnd(28)} [${tag(row.scoreRawMain)}]  final ${`${it.final.status} ${it.final.make ?? ''} ${it.final.model ?? ''}`.slice(0, 40).padEnd(40)} [${tag(row.scoreFinal)}] calls ${it.callKinds.join('+')} ${row.neurons}n ${ms}ms`);
    writeJson(path.join(dir, 'results.json'), { neurons: Math.round(used), rows });
  }
  writeJson(path.join(dir, 'manifest.json'), buildManifest({
    kind: 'e2e', args: { ...opts }, configs: [{ config: 'e2e', handler: 'src/api/analyze.ts (unmodified)', env: { VISION_PROVIDER: 'cloudflare', AI_PIPELINE: 'v1', GEMINI: 'unset', supabase: 'bench stub' } }],
    prompts: {}, photos: photosMeta, budget: { cap: opts.cap, used: Math.round(used), stopped },
    extra: { mode: process.env.BENCH_E2E_MODE || 'fake' },
  }));
  log(stopped ? `stopped: ${stopped}` : 'all scans done');
  log(`results: ${path.relative(process.cwd(), dir)}`);
  return { rows, dir, used, stopped };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.labels.length || !opts.folders.length) {
    console.error('usage: see the header of scripts/scan-verify/bench/run-e2e.mjs');
    process.exit(2);
  }
  const cred = opts.live ? readCloudflareCred() : null;
  if (opts.live && !cred) { console.error('no Cloudflare credentials in .env.local'); process.exit(2); }
  runE2E(opts, { cred }).then(() => setTimeout(() => process.exit(process.exitCode ?? 0), 50)).catch(e => { console.error(e?.message || e); process.exit(1); });
}

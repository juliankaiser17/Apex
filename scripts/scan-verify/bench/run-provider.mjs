// Recognition phase 1, harness A: what the vision models themselves answer (provider-only, not the Apex pipeline).
//
//   node scripts/scan-verify/bench/run-provider.mjs --labels=<file>[,<file>] --folder=<dir>[,<dir>] [options]
//
// DRY RUN by default: prints the plan and the neuron estimate, sends nothing, writes nothing.
// --live            send requests (only after the owner's "yes, run live" for THIS run)
// --models=a,b      keys from lib/adapters.mjs MODELS (default llama32)
// --prompts=P0,P1   prompt ids (default P0)
// --set=dev         dev | heldout | all. heldout also needs --final-heldout (it is run once, at the end)
// --pilot=N         first N photos only
// --cap=N           stop before the run's estimated neurons pass N (default 3000)
// --per-model-cap=N stop one model at N neurons, the others continue
// --resume=<dir>    add to an earlier run; photo x config rows already there are skipped
// --format-check    one photo per model (all request shapes recorded) + one request per embedding model
// --retries=N       extra attempts on 429 / 5xx / network errors (default 0)
// Credentials: CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AUTH_TOKEN from .env.local; never printed or written.
// Photos are decoded by sharp only; nothing in the photo folders is executed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELS, EMBEDDERS, callModel, estimateNeurons, neuronsFromUsage } from './lib/adapters.mjs';
import { PROMPTS } from './lib/prompts.mjs';
import { prepareImage, sha256 } from './lib/hashes.mjs';
import { scoreAnswer, parseAnswer, normaliseAnswer } from './lib/score.mjs';
import { loadLabels, readCloudflareCred, newRunDir, writeJson, readRows, buildManifest } from './lib/manifest.mjs';

export function parseArgs(argv) {
  const get = (k, d) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  return {
    labels: get('labels', '').split(',').filter(Boolean),
    folders: get('folder', '').split(',').filter(Boolean),
    models: get('models', 'llama32').split(',').filter(Boolean),
    prompts: get('prompts', 'P0').split(',').filter(Boolean),
    set: get('set', 'dev'),
    finalHeldout: argv.includes('--final-heldout'),
    pilot: Number(get('pilot', '0')) || 0,
    cap: Number(get('cap', '3000')),
    perModelCap: Number(get('per-model-cap', '0')) || 0,
    resume: get('resume', ''),
    live: argv.includes('--live'),
    formatCheck: argv.includes('--format-check'),
    retries: Number(get('retries', '0')) || 0,
    timeoutMs: Number(get('timeout', '30000')),
  };
}

const SETTINGS = { P0: { max_tokens: 300, temperature: 0.1, seed: 42 }, P1: { max_tokens: 700, temperature: 0.1, seed: 42 } };

export function selectPhotos(opts) {
  const labels = opts.labels.flatMap(f => loadLabels(f));
  if (opts.set === 'heldout' && !opts.finalHeldout) throw new Error('the held-out set is run once at the end: add --final-heldout');
  const wanted = labels.filter(l => opts.set === 'all' || (l.set || 'dev') === opts.set);
  const found = [];
  const missing = [];
  for (const l of wanted) {
    const dir = opts.folders.find(d => fs.existsSync(path.join(d, l.photo)));
    if (dir) found.push({ ...l, file: path.join(dir, l.photo) }); else missing.push(l.photo);
  }
  found.sort((a, b) => a.photo.localeCompare(b.photo));
  return { photos: opts.pilot ? found.slice(0, opts.pilot) : found, missing, total: wanted.length };
}

export function planRun(opts) {
  for (const m of opts.models) if (!MODELS[m]) throw new Error(`unknown model ${m}; known: ${Object.keys(MODELS).join(', ')}`);
  for (const p of opts.prompts) if (!PROMPTS[p]) throw new Error(`unknown prompt ${p}; known: ${Object.keys(PROMPTS).join(', ')}`);
  const sel = selectPhotos(opts);
  const done = new Set(opts.resume ? readRows(opts.resume).filter(r => r.ok).map(r => `${r.photo}|${r.config}`) : []);
  const jobs = [];
  // Cheapest model first per photo, so a cap stop still compares all models on the same photos.
  const models = [...opts.models].sort((a, b) => estimateNeurons(MODELS[a]) - estimateNeurons(MODELS[b]));
  for (const ph of sel.photos) for (const p of opts.prompts) for (const m of models) {
    const config = `${m}/${p}`;
    if (!done.has(`${ph.photo}|${config}`)) jobs.push({ photo: ph, model: m, prompt: p, config });
  }
  const estimate = jobs.reduce((s, j) => s + estimateNeurons(MODELS[j.model], { outTokens: SETTINGS[j.prompt].max_tokens }), 0);
  return { ...sel, jobs, skipped: done.size, estimate: Math.round(estimate) };
}

export async function runProvider(opts, { fetchImpl = fetch, cred = null, log = console.log, runDir = null } = {}) {
  const plan = planRun(opts);
  log(`${plan.photos.length} photos (${plan.missing.length} labelled but not in the folders), ${plan.jobs.length} calls to make, ${plan.skipped} already done; models ${opts.models.join(', ')}; prompts ${opts.prompts.join(', ')}; set ${opts.set}`);
  log(`estimated neurons (upper bound, before real token counts): ${plan.estimate}; run cap ${opts.cap}${opts.perModelCap ? `; per-model cap ${opts.perModelCap}` : ''}`);
  if (!opts.live) {
    for (const j of plan.jobs.slice(0, 50)) log(`  would send ${j.config.padEnd(16)} ${j.photo.photo}`);
    if (plan.jobs.length > 50) log(`  ... and ${plan.jobs.length - 50} more`);
    log('\nDry run only: nothing sent, nothing written. Add --live only after the owner OKs this run.');
    return { plan, rows: [], dryRun: true };
  }
  if (!cred) throw new Error('no Cloudflare credentials in .env.local');
  const dir = runDir || opts.resume || newRunDir('recognition-provider');
  const rows = opts.resume ? readRows(opts.resume) : [];
  const images = new Map();
  const photosMeta = {};
  const imageFor = async ph => {
    if (!images.has(ph.photo)) {
      const src = fs.readFileSync(ph.file);
      const prep = await prepareImage(ph.file);
      images.set(ph.photo, prep);
      photosMeta[ph.photo] = { sha256Source: sha256(src), sha256Sent: prep.sha256Sent, bytesSent: prep.bytes.length, set: ph.set || 'dev' };
    }
    return images.get(ph.photo);
  };
  const manifestBase = { kind: 'provider-only', args: { ...opts }, configs: opts.models.flatMap(m => opts.prompts.map(p => ({ config: `${m}/${p}`, modelId: MODELS[m].id, shape: MODELS[m].kind, fallback: MODELS[m].fallback ?? null, settings: SETTINGS[p] }))), prompts: Object.fromEntries(opts.prompts.map(p => [p, PROMPTS[p]])) };
  let used = rows.reduce((s, r) => s + (Number(r.neurons) || 0), 0);
  const perModel = {};
  for (const r of rows) perModel[r.model] = (perModel[r.model] || 0) + (Number(r.neurons) || 0);
  let stopped = null;
  for (const j of plan.jobs) {
    const model = MODELS[j.model];
    const est = estimateNeurons(model, { outTokens: SETTINGS[j.prompt].max_tokens });
    if (used + est > opts.cap) { stopped = `run cap ${opts.cap} reached (${Math.round(used)} used) before ${j.config} on ${j.photo.photo}`; break; }
    if (opts.perModelCap && (perModel[j.model] || 0) + est > opts.perModelCap) continue;
    const img = await imageFor(j.photo);
    const prompt = PROMPTS[j.prompt];
    const r = await callModel(model, { fetchImpl, cred, prompt: prompt.text, promptId: prompt.id, imageDataUrl: img.dataUrl, settings: SETTINGS[j.prompt], timeoutMs: opts.timeoutMs, retries: opts.retries });
    const u = neuronsFromUsage(model, r.usage);
    const n = u.measured ? u.neurons : est;
    used += n;
    perModel[j.model] = (perModel[j.model] || 0) + n;
    const answer = normaliseAnswer(parseAnswer(r.text));
    const row = {
      photo: j.photo.photo, set: j.photo.set || 'dev', config: j.config, model: j.model, modelId: model.id, prompt: j.prompt, promptSha256: prompt.sha256,
      imageSha256Sent: photosMeta[j.photo.photo].sha256Sent, ok: r.ok, status: r.status, error: r.error, shape: r.shape, rejectedShapes: r.rejectedShapes,
      request: r.request, ms: r.ms, retries: r.retries, promptTokens: u.promptTokens, outputTokens: u.outputTokens, neurons: Math.round(n * 10) / 10, neuronsMeasured: u.measured,
      raw: typeof r.text === 'string' ? r.text.slice(0, 2000) : r.text, answer, score: scoreAnswer(j.photo, answer || {}), ts: new Date().toISOString(),
    };
    rows.push(row);
    log(`${j.config.padEnd(16)} ${j.photo.photo.slice(0, 40).padEnd(40)} -> ${answer ? `${answer.make ?? '?'} ${answer.model ?? ''}`.trim() : (r.error || 'no JSON')} [${row.score.exact ? 'exact' : row.score.family ? 'family' : row.score.make ? 'make' : row.score.correctAbstain ? 'abstain-ok' : 'x'}] ${row.neurons}n ${r.ms}ms`);
    writeJson(path.join(dir, 'results.json'), { neurons: Math.round(used), rows });
  }
  const manifest = buildManifest({ ...manifestBase, photos: photosMeta, budget: { cap: opts.cap, perModelCap: opts.perModelCap, used: Math.round(used), perModel, stopped } });
  writeJson(path.join(dir, 'manifest.json'), manifest);
  log(stopped ? `stopped: ${stopped}` : 'all calls done');
  log(`results: ${path.relative(process.cwd(), dir)}`);
  return { plan, rows, dir, used, stopped };
}

/** One request per model (every shape recorded) and one per embedding model: settles image-format and existence questions. */
export async function formatCheck(opts, { fetchImpl = fetch, cred = null, log = console.log } = {}) {
  const sel = selectPhotos({ ...opts, pilot: 1 });
  if (!sel.photos.length) throw new Error('format check needs one labelled photo in the folders');
  const ph = sel.photos[0];
  const models = opts.models.length ? opts.models : Object.keys(MODELS);
  const est = models.reduce((s, m) => s + estimateNeurons(MODELS[m]), 0) + Object.values(EMBEDDERS).reduce((s, e) => s + estimateNeurons(e, { inTokens: 300, outTokens: 0 }), 0);
  log(`format check on ${ph.photo}: ${models.join(', ')} + embedders ${Object.keys(EMBEDDERS).join(', ')}; estimated <= ${Math.round(est)} neurons, up to ${Math.round(est * 2)} if every first request shape is rejected`);
  if (!opts.live) { log('Dry run only: nothing sent. Add --live only after the owner OKs the format check.'); return { dryRun: true }; }
  if (!cred) throw new Error('no Cloudflare credentials in .env.local');
  const img = await prepareImage(ph.file);
  const out = { photo: ph.photo, imageSha256Sent: img.sha256Sent, models: {}, embedders: {} };
  for (const m of models) {
    const model = MODELS[m];
    const shapes = [model.kind, ...(model.fallback ? [model.fallback] : [])];
    out.models[m] = [];
    for (const shape of shapes) {
      const r = await callModel(model, { fetchImpl, cred, prompt: PROMPTS.P0.text, promptId: 'P0', imageDataUrl: img.dataUrl, settings: SETTINGS.P0, shapeOverride: shape, timeoutMs: opts.timeoutMs });
      const answer = normaliseAnswer(parseAnswer(r.text));
      out.models[m].push({ shape, ok: r.ok, status: r.status, error: r.error, ms: r.ms, usage: r.usage, answered: Boolean(answer?.make), answer, request: r.request });
      log(`${m.padEnd(10)} ${shape.padEnd(20)} ${r.ok ? 'OK' : r.error} ${answer?.make ? `-> ${answer.make} ${answer.model ?? ''}` : ''}`);
      if (r.ok && answer?.make) break; // the fallback shape is only tried when the first one fails
    }
  }
  for (const [k, e] of Object.entries(EMBEDDERS)) {
    const r = await callModel(e, { fetchImpl, cred, prompt: null, imageDataUrl: img.dataUrl, settings: {}, shapeOverride: e.kind, timeoutMs: opts.timeoutMs });
    out.embedders[k] = { id: e.id, ok: r.ok, status: r.status, error: r.error, ms: r.ms, usage: r.usage, dimensions: Array.isArray(r.embedding) ? r.embedding.length : null, request: r.request };
    log(`${k.padEnd(10)} ${e.id} ${r.ok ? `OK, ${out.embedders[k].dimensions} dimensions` : r.error}`);
  }
  const dir = newRunDir('recognition-formatcheck');
  writeJson(path.join(dir, 'formatcheck.json'), out);
  writeJson(path.join(dir, 'manifest.json'), buildManifest({ kind: 'format-check', args: { ...opts }, configs: models.map(m => ({ model: m, id: MODELS[m].id })), prompts: { P0: PROMPTS.P0 }, photos: { [ph.photo]: { sha256Sent: img.sha256Sent } }, budget: {} }));
  log(`results: ${path.relative(process.cwd(), dir)}`);
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.labels.length || !opts.folders.length) {
    console.error('usage: node scripts/scan-verify/bench/run-provider.mjs --labels=<file> --folder=<dir> [--models=..] [--prompts=..] [--live]');
    process.exit(2);
  }
  const cred = opts.live ? readCloudflareCred() : null;
  const p = opts.formatCheck ? formatCheck(opts, { cred }) : runProvider(opts, { cred });
  p.catch(e => { console.error(e?.message || e); process.exitCode = 1; });
}

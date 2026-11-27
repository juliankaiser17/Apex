// Open-vocabulary car identification benchmark (proposals/PROTECTED_WINDOW_4.md §6; owner: "yes, run live", 2026-11-27).
// Sends each labelled photo to Cloudflare Workers AI and asks the model to name the car and guess its specs, then
// scores the answers against the owner-confirmed answer key. Compares today's scanner model with Llama 4 Scout.
//
//   node scripts/scan-verify/benchmark-open.mjs <photo folder> [--live] [--cap=4000] [--models=llama32,scout]
//
// * DRY RUN by default: lists photos and labels, sends nothing. --live is the owner's explicit OK.
// * Neuron cap: stops before the estimated total passes --cap (default 4000 of the shared 10k/day free pool),
//   computed from the token counts Cloudflare returns and its published per-model rates (checked 2026-11-26).
// * Credentials from .env.local (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AUTH_TOKEN); never printed or written.
// * Photos are read as images only (sharp re-encodes them to a 1024 px JPEG); nothing in that folder is executed.
// * Output: docs/ui-migration/test-runs/accuracy-<time>/results.json and report.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const folder = args.find(a => !a.startsWith('--'));
const live = args.includes('--live');
const cap = Number((args.find(a => a.startsWith('--cap=')) || '--cap=4000').slice(6));
const modelKeys = (args.find(a => a.startsWith('--models=')) || '--models=llama32,scout').slice(9).split(',');
if (!folder) { console.error('usage: node scripts/scan-verify/benchmark-open.mjs <photo folder> [--live] [--cap=4000]'); process.exit(2); }

const labelsFile = (args.find(a => a.startsWith('--labels=')) || '--labels=scripts/scan-verify/labels-2026-11-27.json').slice(9);
const labels = JSON.parse(fs.readFileSync(path.join(repo, labelsFile), 'utf8')).photos;
const photos = fs.readdirSync(folder).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort().filter(f => labels[f]);

// Rates per million tokens in neurons (developers.cloudflare.com/workers-ai/platform/pricing, read 2026-11-26)
const MODELS = {
  llama32: { id: '@cf/meta/llama-3.2-11b-vision-instruct', inRate: 4410, outRate: 61493, kind: 'run-image' },
  scout: { id: '@cf/meta/llama-4-scout-17b-16e-instruct', inRate: 24545, outRate: 77273, kind: 'openai-image' },
};
const PROMPT = 'Identify the car in this photo as precisely as you can. Reply with JSON only, no other text: ' +
  '{"make":"","model":"","generation_or_variant":"","year_range":"","confidence":0.0,"horsepower":0,"top_speed_kmh":0,"zero_to_100_s":0}. ' +
  'confidence is 0 to 1. If you cannot tell, use "unknown" for make or model.';

function env() {
  const out = {};
  for (const f of ['.env.local', '.env']) {
    const p = path.join(repo, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^(CLOUDFLARE_ACCOUNT_ID|CLOUDFLARE_AUTH_TOKEN)=(.*)$/);
      if (m && !out[m[1]]) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return out;
}

async function dataUrl(file) {
  const buf = await sharp(path.join(folder, file)).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

function parseAnswer(text) {
  // Workers AI may already return the JSON reply as an object (seen with Llama 3.2)
  if (text && typeof text === 'object') return text;
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function ask(model, cred, image) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${cred.CLOUDFLARE_ACCOUNT_ID}/ai`;
  const headers = { Authorization: `Bearer ${cred.CLOUDFLARE_AUTH_TOKEN}`, 'Content-Type': 'application/json' };
  const t0 = Date.now();
  let res, body;
  if (model.kind === 'run-image') {
    // the same request shape the production scanner uses (top-level image as a data URL)
    res = await fetch(`${base}/run/${model.id}`, { method: 'POST', headers, body: JSON.stringify({ image: image, prompt: PROMPT, max_tokens: 300, temperature: 0.1 }) });
    body = await res.json().catch(() => ({}));
    const r = body.result || {};
    return { ok: res.ok && body.success !== false, ms: Date.now() - t0, text: r.response, usage: r.usage, error: res.ok ? null : JSON.stringify(body.errors || body).slice(0, 200) };
  }
  // OpenAI-compatible endpoint with an image_url part (not documented for this model: the run records whether it worked)
  res = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST', headers,
    body: JSON.stringify({ model: model.id, max_tokens: 300, temperature: 0.1, messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: image } }] }] }),
  });
  body = await res.json().catch(() => ({}));
  const text = body?.choices?.[0]?.message?.content;
  return { ok: res.ok && !!text, ms: Date.now() - t0, text, usage: body.usage, error: res.ok ? null : JSON.stringify(body.errors || body.error || body).slice(0, 200) };
}

const norm = s => ` ${String(s || '').toLowerCase().replace(/[-_]/g, ' ')} `;
function score(label, ans) {
  if (!ans) return { make: false, model: false };
  const make = label.make.some(k => norm(`${ans.make} ${ans.model}`).includes(k.replace(/-/g, ' ')));
  const modelText = norm(`${ans.make} ${ans.model} ${ans.generation_or_variant}`);
  const model = make && label.model.some(k => modelText.includes(k.replace(/-/g, ' ')));
  return { make, model };
}

async function main() {
  console.log(`${photos.length} labelled photos in the folder; models: ${modelKeys.join(', ')}; cap ${cap} neurons; ${live ? 'LIVE' : 'dry run'}`);
  if (!live) { for (const f of photos) console.log(`  ${labels[f].label}  <- ${f}`); console.log('\nDry run only. Add --live to send.'); return; }
  const cred = env();
  if (!cred.CLOUDFLARE_ACCOUNT_ID || !cred.CLOUDFLARE_AUTH_TOKEN) { console.error('Missing CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AUTH_TOKEN in .env.local'); process.exit(3); }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(repo, 'docs/ui-migration/test-runs', `accuracy-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });
  let neurons = 0;
  const rows = [];
  // interleave models per photo so a cap stop still compares both on the same photos
  outer: for (const f of photos) {
    const img = await dataUrl(f);
    for (const key of modelKeys) {
      const m = MODELS[key];
      const est = (1500 * m.inRate + 300 * m.outRate) / 1e6; // worst-case guess before we know the real usage
      if (neurons + est > cap) { console.log(`cap reached (${Math.round(neurons)} neurons): stopping before ${key} on ${f}`); break outer; }
      let r;
      try { r = await ask(m, cred, img); } catch (e) { r = { ok: false, error: String(e?.message || e).slice(0, 200) }; }
      const pin = r.usage?.prompt_tokens ?? 0;
      const pout = r.usage?.completion_tokens ?? 0;
      const used = (pin * m.inRate + pout * m.outRate) / 1e6;
      neurons += used || est;
      const ans = parseAnswer(r.text);
      const s = score(labels[f], ans);
      const hpErr = ans && Number(ans.horsepower) > 0 ? Math.round((Math.abs(Number(ans.horsepower) - labels[f].ref_hp) / labels[f].ref_hp) * 100) : null;
      const row = { photo: f, label: labels[f].label, model: key, ok: r.ok, error: r.error || null, ms: r.ms, answer: ans, raw: ans ? undefined : String(r.text || '').slice(0, 300), makeOk: s.make, modelOk: s.model, hpErrPct: hpErr, promptTokens: pin, outputTokens: pout, neurons: Math.round((used || est) * 10) / 10 };
      rows.push(row);
      console.log(`${key.padEnd(7)} ${labels[f].label.padEnd(36)} -> ${ans ? `${ans.make} ${ans.model} ${ans.generation_or_variant || ''}`.trim() : (r.error || 'no JSON')}  [make ${s.make ? 'ok' : 'x'} model ${s.model ? 'ok' : 'x'}${hpErr != null ? ` hp ${hpErr}%` : ''}] ${row.neurons}n`);
      fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ cap, neurons: Math.round(neurons), rows }, null, 1));
    }
  }
  // report
  const lines = [`# Open-vocabulary accuracy run (${stamp})`, '', `Neurons used (estimated from returned tokens): **${Math.round(neurons)}** of cap ${cap}.`, '', '| Model | Photos answered | Make correct | Model correct | Median hp error | Avg neurons / photo | Avg seconds |', '|---|---|---|---|---|---|---|'];
  for (const key of modelKeys) {
    const rs = rows.filter(r => r.model === key);
    if (!rs.length) continue;
    const ok = rs.filter(r => r.ok && r.answer);
    const errs = rs.map(r => r.hpErrPct).filter(v => v != null).sort((a, b) => a - b);
    const med = errs.length ? errs[Math.floor(errs.length / 2)] : null;
    lines.push(`| ${key} | ${ok.length}/${rs.length} | ${rs.filter(r => r.makeOk).length}/${rs.length} | ${rs.filter(r => r.modelOk).length}/${rs.length} | ${med != null ? med + ' %' : 'n/a'} | ${Math.round(rs.reduce((a, r) => a + r.neurons, 0) / rs.length)} | ${(rs.reduce((a, r) => a + (r.ms || 0), 0) / rs.length / 1000).toFixed(1)} |`);
  }
  lines.push('', '| Photo (label) | Model | Answer | Make | Model | hp error |', '|---|---|---|---|---|---|');
  for (const r of rows) lines.push(`| ${r.label} | ${r.model} | ${r.answer ? `${r.answer.make} ${r.answer.model} ${r.answer.generation_or_variant || ''}`.trim() : (r.error || 'no JSON')} | ${r.makeOk ? 'ok' : 'x'} | ${r.modelOk ? 'ok' : 'x'} | ${r.hpErrPct != null ? r.hpErrPct + ' %' : ''} |`);
  fs.writeFileSync(path.join(outDir, 'report.md'), lines.join('\n') + '\n');
  console.log(`\nreport: ${path.relative(repo, path.join(outDir, 'report.md'))}`);
}
main().catch(e => { console.error(String(e?.message || e)); process.exitCode = 1; });

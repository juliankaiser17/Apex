// Offline dataset preparation for recognition phase 1 (after the owner OKs and the photos are downloaded):
// hashes every photo, finds near-duplicates (dHash) within and across sets, and assigns dev / held-out by
// vehicle identity with a fixed seed. Writes a new labels file and a report; never touches the photos.
//
//   node scripts/scan-verify/bench/prepare-dataset.mjs --labels=<v2 file> --folder=<dir>[,<dir>] --out=<new labels file>
//        [--keep-dev=<labels file>[,..]] [--seed=20261127] [--heldout-share=0.34] [--dhash-threshold=10]
// --keep-dev: identities from these files (e.g. the 41 photos already used) are kept in dev and their photos
//             are included in the near-duplicate check.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dhash, nearDuplicates, sha256 } from './lib/hashes.mjs';
import { splitByIdentity, vehicleKey } from './lib/split.mjs';
import { loadLabels, REPO } from './lib/manifest.mjs';

export async function prepareDataset({ labelsFile, folders, out, keepDev = [], seed = 20261127, heldoutShare = 0.34, threshold = 10 }) {
  const raw = JSON.parse(fs.readFileSync(labelsFile, 'utf8'));
  const labels = loadLabels(labelsFile);
  const kept = keepDev.flatMap(f => loadLabels(f));
  const all = [...kept.map(l => ({ ...l, set: 'dev', _kept: true })), ...labels];
  const findFile = p => folders.map(d => path.join(d, p)).find(f => fs.existsSync(f));
  const items = [];
  const missing = [];
  for (const l of all) {
    const f = findFile(l.photo);
    if (!f) { missing.push(l.photo); continue; }
    const buf = fs.readFileSync(f);
    items.push({ id: l.photo, label: l, sha256: sha256(buf), dhash: await dhash(buf) });
  }
  const exact = new Map();
  for (const it of items) { if (!exact.has(it.sha256)) exact.set(it.sha256, []); exact.get(it.sha256).push(it.id); }
  const exactDups = [...exact.values()].filter(v => v.length > 1);
  const forceSet = Object.fromEntries(kept.map(l => [vehicleKey(l), 'dev']));
  const split = splitByIdentity(all, { seed, heldoutShare, forceSet });
  const dups = nearDuplicates(items.map(it => ({ id: it.id, dhash: it.dhash, set: split.assignment[it.id] })), threshold);
  const outPhotos = {};
  for (const l of labels) {
    const it = items.find(x => x.id === l.photo);
    const { photo, ...rest } = l;
    outPhotos[photo] = { ...(raw.photos?.[photo] || rest), set: split.assignment[photo], vehicle_key: vehicleKey(l), ...(it ? { sha256_source: it.sha256, dhash: it.dhash } : {}) };
  }
  const result = { ...raw, split: { seed, heldoutShare, dhashThreshold: threshold, keptDevFrom: keepDev }, photos: outPhotos };
  if (out) fs.writeFileSync(out, JSON.stringify(result, null, 1));
  const counts = {};
  for (const l of labels) {
    const k = `${l.category ?? 'unlabelled'}|${l.region ?? 'unlabelled'}`;
    counts[k] ||= { dev: 0, heldout: 0 };
    counts[k][split.assignment[l.photo]]++;
  }
  const report = [
    `# Dataset preparation (${new Date().toISOString()})`, '',
    `- labels: ${path.relative(REPO, labelsFile)}; kept in dev from: ${keepDev.join(', ') || 'none'}`,
    `- photos found: ${items.length}; labelled but missing: ${missing.length}${missing.length ? ` (${missing.slice(0, 20).join(', ')})` : ''}`,
    `- split by vehicle identity: seed ${seed}, held-out share ${heldoutShare}; identity-disjoint: **${split.check.disjoint}**${split.check.leaks.length ? ` (leaks: ${split.check.leaks.join(', ')})` : ''}`,
    `- exact duplicate files: ${exactDups.length}${exactDups.length ? `: ${exactDups.map(d => d.join(' = ')).join('; ')}` : ''}`,
    `- near-duplicates (dHash distance <= ${threshold}): ${dups.length}, of which across sets: ${dups.filter(d => d.crossSet).length}. Review each by eye.`, '',
    '| Photo A | Photo B | Distance | Across sets |', '|---|---|---|---|',
    ...dups.map(d => `| ${d.a} | ${d.b} | ${d.distance} | ${d.crossSet ? '**yes**' : 'no'} |`), '',
    '| Category | Region | Dev | Held-out |', '|---|---|---|---|',
    ...Object.entries(counts).sort().map(([k, v]) => { const [c, r] = k.split('|'); return `| ${c} | ${r} | ${v.dev} | ${v.heldout} |`; }),
  ].join('\n');
  return { result, report, split, dups, exactDups, missing };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const get = (k, d) => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  const labelsFile = get('labels', '');
  const folders = get('folder', '').split(',').filter(Boolean);
  const out = get('out', '');
  if (!labelsFile || !folders.length || !out) { console.error('usage: see the header of scripts/scan-verify/bench/prepare-dataset.mjs'); process.exit(2); }
  prepareDataset({
    labelsFile, folders, out,
    keepDev: get('keep-dev', '').split(',').filter(Boolean),
    seed: Number(get('seed', '20261127')), heldoutShare: Number(get('heldout-share', '0.34')), threshold: Number(get('dhash-threshold', '10')),
  }).then(r => { const rep = out.replace(/\.json$/, '') + '.report.md'; fs.writeFileSync(rep, r.report); console.log(r.report.split('\n').slice(0, 8).join('\n')); console.log(`wrote ${out} and ${rep}`); })
    .catch(e => { console.error(e?.message || e); process.exitCode = 1; });
}

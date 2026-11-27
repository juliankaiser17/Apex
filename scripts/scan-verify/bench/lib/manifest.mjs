// Run manifests, labels, credentials and results files. Credentials are read from .env.local and never written.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export function harnessCommit() {
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--', 'scripts/scan-verify'], { cwd: REPO, encoding: 'utf8' }).trim();
    return { head, harnessDirty: dirty.length > 0 };
  } catch {
    return { head: null, harnessDirty: null };
  }
}

/** Reads CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AUTH_TOKEN from .env.local or .env. Returns null if missing. */
export function readCloudflareCred(repo = REPO) {
  const out = {};
  for (const f of ['.env.local', '.env']) {
    const p = path.join(repo, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^(CLOUDFLARE_ACCOUNT_ID|CLOUDFLARE_AUTH_TOKEN)=(.*)$/);
      if (m && !out[m[1]]) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return out.CLOUDFLARE_ACCOUNT_ID && out.CLOUDFLARE_AUTH_TOKEN ? { accountId: out.CLOUDFLARE_ACCOUNT_ID, token: out.CLOUDFLARE_AUTH_TOKEN } : null;
}

/**
 * Labels: a v2 file { _about, photos: { file: label } } or the 2026-11-27 v1 files
 * ({ photos: { file: { label, make: [..], model: [..] } } }), converted to v2 with set 'dev'.
 */
export function loadLabels(file) {
  const j = JSON.parse(fs.readFileSync(path.isAbsolute(file) ? file : path.join(REPO, file), 'utf8'));
  const out = [];
  for (const [photo, l] of Object.entries(j.photos || {})) {
    if (l.schema === 'v2' || l.family || l.expected) { out.push({ photo, ...l }); continue; }
    // v1: make / model are arrays of accepted lower-case substrings
    const makes = Array.isArray(l.make) ? l.make : [l.make];
    const models = Array.isArray(l.model) ? l.model : [l.model];
    out.push({
      photo, schema: 'v1-converted', expected: 'car', set: 'dev',
      make: makes[0], make_aliases: makes.slice(1), family: models[0], family_aliases: models.slice(1),
      display: l.label, category: l.category ?? null, region: l.region ?? null, in_catalogue: l.in_catalogue ?? null,
    });
  }
  return out;
}

export function newRunDir(kind) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(REPO, 'docs/ui-migration/test-runs', `${kind}-${stamp}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 1));
}

export function readRows(runDir) {
  const p = path.join(runDir, 'results.json');
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')).rows || [] : [];
}

/** Manifest: everything needed to repeat the run except the photos themselves (their hashes are listed). */
export function buildManifest({ kind, args, configs, prompts, photos, budget, extra = {} }) {
  return {
    kind,
    createdAt: new Date().toISOString(),
    harness: harnessCommit(),
    node: process.version,
    args,
    configs,
    prompts: Object.fromEntries(Object.entries(prompts || {}).map(([k, p]) => [k, { sha256: p.sha256, chars: p.text.length }])),
    photos,
    budget,
    ...extra,
  };
}

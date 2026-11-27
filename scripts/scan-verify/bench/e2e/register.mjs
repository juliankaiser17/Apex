// Preload for the e2e harness (node --import). It:
//  1. points @supabase/supabase-js at the bench stub (loader.mjs);
//  2. allows network traffic ONLY to api.cloudflare.com (live mode) or to nothing at all (fake mode);
//  3. records every Cloudflare request and response in globalThis.__benchCalls (prompt and image as hashes;
//     the Authorization header is never recorded).
// BENCH_E2E_MODE=live  real Cloudflare (owner OK per run)
// BENCH_E2E_MODE=fake  (default) answers come from the module in BENCH_E2E_FAKE; no network at all
import { register } from 'node:module';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

register(new URL('./loader.mjs', import.meta.url));

const mode = (process.env.BENCH_E2E_MODE || 'fake').toLowerCase();
const ALLOW = mode === 'live' ? /^api\.cloudflare\.com$/i : /^$/;
const LOCAL = /^(localhost|127\.0\.0\.1|::1|\[::1\])$/i;
const hostOf = u => { try { return new URL(String(u)).hostname; } catch { return ''; } };
const blocked = what => {
  (globalThis.__benchBlocked ||= []).push(what);
  process.stderr.write(`[bench-e2e] BLOCKED ${what}\n`);
  return new Error(`[bench-e2e] network access outside the allowlist is disabled: ${what}`);
};

for (const mod of [http, https]) {
  for (const fn of ['request', 'get']) {
    const orig = mod[fn];
    mod[fn] = function (...args) {
      const a = args[0];
      const host = String(typeof a === 'string' || a instanceof URL ? hostOf(a) : (a?.hostname || a?.host || '')).replace(/:\d+$/, '');
      if (!LOCAL.test(host)) throw blocked(`${mod === https ? 'https' : 'http'}.${fn} ${host}`);
      return orig.apply(this, args);
    };
  }
}
// Same rule as scripts/ui-migration/no-network.mjs for raw sockets (IPC pipes allowed), plus the allowlist.
const origConnect = net.connect;
net.connect = net.createConnection = function (...args) {
  const a = args[0];
  const host = typeof a === 'object' ? (a.host || 'localhost') : (typeof args[1] === 'string' ? args[1] : 'localhost');
  if (typeof a === 'object' && a.path) return origConnect.apply(this, args);
  if (!LOCAL.test(host) && !ALLOW.test(host)) throw blocked(`net.connect ${host}`);
  return origConnect.apply(this, args);
};

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
let fake = null;
if (mode !== 'live') {
  const p = process.env.BENCH_E2E_FAKE;
  fake = p ? await import(pathToFileURL(p).href) : null;
}

export function classifyCall(model, promptText, endpoint) {
  const t = String(promptText || '');
  if (/llama-4-scout/.test(model || '') || /chat\/completions/.test(endpoint || '')) return 'second_opinion';
  if (t.includes('Pass 1') && t.includes('Visual perception')) return 'main';
  if (t.includes('independent forensic scrutiny')) return 'verify_a';
  if (t.includes('selected_winner')) return 'pairwise';
  return 'other';
}

function promptOf(body) {
  if (typeof body?.prompt === 'string') return body.prompt;
  const msgs = Array.isArray(body?.messages) ? body.messages : [];
  return msgs.map(m => (typeof m.content === 'string' ? m.content : (Array.isArray(m.content) ? m.content.filter(c => c.type === 'text').map(c => c.text).join('\n') : ''))).join('\n---\n');
}

function imageOf(body) {
  const direct = typeof body?.image === 'string' ? body.image : null;
  const fromMsgs = (Array.isArray(body?.messages) ? body.messages : []).flatMap(m => (Array.isArray(m.content) ? m.content : [])).find(c => c.type === 'image_url')?.image_url?.url;
  const url = direct || fromMsgs || '';
  const b64 = url.includes(',') ? url.split(',')[1] : url;
  return b64 ? { sha256: sha(Buffer.from(b64, 'base64')), base64Chars: b64.length } : null;
}

const realFetch = globalThis.fetch;
globalThis.__benchCalls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  const host = hostOf(url);
  if (LOCAL.test(host) && mode === 'live') return realFetch(input, init);
  if (!ALLOW.test(host) && !(mode !== 'live' && /^api\.cloudflare\.com$/i.test(host))) throw blocked(`fetch ${host}`);
  let body = null;
  try { body = init.body ? JSON.parse(init.body) : null; } catch { body = null; }
  const model = url.match(/\/ai\/run\/(@cf\/[^?]+)/)?.[1] || body?.model || null;
  const prompt = promptOf(body);
  const rec = {
    seq: globalThis.__benchCalls.length,
    kind: classifyCall(model, prompt, url),
    endpoint: url.replace(/accounts\/[^/]+\//, 'accounts/<account>/'),
    model,
    promptSha256: prompt ? sha(prompt) : null,
    promptHead: prompt ? prompt.slice(0, 120) : null,
    image: imageOf(body),
    settings: { max_tokens: body?.max_tokens ?? null, temperature: body?.temperature ?? null, seed: body?.seed ?? null, stream: body?.stream ?? false },
    startedAt: Date.now(),
  };
  globalThis.__benchCalls.push(rec);
  try {
    let res;
    if (mode === 'live') res = await realFetch(input, init);
    else {
      if (!fake?.respond) throw blocked(`fetch ${host} (fake mode without BENCH_E2E_FAKE)`);
      const r = await fake.respond({ url, model, body, kind: rec.kind, prompt });
      res = new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
    }
    rec.status = res.status;
    rec.ms = Date.now() - rec.startedAt;
    if (!rec.settings.stream) {
      const text = await res.clone().text().catch(() => '');
      rec.responseText = text.slice(0, 6000);
      try { const j = JSON.parse(text); rec.usage = j?.result?.usage ?? j?.usage ?? null; } catch { rec.usage = null; }
    }
    return res;
  } catch (e) {
    rec.error = String(e?.message || e).slice(0, 300);
    rec.ms = Date.now() - rec.startedAt;
    throw e;
  }
};

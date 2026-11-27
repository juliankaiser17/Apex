// Workers AI request adapters for the benchmark. Nothing here runs unless a CLI is started with --live
// (owner OK per run); tests pass a stub fetch. Credentials are passed in, never logged or written.
import { sha256 } from './hashes.mjs';

// Neurons per million tokens = USD per M / 0.011 * 1000 ($0.011 per 1,000 neurons; developers.cloudflare.com, read 2026-11-27).
// kind: request shape tried first; fallback: shape tried once if the first is rejected with HTTP 400/422.
export const MODELS = {
  llama32: { id: '@cf/meta/llama-3.2-11b-vision-instruct', kind: 'run-image', inRate: 4410, outRate: 61493 },
  scout: { id: '@cf/meta/llama-4-scout-17b-16e-instruct', kind: 'openai-image', fallback: 'run-messages-image', inRate: 24545, outRate: 77273 },
  gemma4: { id: '@cf/google/gemma-4-26b-a4b-it', kind: 'openai-image', fallback: 'run-messages-image', inRate: 9091, outRate: 27273 },
  qwen38: { id: '@cf/qwen/qwen3.8-27b', kind: 'openai-image', fallback: 'run-messages-image', inRate: 40909, outRate: 290909 },
  moondream: { id: '@cf/moondream/moondream3.1-9B-A2B', kind: 'moondream-query', inRate: 27273, outRate: 90909 },
  // Page describes vision but documents no image field (2026-11-27): pilot candidate only after the format check passes.
  mistral31: { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', kind: 'openai-image', fallback: 'run-messages-image', inRate: 31876, outRate: 50488, needsFormatCheck: true },
};

// Embedding models for the retrieval experiment. Neither is assumed available: one existence request each first.
export const EMBEDDERS = {
  // Model page returned 404 on 2026-11-27 and the pricing page lists no such model.
  qwen3vlemb: { id: '@cf/qwen/qwen3-vl-embedding-2b', kind: 'embed-messages', inRate: 2000, outRate: 0, unverified: true },
  // Page (read 2026-11-27) documents image_url parts in messages, 768-d vectors, about 260 tokens per image.
  embgemma2: { id: '@cf/google/embeddinggemma-2', kind: 'embed-messages', inRate: 154, outRate: 0, unverified: true },
};

/** Conservative pre-call estimate, used for caps before the real token counts are known. */
export function estimateNeurons(model, { inTokens = 7000, outTokens = 300 } = {}) {
  return (inTokens * model.inRate + outTokens * model.outRate) / 1e6;
}

export function neuronsFromUsage(model, usage) {
  const pin = Number(usage?.prompt_tokens ?? usage?.input_tokens ?? 0);
  const pout = Number(usage?.completion_tokens ?? usage?.output_tokens ?? 0);
  return { promptTokens: pin, outputTokens: pout, neurons: (pin * model.inRate + pout * model.outRate) / 1e6, measured: pin > 0 };
}

function contentParts(text, imageDataUrl) {
  const parts = [];
  if (text) parts.push({ type: 'text', text });
  parts.push({ type: 'image_url', image_url: { url: imageDataUrl } });
  return parts;
}

/** Build the exact request for a shape. Returns { endpoint, body, shape }. */
export function buildRequest(model, shape, { accountId, prompt, imageDataUrl, settings }) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai`;
  const { max_tokens, temperature, seed } = settings;
  switch (shape) {
    case 'run-image':
      return { shape, endpoint: `${base}/run/${model.id}`, body: { image: imageDataUrl, prompt, max_tokens, temperature, ...(seed != null ? { seed } : {}) } };
    case 'openai-image':
      return { shape, endpoint: `${base}/v1/chat/completions`, body: { model: model.id, max_tokens, temperature, messages: [{ role: 'user', content: contentParts(prompt, imageDataUrl) }] } };
    case 'run-messages-image':
      return { shape, endpoint: `${base}/run/${model.id}`, body: { max_tokens, temperature, messages: [{ role: 'user', content: contentParts(prompt, imageDataUrl) }] } };
    case 'moondream-query':
      return { shape, endpoint: `${base}/run/${model.id}`, body: { image: imageDataUrl, task: 'query', question: prompt } };
    case 'embed-messages':
      return { shape, endpoint: `${base}/run/${model.id}`, body: { messages: [{ role: 'user', content: contentParts(null, imageDataUrl) }], dimensions: 768 } };
    default:
      throw new Error(`unknown request shape ${shape}`);
  }
}

/** Pull text / embedding and usage out of any of the response shapes. */
export function readResponse(shape, body) {
  const r = body?.result ?? body;
  const usage = body?.usage ?? r?.usage ?? null;
  if (shape === 'embed-messages') {
    const vec = r?.data?.[0]?.embedding ?? r?.embedding ?? (Array.isArray(r?.data?.[0]) ? r.data[0] : null);
    return { embedding: Array.isArray(vec) ? vec : null, usage };
  }
  const text = body?.choices?.[0]?.message?.content ?? r?.choices?.[0]?.message?.content ?? r?.response ?? r?.answer ?? null;
  return { text, usage };
}

/** Everything about a request that a manifest needs, without the image bytes or credentials. */
export function describeRequest(req, { promptId, promptText }) {
  const body = JSON.parse(JSON.stringify(req.body, (k, v) => (typeof v === 'string' && v.startsWith('data:image/') ? '<image>' : v)));
  return {
    shape: req.shape,
    endpoint: req.endpoint.replace(/accounts\/[^/]+\//, 'accounts/<account>/'),
    promptId: promptId ?? null,
    promptSha256: promptText ? sha256(promptText) : null,
    bodyTemplateSha256: sha256(JSON.stringify(body)),
    settings: { max_tokens: req.body.max_tokens ?? null, temperature: req.body.temperature ?? null, seed: req.body.seed ?? null },
  };
}

/**
 * One call with timing. Tries model.kind, then model.fallback once if the first shape is rejected (400/404/422).
 * retries: extra attempts on 429 / 5xx / network error, with backoff. Never throws.
 */
export async function callModel(model, { fetchImpl = fetch, cred, prompt, promptId, imageDataUrl, settings, timeoutMs = 30000, retries = 0, shapeOverride = null }) {
  const shapes = shapeOverride ? [shapeOverride] : [model.kind, ...(model.fallback ? [model.fallback] : [])];
  const attempts = [];
  for (const shape of shapes) {
    const req = buildRequest(model, shape, { accountId: cred.accountId, prompt, imageDataUrl, settings });
    for (let attempt = 0; attempt <= retries; attempt++) {
      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let status = 0, body = null, error = null;
      try {
        const res = await fetchImpl(req.endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cred.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(req.body),
          signal: controller.signal,
        });
        status = res.status;
        body = await res.json().catch(() => null);
        if (!res.ok) error = `HTTP ${status}: ${JSON.stringify(body?.errors ?? body?.error ?? body ?? '').slice(0, 200)}`;
      } catch (e) {
        error = controller.signal.aborted ? `timeout after ${timeoutMs} ms` : `network: ${String(e?.message || e).slice(0, 200)}`;
      } finally {
        clearTimeout(timer);
      }
      const ms = Date.now() - t0;
      const read = body ? readResponse(shape, body) : { text: null, usage: null };
      const rec = { shape, status, ms, error, ...read, request: describeRequest(req, { promptId, promptText: prompt }) };
      attempts.push(rec);
      if (!error) return { ok: true, ...rec, attempts: attempts.length, retries: attempts.length - 1, rejectedShapes: attempts.filter(a => a.error && a.shape !== shape).map(a => a.shape) };
      const retryable = status === 429 || status >= 500 || status === 0;
      if (!retryable) break;
      if (attempt < retries) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
    const last = attempts[attempts.length - 1];
    if (!(last.status === 400 || last.status === 404 || last.status === 422)) break; // only a rejected shape moves on
  }
  const last = attempts[attempts.length - 1];
  return { ok: false, ...last, attempts: attempts.length, retries: Math.max(0, attempts.length - 1), rejectedShapes: attempts.map(a => a.shape) };
}

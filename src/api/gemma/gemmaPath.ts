/**
 * Gemma 4 for /api/analyze, only where Claude may not be used (claude/regions.ts: Hong Kong, Macao, ...). Off unless
 * GEMMA_SCAN_ENABLED=true. Once it is on, today's pipeline no longer runs for those players: a failure or the daily
 * limit is a 503 SCANNER_BUSY ("try again later"), never a worse answer from the old scanner.
 *
 * Same question and card rules as Haiku. Differences:
 *   - It is overconfident (owner's photo test, 2026-12-23): "high" was right 107 times of 133, "medium" once of 7. So
 *     "high" counts as medium here (a "probable" card), and anything less asks for another photo.
 *   - No estimated specs: those come from Claude.
 * The daily count uses CarNET's counter (carnet_take_slot, applied and unused since CarNET is off): at most one call a
 * second and GEMMA_DAILY_LIMIT a UTC day. If CarNET is ever switched on, the two share one count.
 */
import { takeSlot } from '../carnet/carnetBudget';
import type { Rpc } from '../claude/claudeBudget';
import { cardFor, type ClaudeOutcome } from '../claude/claudePath';
import { SCAN_PROMPT, SCAN_SCHEMA, imageType, readCar, type CarAnswer } from '../claude/identify';

export const GEMMA_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const QUESTION = `${SCAN_PROMPT}
Answer with one JSON object only, with these fields: ${SCAN_SCHEMA.required.join(', ')}. is_car is true or false, alternatives is a list, confidence is high, medium or low.`;

export interface GemmaConfig {
  enabled: boolean;
  accountId: string;
  token: string;        // never logged, never returned
  dailyLimit: number;   // a photo takes about 9 of Cloudflare's 10,000 free neurons a day, 55 at the very most
  timeoutMs: number;
}

const num = (v: string | undefined, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v.trim() !== '' ? Math.floor(Math.min(max, Math.max(min, n))) : def;
};

export function gemmaConfig(env: Record<string, string | undefined> = process.env): GemmaConfig {
  return {
    enabled: String(env.GEMMA_SCAN_ENABLED ?? '').trim().toLowerCase() === 'true',
    accountId: String(env.CLOUDFLARE_ACCOUNT_ID ?? '').trim(),
    token: String(env.CLOUDFLARE_AUTH_TOKEN ?? '').trim(),
    dailyLimit: num(env.GEMMA_DAILY_LIMIT, 500, 0, 1000),
    timeoutMs: num(env.GEMMA_TIMEOUT_MS, 15000, 2000, 25000),
  };
}

type Answer = { ok: true; value: CarAnswer } | { ok: false; code: string };

async function askGemma(cfg: GemmaConfig, bytes: Uint8Array, type: string): Promise<Answer> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), cfg.timeoutMs);
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${GEMMA_MODEL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      signal: stop.signal,
      body: JSON.stringify({
        messages: [{ role: 'user', content: [
          { type: 'image_url', image_url: { url: `data:${type};base64,${Buffer.from(bytes).toString('base64')}` } },
          { type: 'text', text: QUESTION },
        ] }],
        max_completion_tokens: 1000,
        temperature: 0,
        chat_template_kwargs: { enable_thinking: false },
        response_format: { type: 'json_schema', json_schema: { name: 'car', schema: SCAN_SCHEMA, strict: true } },
      }),
    });
    if (!res.ok) return { ok: false, code: `http_${res.status}` };
    const body: any = await res.json();
    const content = body?.result?.choices?.[0]?.message?.content;
    // The answer has no objects inside it, so the last "{" starts it even if some text comes first
    const car = readCar(typeof content === 'string' ? JSON.parse(content.slice(content.lastIndexOf('{'), content.lastIndexOf('}') + 1)) : content);
    return car ? { ok: true, value: car } : { ok: false, code: 'bad_json' };
  } catch (e) {
    return { ok: false, code: stop.signal.aborted ? 'timeout' : e instanceof SyntaxError ? 'bad_json' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** Always a finished response, except when it is switched off (path 'off'): then today's pipeline runs. */
export async function tryGemma(o: {
  cfg: GemmaConfig; bytes: Uint8Array; imageSha256: string; db: Rpc | null; format: (r: any) => any;
}): Promise<ClaudeOutcome> {
  if (!o.cfg.enabled) return { path: 'off', reason: 'disabled', ms: 0 };
  const start = Date.now();
  const busy = (reason: string): ClaudeOutcome => ({
    path: 'error', reason, ms: Date.now() - start,
    response: { status: 503, body: { error: 'Scanner is busy, try again later.', code: 'SCANNER_BUSY', maintenance: false } },
  });
  try {
    if (!o.cfg.accountId || !o.cfg.token) return busy('no_key');
    const type = imageType(o.bytes);
    if (!type) return busy('image_type');
    const slot = await takeSlot(o.db, {
      dailyLimit: o.cfg.dailyLimit, resetUtcHour: 0, maxWaitMs: 5000, spacingMs: 1000,
    });
    if (!slot.ok) return busy(slot.reason);
    if (slot.waitMs > 0) await new Promise(r => setTimeout(r, slot.waitMs));
    const answer = await askGemma(o.cfg, o.bytes, type);
    if (!answer.ok) return busy(answer.code);
    const car: CarAnswer = { ...answer.value, confidence: answer.value.confidence === 'high' ? 'medium' : 'low' };
    const out = await cardFor(car, { ...o, idPrefix: 'gemma', start });
    return out.response ? out : busy(out.reason);
  } catch {
    return busy('exception');
  }
}

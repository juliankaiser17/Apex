/** One Claude request with a fixed JSON answer, paid from the budget. Never throws; errors are short codes. */
import Anthropic from '@anthropic-ai/sdk';
import type { ClaudeConfig } from './claudeConfig';
import { reserve, settle, type Rpc } from './claudeBudget';

/** Millionths of a dollar per token, which is the same number as dollars per million tokens. */
const PRICES = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },   // prompts up to 100K tokens; ours are under 6K
} as const;

export interface AskOptions {
  db: Rpc | null;
  cfg: ClaudeConfig;
  kind: 'scan' | 'specs';
  model: keyof typeof PRICES;
  effort: 'low' | 'medium';
  maxTokens: number;
  /** Upper limit of the prompt's size, for the reservation. */
  maxInputTokens: number;
  timeoutMs: number;
  schema: Record<string, unknown>;
  content: Anthropic.ContentBlockParam[];
}
export type AskResult<T> = { ok: true; value: T } | { ok: false; code: string };

export async function askClaude<T>(o: AskOptions): Promise<AskResult<T>> {
  if (!o.cfg.apiKey) return { ok: false, code: 'no_key' };
  const price = PRICES[o.model];
  const reserved = Math.ceil(o.maxInputTokens * price.in + o.maxTokens * price.out);
  const money = await reserve(o.db, o.cfg, o.kind, reserved);
  if (!money.ok) return { ok: false, code: money.reason };

  try {
    // No retries: a repeated request could be billed twice against one reservation.
    const client = new Anthropic({ apiKey: o.cfg.apiKey, timeout: o.timeoutMs, maxRetries: 0 });
    const res = await client.messages.create({
      model: o.model,
      max_tokens: o.maxTokens,
      output_config: { effort: o.effort, format: { type: 'json_schema', schema: o.schema } },
      messages: [{ role: 'user', content: o.content }],
    });
    await settle(o.db, money.day, reserved, Math.ceil(res.usage.input_tokens * price.in + res.usage.output_tokens * price.out));
    if (res.stop_reason !== 'end_turn') return { ok: false, code: String(res.stop_reason) };
    const text = res.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text ?? '';
    try { return { ok: true, value: JSON.parse(text) as T }; } catch { return { ok: false, code: 'bad_json' }; }
  } catch (e) {
    // Claude answered with an error: not billed. A timeout or a lost connection may be billed, so it stays reserved.
    if (e instanceof Anthropic.APIError && typeof e.status === 'number') {
      await settle(o.db, money.day, reserved, 0);
      return { ok: false, code: `http_${e.status}` };
    }
    return { ok: false, code: e instanceof Anthropic.APIConnectionTimeoutError ? 'timeout' : 'network' };
  }
}

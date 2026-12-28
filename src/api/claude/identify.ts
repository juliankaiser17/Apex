/** Haiku names the car in the photo. The prompt and schema are the ones scan-model-test/test-haiku.mjs measures. */
import { askClaude, type AskResult } from './claudeClient';
import type { ClaudeConfig } from './claudeConfig';
import type { Rpc } from './claudeBudget';

export const SCAN_MODEL = 'claude-haiku-5-5';

export const SCAN_PROMPT = `Identify the main car in this photo for a car-spotting app.
Set photo_type: is this a real, full-size car photographed directly? Answer real, screen, toy, poster, or unsure.
Look at body shape, lights, grille, vents, roofline, wheels and any badges before you decide.
Give the manufacturer, the model, the generation, and the production years of that generation.
The car can be from any maker and any era, including low-volume hypercars, classics and regional models.
Do not include trim or special-edition names in the model unless the photo shows them.
Set confidence to "high" only if visible features rule out similar cars. If you can tell the maker but not the model, leave model empty.
Put other plausible cars in alternatives.`;

const str = { type: 'string' };
export const PHOTO_TYPES = ['real', 'screen', 'toy', 'poster', 'unsure'] as const;
export const SCAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_car', 'photo_type', 'visible_features', 'make', 'model', 'generation', 'years', 'color', 'confidence', 'alternatives'],
  properties: {
    is_car: { type: 'boolean' },
    photo_type: { type: 'string', enum: [...PHOTO_TYPES] },
    visible_features: str,
    make: str,
    model: str,
    generation: str,
    years: str,
    color: str,
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    alternatives: { type: 'array', items: str },
  },
};

export interface CarAnswer {
  is_car: boolean;
  photo_type: (typeof PHOTO_TYPES)[number];
  make: string;
  model: string;
  generation: string;
  years: string;
  color: string;
  confidence: 'high' | 'medium' | 'low';
}

/** The photo's real type, from its first bytes. Null for a type Claude does not read. */
export function imageType(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const tag = (from: number) => String.fromCharCode(...b.subarray(from, from + 4));
  return tag(0) === 'RIFF' && tag(8) === 'WEBP' ? 'image/webp' : null;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function identifyCar(o: { db: Rpc | null; cfg: ClaudeConfig; bytes: Uint8Array }): Promise<AskResult<CarAnswer>> {
  const type = imageType(o.bytes);
  if (!type) return { ok: false, code: 'image_type' };
  const r = await askClaude<any>({
    db: o.db, cfg: o.cfg, kind: 'scan', model: SCAN_MODEL, effort: 'low', maxTokens: 3000, maxInputTokens: 6000,
    timeoutMs: o.cfg.scanTimeoutMs, schema: SCAN_SCHEMA,
    content: [
      { type: 'image', source: { type: 'base64', media_type: type, data: Buffer.from(o.bytes).toString('base64') } },
      { type: 'text', text: SCAN_PROMPT },
    ],
  });
  if (!r.ok) return r;
  const value = readCar(r.value);
  return value ? { ok: true, value } : { ok: false, code: 'bad_json' };
}

/** The model's answer, checked and tidied. Null when it is not usable. */
export function readCar(v: any): CarAnswer | null {
  if (typeof v?.is_car !== 'boolean' || !PHOTO_TYPES.includes(v.photo_type) || !['high', 'medium', 'low'].includes(v.confidence)) return null;
  const make = clean(v.make, 60);
  let model = clean(v.model, 60);
  if (make && model.toLowerCase().startsWith(`${make.toLowerCase()} `)) model = model.slice(make.length + 1);
  const named = (s: string) => (/^(unknown|uncertain|n\/a|none|other)\b/i.test(s) ? '' : s);
  return {
    is_car: v.is_car, photo_type: v.photo_type, make: named(make), model: named(model), generation: named(clean(v.generation, 60)),
    years: clean(v.years, 20), color: named(clean(v.color, 30)), confidence: v.confidence,
  };
}

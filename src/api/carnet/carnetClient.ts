/** One CarNET request (window 9, D57). The key goes only into the request header; errors are short codes. */
import type { CarnetMmg } from './carnetMapping';

export const CARNET_URL = 'https://api.carnet.ai/v2/mmg/detect?features=mmg,color,angle';

export interface CarnetDetection {
  mmg: CarnetMmg | null;     // CarNET's top answer for the selected car
  color: string | null;
  angle: string | null;
}

export type CarnetCallResult =
  | { ok: true; detection: CarnetDetection | null; ms: number }   // null: CarNET saw no selected car
  | { ok: false; code: 'timeout' | 'http_429' | 'http_4xx' | 'http_5xx' | 'network' | 'bad_response'; ms: number };

export async function callCarnet(
  bytes: Uint8Array,
  o: { apiKey: string; timeoutMs: number; fetchImpl?: typeof fetch; now?: () => number },
): Promise<CarnetCallResult> {
  const now = o.now ?? Date.now;
  const start = now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The cap holds even if a request or its body ignores the abort signal.
  const timeout = new Promise<CarnetCallResult>(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve({ ok: false, code: 'timeout', ms: now() - start }); }, o.timeoutMs);
  });
  try {
    return await Promise.race([request(bytes, o, controller, now, start), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function request(
  bytes: Uint8Array,
  o: { apiKey: string; fetchImpl?: typeof fetch },
  controller: AbortController,
  now: () => number,
  start: number,
): Promise<CarnetCallResult> {
  {
    let res: Response;
    try {
      res = await (o.fetchImpl ?? fetch)(CARNET_URL, {
        method: 'POST',
        headers: { 'api-key': o.apiKey, 'Content-Type': 'application/octet-stream', accept: 'application/json' },
        body: bytes as any,
        signal: controller.signal,
      });
    } catch (e: any) {
      return { ok: false, code: controller.signal.aborted || e?.name === 'AbortError' ? 'timeout' : 'network', ms: now() - start };
    }
    if (res.status === 429) return { ok: false, code: 'http_429', ms: now() - start };
    if (res.status >= 500) return { ok: false, code: 'http_5xx', ms: now() - start };
    if (!res.ok) return { ok: false, code: 'http_4xx', ms: now() - start };
    let body: any;
    try { body = await res.json(); } catch {
      return { ok: false, code: controller.signal.aborted ? 'timeout' : 'bad_response', ms: now() - start };
    }
    if (!body || !Array.isArray(body.detections)) return { ok: false, code: 'bad_response', ms: now() - start };
    const det = body.detections.find((d: any) => d?.status?.selected === true);
    if (!det) return { ok: true, detection: null, ms: now() - start };
    const top = Array.isArray(det.mmg) && det.mmg.length ? det.mmg[0] : null;
    const name = (v: any) => (typeof v === 'string' ? v : typeof v?.name === 'string' ? v.name : null);
    return {
      ok: true,
      ms: now() - start,
      detection: {
        mmg: top ? {
          make_name: String(top.make_name ?? ''), model_name: String(top.model_name ?? ''),
          generation_name: String(top.generation_name ?? ''), years: String(top.years ?? ''),
          probability: Number(top.probability),
        } : null,
        color: Array.isArray(det.color) && det.color.length ? name(det.color[0]) : null,
        angle: Array.isArray(det.angle) && det.angle.length ? name(det.angle[0]) : null,
      },
    };
  }
}

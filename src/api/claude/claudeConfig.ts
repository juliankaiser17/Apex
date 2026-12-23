/** Haiku scanner settings from the server environment. Off unless CLAUDE_SCAN_ENABLED=true. */
export interface ClaudeConfig {
  enabled: boolean;
  /** Writing specs for cars outside the catalogue. Off unless CLAUDE_SPECS_ENABLED=true (needs `enabled` too). */
  specsEnabled: boolean;
  apiKey: string;            // never logged, never returned
  dailyMicroUsd: number;     // millionths of a dollar
  totalMicroUsd: number;
  scanTimeoutMs: number;
  specsTimeoutMs: number;
  /** Oldest app build that shows specs on outside cards. Older builds still get the name, without paying for specs. */
  specsMinAppBuild: number;
}

const num = (v: string | undefined, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v.trim() !== '' ? Math.min(max, Math.max(min, n)) : def;
};
const on = (v: string | undefined) => String(v ?? '').trim().toLowerCase() === 'true';

export function claudeConfig(env: Record<string, string | undefined> = process.env): ClaudeConfig {
  return {
    enabled: on(env.CLAUDE_SCAN_ENABLED),
    specsEnabled: on(env.CLAUDE_SPECS_ENABLED),
    apiKey: String(env.ANTHROPIC_API_KEY ?? '').trim(),
    dailyMicroUsd: Math.round(num(env.CLAUDE_DAILY_USD, 0.5, 0, 1000) * 1e6),
    totalMicroUsd: Math.round(num(env.CLAUDE_TOTAL_USD, 25, 0, 100000) * 1e6),
    scanTimeoutMs: Math.floor(num(env.CLAUDE_SCAN_TIMEOUT_MS, 10000, 2000, 15000)),
    specsTimeoutMs: Math.floor(num(env.CLAUDE_SPECS_TIMEOUT_MS, 15000, 2000, 20000)),
    specsMinAppBuild: Math.floor(num(env.CLAUDE_SPECS_MIN_APP_BUILD, 40, 0, 1e9)),
  };
}

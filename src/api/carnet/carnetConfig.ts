/** CarNET settings from the server environment (window 9, D57). CarNET is off unless CARNET_ENABLED=true. */
export interface CarnetConfig {
  enabled: boolean;
  apiKey: string;          // never logged, never returned
  minAppBuild: number;
  minProbability: number;
  dailyLimit: number;
  resetUtcHour: number;
  maxWaitMs: number;
  timeoutMs: number;
  spacingMs: number;
  /** Window 10 (D59, ships in 1.1.3): CarNET cards for cars outside the catalogue. Off unless CARNET_OUTSIDE_ENABLED=true. */
  outsideEnabled: boolean;
  /** Oldest app build that shows outside cards correctly: 39 = 1.1.3, the build that ships window 10's app changes
   *  (1.1.2 / 38 ships without them). */
  outsideMinAppBuild: number;
  /** Lowest CarNET probability for an outside answer (R6, owner 2026-12-20: 0.85). Never below 0.85. */
  outsideMinProbability: number;
}

const num = (v: string | undefined, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v.trim() !== '' ? Math.min(max, Math.max(min, n)) : def;
};

export function carnetConfig(env: Record<string, string | undefined> = process.env): CarnetConfig {
  return {
    enabled: String(env.CARNET_ENABLED ?? '').trim().toLowerCase() === 'true',
    apiKey: String(env.CARNET_API_KEY ?? '').trim(),
    minAppBuild: num(env.CARNET_MIN_APP_BUILD, 33, 0, 1e9),
    minProbability: num(env.CARNET_MIN_PROBABILITY, 0.85, 0.5, 1),
    dailyLimit: Math.floor(num(env.CARNET_DAILY_LIMIT, 100, 0, 1e6)),
    resetUtcHour: Math.floor(num(env.CARNET_RESET_UTC_HOUR, 0, 0, 23)),
    maxWaitMs: Math.floor(num(env.CARNET_MAX_WAIT_MS, 1500, 0, 10000)),
    timeoutMs: Math.floor(num(env.CARNET_TIMEOUT_MS, 2500, 500, 10000)),
    spacingMs: Math.floor(num(env.CARNET_SPACING_MS, 1100, 1000, 5000)),
    outsideEnabled: String(env.CARNET_OUTSIDE_ENABLED ?? '').trim().toLowerCase() === 'true',
    outsideMinAppBuild: Math.floor(num(env.CARNET_OUTSIDE_MIN_APP_BUILD, 39, 0, 1e9)),
    outsideMinProbability: num(env.CARNET_OUTSIDE_MIN_PROBABILITY, 0.85, 0.85, 1),
  };
}

/** The app build the client sends in X-Apex-App-Build (native 1.1.0 / 33 and later). Missing or bad: null. */
export function appBuildFrom(header: unknown): number | null {
  const s = Array.isArray(header) ? header[0] : header;
  if (typeof s !== 'string' || !/^\d{1,9}$/.test(s.trim())) return null;
  return Number(s.trim());
}

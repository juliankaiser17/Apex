/**
 * Server app config (plan 2026-12-10): get_app_config() over apex_settings
 * (docs/ui-migration/db/migrations/2026-12-10_app_config.sql). Pure: the fetch and storage are passed in, so
 * scripts/ui-migration/test-onboarding-flow.ts runs it in Node.
 *
 * - min_supported_version_code: the "Please update Apex" screen. Only a FRESH answer can block: offline, web, a
 *   missing function or a bad answer never block (fail open).
 * - scan_tiers_live: whether the 5 / 20 / 300 scan limits are enforced on the server yet (flipped on release day in
 *   the same SQL step as scan_tiers). Cached; offline uses the last known value, then false.
 */

export type AppConfig = { minSupportedVersionCode: number | null; scanTiersLive: boolean };
export const DEFAULT_CONFIG: AppConfig = { minSupportedVersionCode: null, scanTiersLive: false };
export const CONFIG_CACHE_KEY = 'apex.appConfig.v1';

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** The RPC's jsonb answer, checked field by field; anything unexpected is treated as absent. */
export function parseConfig(raw: unknown): AppConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const v = Number(r.min_supported_version_code);
  return {
    minSupportedVersionCode: Number.isInteger(v) && v > 0 ? v : null,
    scanTiersLive: r.scan_tiers_live === true,
  };
}

export function readCachedConfig(kv: KV): AppConfig | null {
  try {
    const raw = kv.getItem(CONFIG_CACHE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<AppConfig>;
    return { minSupportedVersionCode: null, scanTiersLive: p.scanTiersLive === true };
  } catch {
    return null;
  }
}

export type ConfigResult = { config: AppConfig; fresh: boolean };

/** A fresh answer wins and is cached; otherwise the cached scan flag (never a cached minimum), then the defaults. */
export function resolveConfig(fetched: AppConfig | null, kv: KV): ConfigResult {
  if (fetched) {
    try {
      kv.setItem(CONFIG_CACHE_KEY, JSON.stringify({ scanTiersLive: fetched.scanTiersLive }));
    } catch {
      /* storage unavailable */
    }
    return { config: fetched, fresh: true };
  }
  const cached = readCachedConfig(kv);
  return { config: { ...DEFAULT_CONFIG, scanTiersLive: cached?.scanTiersLive ?? false }, fresh: false };
}

/** True only for a known build below a fresh minimum. */
export function needsUpdate(build: number | null, result: ConfigResult): boolean {
  const min = result.fresh ? result.config.minSupportedVersionCode : null;
  return build !== null && Number.isInteger(build) && build > 0 && min !== null && build < min;
}

/**
 * Whether the "Please update Apex" gate runs on this platform: every build, with or without the monetization flag
 * (owner, 2026-12-10). Only Android has a versionCode to compare. Blocking still needs needsUpdate() (fail-open).
 */
export function updateGateActive(platform: string): boolean {
  return platform === 'android';
}

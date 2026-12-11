/**
 * Server app config (plan 2026-12-10): get_app_config() over apex_settings
 * (docs/ui-migration/db/migrations/2026-12-10_app_config.sql). Pure: the fetch and storage are passed in, so
 * scripts/ui-migration/test-onboarding-flow.ts runs it in Node.
 *
 * - min_supported_version_code: the "Please update Apex" screen. Only a FRESH answer can block: offline, web, a
 *   missing function or a bad answer never block (fail open).
 * - scan_tiers_live: whether the 5 / 20 / 300 scan limits are enforced on the server yet (flipped on release day in
 *   the same SQL step as scan_tiers). Cached; offline uses the last known value, then false.
 * - scan_cap_free_daily / scan_cap_pro_daily / scan_cap_pro_monthly (2026-12-11_scan_caps_single_source.sql): the
 *   caps the server enforces, from apex_settings (one source). Cached with the flag; a missing one is null and the
 *   app falls back to SCAN_TIERS for that number (tierCaps in src/features/scans/scanQuota.ts).
 */

export type ScanCaps = { freeDaily: number | null; proDaily: number | null; proMonthly: number | null };
export const NO_SCAN_CAPS: ScanCaps = { freeDaily: null, proDaily: null, proMonthly: null };
/** scanCaps is absent in configs built before 2026-12-11 (and in dev mounts); treat absent as NO_SCAN_CAPS. */
export type AppConfig = { minSupportedVersionCode: number | null; scanTiersLive: boolean; scanCaps?: ScanCaps };
export const DEFAULT_CONFIG: AppConfig = { minSupportedVersionCode: null, scanTiersLive: false };
export const CONFIG_CACHE_KEY = 'apex.appConfig.v1';

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** A whole number >= 0 (0 is a real cap: the kill switch), else null. */
const capOrNull = (x: unknown): number | null => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);

function parseCaps(r: Record<string, unknown>): ScanCaps {
  return { freeDaily: capOrNull(r.scan_cap_free_daily), proDaily: capOrNull(r.scan_cap_pro_daily), proMonthly: capOrNull(r.scan_cap_pro_monthly) };
}

/** The RPC's jsonb answer, checked field by field; anything unexpected is treated as absent. */
export function parseConfig(raw: unknown): AppConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const v = Number(r.min_supported_version_code);
  return {
    minSupportedVersionCode: Number.isInteger(v) && v > 0 ? v : null,
    scanTiersLive: r.scan_tiers_live === true,
    scanCaps: parseCaps(r),
  };
}

export function readCachedConfig(kv: KV): AppConfig | null {
  try {
    const raw = kv.getItem(CONFIG_CACHE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { scanTiersLive?: unknown; scanCaps?: Record<string, unknown> };
    const c = p.scanCaps && typeof p.scanCaps === 'object' ? p.scanCaps : {};
    return {
      minSupportedVersionCode: null,
      scanTiersLive: p.scanTiersLive === true,
      scanCaps: { freeDaily: capOrNull(c.freeDaily), proDaily: capOrNull(c.proDaily), proMonthly: capOrNull(c.proMonthly) },
    };
  } catch {
    return null;
  }
}

export type ConfigResult = { config: AppConfig; fresh: boolean };

/**
 * A fresh answer wins and is cached; otherwise the cached scan flag and caps (never a cached minimum), then the
 * defaults. `fresh: false` with a cached config still carries the last scan flag and caps (offline at app start).
 */
export function resolveConfig(fetched: AppConfig | null, kv: KV): ConfigResult {
  if (fetched) {
    try {
      kv.setItem(CONFIG_CACHE_KEY, JSON.stringify({ scanTiersLive: fetched.scanTiersLive, scanCaps: fetched.scanCaps ?? NO_SCAN_CAPS }));
    } catch {
      /* storage unavailable */
    }
    return { config: fetched, fresh: true };
  }
  const cached = readCachedConfig(kv);
  if (!cached) return { config: DEFAULT_CONFIG, fresh: false };
  return { config: { ...DEFAULT_CONFIG, scanTiersLive: cached.scanTiersLive, scanCaps: cached.scanCaps }, fresh: false };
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

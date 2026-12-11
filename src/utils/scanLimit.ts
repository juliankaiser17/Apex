import type { UserProfile } from '../types/apex';

export const FREE_DAILY_SCAN_LIMIT = 10;

/**
 * Window 8 (2026-12-11, scan tiers). Set by src/features/scans/scanQuotaClient.ts; nothing here reads the network or a store.
 * - server: the server's count (get_my_scan_quota) while scan_tiers_live is on and this session has an answer. It then
 *   decides for free and Pro alike (Pro: the smaller of today's and this month's). Ignored once its reset time passes.
 * - localCap: the free cap from the (cached) app config while scan_tiers_live is on, for counting on the phone when there
 *   is no server answer (offline at start, RPC failed).
 * Both unset (tiers off, or no config ever loaded): exactly the old behaviour, 10 a day, Premium unlimited.
 */
export type ServerScanQuota = { left: number; resetsAt: string | null };
let serverQuota: ServerScanQuota | null = null;
let localCap: number | null = null;

export function setServerScanQuota(q: ServerScanQuota | null): void {
  serverQuota = q && Number.isFinite(q.left) ? q : null;
}

export function setLocalFreeCap(cap: number | null): void {
  localCap = typeof cap === 'number' && Number.isInteger(cap) && cap >= 0 ? cap : null;
}

function currentServerQuota(): ServerScanQuota | null {
  if (!serverQuota) return null;
  const t = serverQuota.resetsAt ? Date.parse(serverQuota.resetsAt) : NaN;
  return Number.isFinite(t) && Date.now() >= t ? null : serverQuota;
}

/** Local calendar-day string, e.g. "2026-11-04" — used to detect day rollover. */
export function todayDateString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Scans used today, accounting for a day rollover the caller hasn't persisted yet. */
export function getScansUsedToday(user: Pick<UserProfile, 'freeScansUsedToday' | 'freeScansResetDate'>): number {
  if (user.freeScansResetDate !== todayDateString()) return 0;
  return user.freeScansUsedToday || 0;
}

export function getFreeScansRemaining(user: Pick<UserProfile, 'freeScansUsedToday' | 'freeScansResetDate'>): number {
  const server = currentServerQuota();
  if (server) return Math.max(0, server.left);
  return Math.max(0, (localCap ?? FREE_DAILY_SCAN_LIMIT) - getScansUsedToday(user));
}

export function canStartScan(user: Pick<UserProfile, 'isPremium' | 'freeScansUsedToday' | 'freeScansResetDate'>): boolean {
  const server = currentServerQuota();
  if (server) return server.left > 0;
  return Boolean(user.isPremium) || getFreeScansRemaining(user) > 0;
}

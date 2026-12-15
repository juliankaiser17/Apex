/**
 * Scans left (Update 1, plan 2026-12-11). Pure: no network, no store, so scripts/ui-migration/test-scans.ts runs it
 * in Node.
 *
 * Numbers come from the server only:
 * - the user's own count: get_my_scan_quota() (counts nothing);
 * - the tier caps in the copy: get_app_config() (apex_settings, the same keys consume_scan_quota enforces;
 *   2026-12-11_scan_caps_single_source.sql). SCAN_TIERS is the fallback only when the config has no caps.
 * With scan_tiers_live off nothing here shows server numbers: today's copy (30 / 10) and today's local count stay.
 */
import type { AppConfig } from '../update/appConfig';
import { tierCaps } from '../pro/proPerks';

export { tierCaps, type TierCaps } from '../pro/proPerks';

// ---------- get_my_scan_quota() ----------
export type ScanQuota = {
  isPro: boolean;
  used: number;
  /** null when apex_settings has no usable cap for this tier (then the app keeps its local count) */
  cap: number | null;
  remaining: number | null;
  usedMonth: number;
  monthCap: number | null;
  remainingMonth: number | null;
  resetsAt: string;
  monthResetsAt: string;
};

const int = (x: unknown): number | null => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);
const iso = (x: unknown): string | null => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? x : null);

/** The RPC's jsonb answer, checked field by field; null if it is not a usable answer. */
export function parseQuota(raw: unknown): ScanQuota | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const used = int(r.used);
  const resetsAt = iso(r.resets_at);
  const monthResetsAt = iso(r.month_resets_at);
  if (typeof r.is_pro !== 'boolean' || used === null || !resetsAt || !monthResetsAt) return null;
  return {
    isPro: r.is_pro,
    used,
    cap: int(r.cap),
    remaining: int(r.remaining),
    usedMonth: int(r.used_month) ?? 0,
    monthCap: int(r.month_cap),
    remainingMonth: int(r.remaining_month),
    resetsAt,
    monthResetsAt,
  };
}

export type QuotaView = {
  /** scans left now: for Pro the smaller of today's and this month's */
  left: number;
  /** which limit is the tighter one */
  scope: 'day' | 'month';
  resetsAt: string;
  isPro: boolean;
  /** the cap of that scope */
  cap: number;
};

/** What to show, or null: tiers off, no answer, or the server has no usable cap (keep today's behaviour). */
export function quotaView(q: ScanQuota | null, c: AppConfig): QuotaView | null {
  if (!c.scanTiersLive || !q || q.cap === null || q.remaining === null) return null;
  const dayLeft = Math.max(0, q.cap - q.used);
  if (q.isPro && q.monthCap !== null && q.remainingMonth !== null && q.remainingMonth < dayLeft) {
    return { left: q.remainingMonth, scope: 'month', resetsAt: q.monthResetsAt, isPro: true, cap: q.monthCap };
  }
  return { left: Math.min(q.remaining, dayLeft), scope: 'day', resetsAt: q.resetsAt, isPro: q.isPro, cap: q.cap };
}

// ---------- copy ----------
/** "5h 12m", "12m", "0m" until the given time. */
export function countdown(untilIso: string, now: number): string {
  const total = Math.max(0, Math.floor((Date.parse(untilIso) - now) / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** "1 Jan" (UTC: the month resets at 00:00 UTC on the 1st). */
export function resetDay(untilIso: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(untilIso));
}

const scans = (n: number) => `${n} ${n === 1 ? 'scan' : 'scans'}`;

/** Home: "3 scans left today", "12 scans left this month", "No scans left today · resets in 5h 12m". */
export function scansLeftLine(v: QuotaView, now: number, locale?: string): string {
  if (v.left > 0) return `${scans(v.left)} left ${v.scope === 'day' ? 'today' : 'this month'}`;
  return v.scope === 'day'
    ? `No scans left today · resets in ${countdown(v.resetsAt, now)}`
    : `No scans left this month · resets on ${resetDay(v.resetsAt, locale)}`;
}

/** The out-of-scans screen's title and line, from the server's numbers. */
export function outOfScansCopy(v: QuotaView, now: number, locale?: string): { title: string; line: string } {
  if (v.scope === 'month') {
    return { title: "You're out of scans this month", line: `${v.cap} scans a month · resets on ${resetDay(v.resetsAt, locale)}` };
  }
  return {
    title: "You're out of scans for today",
    line: `${v.isPro ? 'Pro' : 'Free'}: ${v.cap} a day · resets in ${countdown(v.resetsAt, now)}`,
  };
}

/** Every place the app names the scan limits. Tiers off: today's exact strings (30 / 10). */
export type ScanCopy = {
  homeProEntry: string;
  proBenefit: string;
  proBenefitFree: string;
  proConfirmed: string;
  proNotYet: string;
  settingsProRow: (pro: boolean) => string;
  subscriptionActive: string;
  subscriptionUntil: (d: string) => string;
  profileActive: string;
  scanLimitButton: string;
};

export function scanCopy(c: AppConfig): ScanCopy {
  const live = c.scanTiersLive;
  const pro = live ? tierCaps(c).proDaily : 30;
  const free = live ? tierCaps(c).freeDaily : 10;
  return {
    homeProEntry: `${pro} scans a day instead of ${free}`,
    proBenefit: `${pro} scans a day`,
    proBenefitFree: `Free: ${free} a day`,
    proConfirmed: `Your ${pro} scans a day are on.`,
    // Shown only after ~2 minutes without the server's confirmation (proConfirm.ts); the check goes on in the background
    proNotYet: `Payment done. Google Play is still confirming it. Your ${pro} scans a day turn on by themselves when it does.`,
    settingsProRow: isPro => (isPro ? `${pro} scans a day` : `${pro} scans a day instead of ${free}`),
    subscriptionActive: `${pro} scans a day`,
    subscriptionUntil: d => `Active until ${d} · ${pro} scans a day`,
    profileActive: `Active · ${pro} scans a day`,
    scanLimitButton: `GET APEX PRO · ${pro} A DAY`,
  };
}

/**
 * The phone's own free-scan cap for the scanner's local count (owner, 2026-12-11), handed to scanLimit.ts:
 * tiers live (fresh or cached config) → the server's free cap (5); tiers off or no config ever loaded → null, so
 * scanLimit.ts keeps the legacy 10.
 */
export function localFreeCap(c: AppConfig): number | null {
  return c.scanTiersLive ? tierCaps(c).freeDaily : null;
}

/**
 * What scanLimit.ts (protected, window 8) is told: the server's count while it is fresh (this session, tiers live),
 * else the cap to count against on the phone. Both null = the legacy behaviour (tiers off, or no config ever loaded).
 */
export function scanLimitInputs(
  quota: ScanQuota | null,
  fresh: boolean,
  c: AppConfig,
): { server: { left: number; resetsAt: string | null } | null; localCap: number | null } {
  const v = fresh ? quotaView(quota, c) : null;
  return { server: v ? { left: v.left, resetsAt: v.resetsAt } : null, localCap: localFreeCap(c) };
}

/**
 * Purchase funnel logging and the app version per user (D65; server: 2026-12-21_funnel_events.sql).
 *
 * - logFunnel(step, source, extra): fire-and-forget call of `log_funnel_event`. Never throws, never waits, never shows
 *   anything: an error is dropped. The same event is sent at most once an hour per app run (the server keeps one row
 *   per user, step, result and reason an hour as well). Guests send nothing (no session, and the server would drop it).
 * - reportAppVersion(userId): `report_app_version` once a day per account (the server keeps one row per account).
 *
 * Only fixed values leave the phone: the step, where it was (source), annual or monthly, the outcome kind, a fixed
 * reason code and the app build. No device id, no IP, no location, no error text, no prices. The user id is set by the
 * server from the session.
 */

export const FUNNEL_STEPS = [
  'trial_seen', 'plans_seen', 'out_of_scans_seen', 'try_tapped', 'purchase_tapped', 'purchase_result',
  'offering_loaded', 'offering_failed',
] as const;
export const FUNNEL_SOURCES = ['onboarding', 'plans', 'out_of_scans', 'settings'] as const;
export const FUNNEL_RESULTS = ['success', 'cancelled', 'pending', 'offline', 'failed', 'trial', 'no_trial'] as const;
/** `not_signed_in` is in the server's list but the app never sends it: a guest has no session to log with. */
export const OFFERING_FAIL_REASONS = [
  'no_current_offering', 'timeout', 'sdk_error', 'no_packages', 'not_signed_in', 'billing_disabled',
] as const;

export type FunnelStep = (typeof FUNNEL_STEPS)[number];
export type FunnelSource = (typeof FUNNEL_SOURCES)[number];
export type FunnelResult = (typeof FUNNEL_RESULTS)[number];
export type OfferingFailReason = (typeof OFFERING_FAIL_REASONS)[number];
export type FunnelExtra = { plan?: 'annual' | 'monthly' | null; result?: FunnelResult | null; reason?: OfferingFailReason | null };

export type AppInfo = { build: number | null; versionName: string | null; platform: 'android' | 'ios' | 'web' };
type RpcName = 'log_funnel_event' | 'report_app_version';
type Sink = (fn: RpcName, args: Record<string, string | number | null>) => Promise<void>;

const HOUR_MS = 60 * 60 * 1000;
const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** The same per-step rule as the table's check: which fields a step may carry. */
export function funnelShapeOk(step: FunnelStep, x: FunnelExtra): boolean {
  const plan = x.plan ?? null;
  const result = x.result ?? null;
  const reason = x.reason ?? null;
  if (plan !== null && plan !== 'annual' && plan !== 'monthly') return false;
  if (result !== null && !has(FUNNEL_RESULTS, result)) return false;
  if (reason !== null && !has(OFFERING_FAIL_REASONS, reason)) return false;
  switch (step) {
    case 'purchase_result':
      return result !== null && result !== 'trial' && result !== 'no_trial' && reason === null;
    case 'offering_loaded':
      return (result === 'trial' || result === 'no_trial') && reason === null && plan === null;
    case 'offering_failed':
      return reason !== null && result === null && plan === null;
    case 'try_tapped':
    case 'purchase_tapped':
      return result === null && reason === null;
    default:
      return result === null && reason === null && plan === null;
  }
}

/** A plans-load error the app made itself carries its reason; a store timeout says "timed out"; anything else is the SDK's. */
export function offeringFailReason(err: unknown): OfferingFailReason {
  const r = (err as { funnelReason?: unknown } | null)?.funnelReason;
  if (has(OFFERING_FAIL_REASONS, r)) return r;
  const msg = String((err as { message?: unknown } | null)?.message ?? '');
  return /timed out/i.test(msg) ? 'timeout' : 'sdk_error';
}

/** An Error that says which fixed reason code it is (loadOffering's own refusals). */
export function offeringError(message: string, reason: OfferingFailReason): Error & { funnelReason: OfferingFailReason } {
  return Object.assign(new Error(message), { funnelReason: reason });
}

// ── the default sink and app info (lazy: nothing is loaded until the first event) ──
const defaultSink: Sink = async (fn, args) => {
  const { supabase } = await import('../../lib/supabase');
  const { data } = await supabase.auth.getSession();
  if (!data.session) return; // guest: nothing to log
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error('rpc failed');
};

let infoPromise: Promise<AppInfo> | null = null;
const defaultInfo = (): Promise<AppInfo> => {
  infoPromise ??= (async (): Promise<AppInfo> => {
    const { Capacitor } = await import('@capacitor/core');
    const p = Capacitor.getPlatform();
    const platform: AppInfo['platform'] = p === 'android' || p === 'ios' ? p : 'web';
    if (!Capacitor.isNativePlatform()) return { build: null, versionName: null, platform };
    try {
      const { App } = await import('@capacitor/app');
      const info = await App.getInfo();
      const b = String(info?.build ?? '').trim();
      const v = String(info?.version ?? '').trim();
      return {
        build: /^\d{1,9}$/.test(b) && Number(b) >= 1 && Number(b) <= 100_000_000 ? Number(b) : null,
        versionName: /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$/.test(v) ? v : null,
        platform,
      };
    } catch {
      return { build: null, versionName: null, platform };
    }
  })().catch(() => ({ build: null, versionName: null, platform: 'web' as const }));
  return infoPromise;
};

let sink: Sink = defaultSink;
let appInfo: () => Promise<AppInfo> = defaultInfo;
let clock: () => number = () => Date.now();
const sentAt = new Map<string, number>();

/** Tests only: replace the RPC, the app info and the clock; clears what was sent. */
export function __setFunnelTestHooks(h: { sink?: Sink; info?: () => Promise<AppInfo>; now?: () => number }): void {
  if (h.sink) sink = h.sink;
  if (h.info) appInfo = h.info;
  if (h.now) clock = h.now;
  sentAt.clear();
}

/** Fire-and-forget. Returns whether an event was queued (false: unknown values, or already sent this hour). */
export function logFunnel(step: FunnelStep, source: FunnelSource, extra: FunnelExtra = {}): boolean {
  try {
    if (!has(FUNNEL_STEPS, step) || !has(FUNNEL_SOURCES, source) || !funnelShapeOk(step, extra)) return false;
    const plan = extra.plan ?? null;
    const result = extra.result ?? null;
    const reason = extra.reason ?? null;
    const key = [step, source, plan, result, reason].join('|');
    const t = clock();
    const last = sentAt.get(key);
    if (last !== undefined && t - last < HOUR_MS) return false;
    sentAt.set(key, t);
    void (async () => {
      const info = await appInfo();
      await sink('log_funnel_event', { p_step: step, p_source: source, p_plan: plan, p_result: result, p_app_build: info.build, p_reason: reason });
    })().catch(() => {
      if (sentAt.get(key) === t) sentAt.delete(key); // not sent: the next time may try again
    });
    return true;
  } catch {
    return false;
  }
}

const versionKey = (uid: string) => `apex.appVersion.${uid}`;
const today = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Once a day per account (and again at once if the build changed). Never throws; resolves to whether it was sent. */
export async function reportAppVersion(userId: string): Promise<boolean> {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return false;
    const info = await appInfo();
    const stamp = `${info.build ?? ''}|${info.versionName ?? ''}|${info.platform}|${today(clock())}`;
    let stored: string | null = null;
    try {
      stored = typeof localStorage !== 'undefined' ? localStorage.getItem(versionKey(userId)) : null;
    } catch {
      /* storage unavailable: send */
    }
    if (stored === stamp) return false;
    await sink('report_app_version', { p_build: info.build, p_version_name: info.versionName, p_platform: info.platform });
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(versionKey(userId), stamp);
    } catch {
      /* not kept: the server limits it to once a day anyway */
    }
    return true;
  } catch {
    return false;
  }
}

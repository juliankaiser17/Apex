/**
 * App opens (owner 2027-01-01; server: docs/ui-migration/db/migrations/2027-01-01_app_opens.sql).
 *
 * logAppOpen(resumed): fire-and-forget call of `log_app_open` when a signed-in user starts the app or brings it back
 * to the foreground. Never throws, never waits, never shows anything. At most once every 30 minutes per app run (the
 * server keeps at most one row per user per 30 minutes as well). Guests send nothing.
 *
 * Only the platform, the app build and whether it was a resume leave the phone. The user id is set by the server.
 */

type Platform = 'android' | 'ios' | 'web';
type OpenInfo = { platform: Platform; build: number | null };
type Sink = (args: { p_platform: Platform; p_app_build: number | null; p_resumed: boolean }) => Promise<void>;

const THROTTLE_MS = 30 * 60 * 1000;

const defaultSink: Sink = async (args) => {
  const { supabase } = await import('../../lib/supabase');
  const { data } = await supabase.auth.getSession();
  if (!data.session) return; // guest: nothing to log
  const { error } = await supabase.rpc('log_app_open', args);
  if (error) throw new Error('rpc failed');
};

let infoPromise: Promise<OpenInfo> | null = null;
const defaultInfo = (): Promise<OpenInfo> => {
  infoPromise ??= (async (): Promise<OpenInfo> => {
    const { Capacitor } = await import('@capacitor/core');
    const p = Capacitor.getPlatform();
    const platform: Platform = p === 'android' || p === 'ios' ? p : 'web';
    if (!Capacitor.isNativePlatform()) return { platform, build: null };
    try {
      const { App } = await import('@capacitor/app');
      const b = String((await App.getInfo())?.build ?? '').trim();
      return { platform, build: /^\d{1,9}$/.test(b) && Number(b) >= 1 && Number(b) <= 100_000_000 ? Number(b) : null };
    } catch {
      return { platform, build: null };
    }
  })().catch(() => ({ platform: 'web' as const, build: null }));
  return infoPromise;
};

let sink: Sink = defaultSink;
let info: () => Promise<OpenInfo> = defaultInfo;
let clock: () => number = () => Date.now();
let lastSent: number | null = null;

/** Tests only: replace the RPC, the app info and the clock; forgets the last send. */
export function __setAppOpenTestHooks(h: { sink?: Sink; info?: () => Promise<OpenInfo>; now?: () => number }): void {
  if (h.sink) sink = h.sink;
  if (h.info) info = h.info;
  if (h.now) clock = h.now;
  lastSent = null;
}

/** Fire-and-forget. Returns whether a call was queued (false: sent less than 30 minutes ago). */
export function logAppOpen(resumed: boolean): boolean {
  try {
    const t = clock();
    if (lastSent !== null && t - lastSent < THROTTLE_MS) return false;
    const mark = t;
    lastSent = mark;
    void (async () => {
      const i = await info();
      await sink({ p_platform: i.platform, p_app_build: i.build, p_resumed: resumed });
    })().catch(() => {
      if (lastSent === mark) lastSent = null; // not sent: the next open may try again
    });
    return true;
  } catch {
    return false;
  }
}

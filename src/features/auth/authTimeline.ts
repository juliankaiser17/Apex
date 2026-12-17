/**
 * Sign-in timeline (update 1.1.1 item 2). Why Google sign-in takes so long on the phone: one run gives every step with
 * its time since the tap, every Supabase / API request (start, answer, how long), and every moment the app's main
 * thread was frozen.
 *
 * Release builds don't pass console logs to the phone's log (Capacitor's default loggingBehavior is "debug"), so the
 * timeline is also kept on the phone (localStorage, the last run only) and shown by tapping the "Apex · Beta" line at
 * the bottom of Settings 5 times. Nothing leaves the phone.
 *
 * Kept small and private: request paths only (no query strings, tokens, bodies, e-mails or ids), and it records only
 * during the 3 minutes after a sign-in tap.
 */
import { useApexStore } from '../../store/useApexStore';
import { requestLabel } from './authTimelineLabel';

const KEY = 'apex.authTimeline';
const WINDOW_MS = 180_000;
const MAX_MARKS = 150;
/** A timer that fires this much later than asked means the main thread was busy (JS, layout or the bridge). */
const FREEZE_MS = 400;
const TICK_MS = 100;

export type AuthMark = { ms: number; step: string };
type Saved = { startedAt: string; label: string; marks: AuthMark[] };

let t0 = 0;
let saved: Saved | null = null;
let freezeTimer: ReturnType<typeof setInterval> | null = null;
let unsubscribe: (() => void) | null = null;
let fetchWrapped = false;

const active = () => t0 > 0 && Date.now() - t0 <= WINDOW_MS;

function persist(): void {
  try {
    if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* memory copy still shown */
  }
}

/** Adds one step to the running timeline (ignored outside the 3-minute window). Never throws. */
export function markAuth(step: string): void {
  if (!active() || !saved) return;
  const ms = Date.now() - t0;
  if (saved.marks.length >= MAX_MARKS) return;
  saved.marks.push({ ms, step: step.slice(0, 120) });
  console.log(`[AuthDiag:T] +${ms}ms ${step}`);
  persist();
}

function wrapFetch(): void {
  if (fetchWrapped || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  fetchWrapped = true;
  // Wraps whatever fetch is installed now (Capacitor's native HTTP patch included), so the time includes the bridge
  const inner = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!active()) return inner(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET');
    const label = requestLabel(method, url);
    if (!label) return inner(input, init);
    const start = Date.now();
    markAuth(`→ ${label}`);
    try {
      const r = await inner(input, init);
      markAuth(`← ${r.status} ${label} (${Date.now() - start} ms)`);
      return r;
    } catch (e) {
      markAuth(`✕ ${label} (${Date.now() - start} ms) ${String((e as Error)?.name || 'error')}`);
      throw e;
    }
  }) as typeof window.fetch;
}

function watchFreezes(): void {
  if (freezeTimer) clearInterval(freezeTimer);
  let last = Date.now();
  freezeTimer = setInterval(() => {
    const now = Date.now();
    const late = now - last - TICK_MS;
    if (late >= FREEZE_MS) markAuth(`main thread frozen ${late} ms`);
    last = now;
    if (!active() && freezeTimer) {
      clearInterval(freezeTimer);
      freezeTimer = null;
    }
  }, TICK_MS);
}

function watchStore(): void {
  unsubscribe?.();
  const pick = () => {
    const s = useApexStore.getState() as unknown as Record<string, unknown> & { user?: { id?: string; username?: string } };
    return {
      auth: String(s.authStatus),
      user: s.user?.id ? 'set' : 'none',
      name: String(s.user?.username || '').startsWith('hunter_') ? 'placeholder' : s.user?.username ? 'chosen' : 'none',
      onboarded: String(s.onboardingCompleted),
    };
  };
  let prev = pick();
  unsubscribe = useApexStore.subscribe(() => {
    if (!active()) {
      unsubscribe?.();
      unsubscribe = null;
      return;
    }
    const next = pick();
    for (const k of Object.keys(next) as (keyof typeof next)[]) {
      if (next[k] !== prev[k]) markAuth(`store ${k}: ${prev[k]} → ${next[k]}`);
    }
    prev = next;
  });
}

/** Starts a new timeline (the sign-in tap). The previous one is replaced. */
export function startAuthTimeline(label: string): void {
  t0 = Date.now();
  saved = { startedAt: new Date(t0).toISOString(), label, marks: [] };
  wrapFetch();
  watchFreezes();
  watchStore();
  markAuth(label);
}

/** The last timeline as plain text (Settings, hidden). */
export function readAuthTimeline(): string {
  let s = saved;
  if (!s) {
    try {
      s = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      s = null;
    }
  }
  if (!s || !Array.isArray(s.marks)) return 'No sign-in recorded yet. Sign out, sign in with Google, then come back here.';
  const lines = s.marks.map(m => `+${(m.ms / 1000).toFixed(2).padStart(6)} s  ${m.step}`);
  return [`Sign-in timeline · ${s.label} · started ${s.startedAt}`, ...lines].join('\n');
}

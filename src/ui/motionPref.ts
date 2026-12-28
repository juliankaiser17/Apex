/**
 * The animation switches (DECISIONS D67; Settings > App > Animations). Per device, localStorage `apex.motion`.
 * One main switch (`all`), the moving cars (auto / on / off), and one switch per kind of small animation.
 * What is off is written as words on <html data-motion-off="press likes …">, which the CSS keys off
 * (motion.css, street.css); code asks motionOn() / useMotionOn(). The phone's own "less motion" setting always wins.
 * New screens add their animations to this list. The live camera view keeps its own (protected files).
 */
import { useSyncExternalStore } from 'react';
import { useReducedMotion } from 'framer-motion';

export const MOTION_KEYS = ['scan', 'photos', 'likes', 'streak', 'press', 'arrive', 'stretch', 'pages', 'shimmer'] as const;
export type MotionKey = (typeof MOTION_KEYS)[number];
export type CarsMode = 'auto' | 'on' | 'off';
export type MotionPrefs = { all: boolean; cars: CarsMode } & Record<MotionKey, boolean>;

const KEY = 'apex.motion';
const DEFAULTS: MotionPrefs = { all: true, cars: 'auto', scan: true, photos: true, likes: true, streak: true, press: true, arrive: true, stretch: true, pages: true, shimmer: true };

function read(): MotionPrefs {
  const out = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<MotionPrefs> | null;
    if (saved && typeof saved === 'object') {
      if (typeof saved.all === 'boolean') out.all = saved.all;
      if (saved.cars === 'on' || saved.cars === 'off') out.cars = saved.cars;
      for (const k of MOTION_KEYS) if (typeof saved[k] === 'boolean') out[k] = saved[k];
    }
  } catch {
    /* unreadable or private mode: the defaults */
  }
  return out;
}

const reducedQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const osStill = () => reducedQuery?.matches === true;
/** The phone itself asks for less motion: everything stays still whatever the switches say. */
export const phoneWantsStill = osStill;

/** Someone already used a switch on this phone. */
export function motionTouched(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** "Looks low-powered": little memory or few cores, as far as the browser tells. */
export function lowPowered(nav: { deviceMemory?: number; hardwareConcurrency?: number } = typeof navigator === 'undefined' ? {} : navigator): boolean {
  return (nav.deviceMemory !== undefined && nav.deviceMemory <= 3) || (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 4);
}

let prefs: MotionPrefs = read();
const listeners = new Set<() => void>();

export const getMotionPrefs = (): MotionPrefs => prefs;

/** Whether one kind of animation may play now. `cars` resolves auto / on / off. */
export function motionOn(key: MotionKey | 'cars'): boolean {
  if (!prefs.all || osStill()) return false;
  if (key === 'cars') return prefs.cars === 'on' || (prefs.cars === 'auto' && !lowPowered());
  return prefs[key];
}

function apply(): void {
  if (typeof document === 'undefined') return;
  const off: string[] = prefs.all ? [] : ['all'];
  for (const k of ['cars', ...MOTION_KEYS] as const) if (!motionOn(k)) off.push(k);
  document.documentElement.dataset.motionOff = off.join(' ');
}

function changed(): void {
  apply();
  listeners.forEach(l => l());
}

export function setMotionPrefs(next: Partial<MotionPrefs>): void {
  prefs = { ...prefs, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* private mode: still applies for this session */
  }
  changed();
}

apply();
reducedQuery?.addEventListener?.('change', changed);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useMotionPrefs(): MotionPrefs {
  return useSyncExternalStore(subscribe, getMotionPrefs, getMotionPrefs);
}

export function useMotionOn(key: MotionKey | 'cars'): boolean {
  return useSyncExternalStore(subscribe, () => motionOn(key), () => true);
}

/** For screens that used framer's useReducedMotion(): true when the phone or the app's own switches ask for stillness. */
export function useStill(): boolean {
  const os = useReducedMotion() === true;
  return !useMotionOn('pages') || os;
}

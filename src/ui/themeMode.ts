/**
 * Light / dark theme (DECISIONS D49). Light is the default; dark is a choice in Settings → Appearance.
 * The choice is per device (localStorage `apex.theme`) and lives on <html data-theme="…">, which every token block
 * keys off (src/ui/theme.css for the new UI, src/index.css `--apex-*` for the rest). index.html applies it before
 * the first paint, so there is no flash.
 */
import { useSyncExternalStore } from 'react';

export type ThemeMode = 'light' | 'dark';
const KEY = 'apex.theme';
const listeners = new Set<() => void>();

function hasSavedPreference(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark';
  } catch {
    return false;
  }
}

function read(): ThemeMode {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Puts the mode on <html> and the browser / status-bar colour meta. */
export function applyThemeMode(mode: ThemeMode = read()): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#000000' : '#ffffff');
}

export function getThemeMode(): ThemeMode {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') return 'dark';
  return read();
}

export function setThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* private mode: still applies for this session */
  }
  applyThemeMode(mode);
  listeners.forEach(l => l());
}

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e: MediaQueryListEvent) => {
      if (hasSavedPreference()) return;
      applyThemeMode(e.matches ? 'dark' : 'light');
      listeners.forEach(l => l());
    };
    mq.addEventListener?.('change', onSystemChange);
  } catch {
    /* matchMedia listener unsupported */
  }
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getThemeMode,
    () => 'light',
  );
}

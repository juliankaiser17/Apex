/**
 * NEW_UI flag (brief §13): the new UI is built in parallel and stays off by default until the P12 cutover.
 * On when VITE_NEW_UI=true at build time, or (dev/testing) when localStorage "apex.newUi" is "1".
 * Nothing reads it yet in P1; screens will switch on it from P3 onward.
 */
const STORAGE_KEY = 'apex.newUi';

export function isNewUiEnabled(): boolean {
  if (import.meta.env.VITE_NEW_UI === 'true') return true;
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setNewUiEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: the flag stays at its build-time value */
  }
}

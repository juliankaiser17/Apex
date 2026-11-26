/**
 * Hunts are hidden until a real Hunt server exists (owner decision 2026-11-26, legal sprint A4; PROGRAM_LOG.md).
 * Today a Hunt is simulated on the phone: a made-up leaderboard and participant count, and "+300 XP" that is never
 * paid. That is misleading, and a race to reach a car first encourages chasing cars / dangerous driving. With the flag
 * off: the composer never starts a Hunt, and no Hunt screen, pin, banner, notification or "Nearby" row is shown.
 * Turn on only with VITE_HUNTS=true (dev / a future build with a real server, safety screens and a speed lock).
 */
import type { Hunt } from '../../types/apex';

export const huntsEnabled = (): boolean => {
  if (import.meta.env.VITE_HUNTS === 'true') return true;
  // dev server only (the e2e tests of the Hunt screens, local review); a release build never reads this
  if (import.meta.env.DEV) {
    try {
      return localStorage.getItem('apex.devHunts') === '1';
    } catch {
      return false;
    }
  }
  return false;
};

const NONE: Hunt[] = [];
/** The hunts to show: none while Hunts are off. */
export const visibleHunts = (hunts: Hunt[]): Hunt[] => (huntsEnabled() ? hunts : NONE);

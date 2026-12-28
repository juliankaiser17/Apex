/**
 * When to show the one-time "smoother app" tip (owner 2026-12-28, D67): right after onboarding for new users, the
 * first time Settings opens for people who already have the app. Once per phone, and never after someone already
 * changed an animation switch. Imported by App.tsx, so it sees onboarding finish. The sheet is MotionTip.tsx.
 */
import { create } from 'zustand';
import { useApexStore } from '../../store/useApexStore';
import { motionTouched } from '../../ui/motionPref';

const KEY = 'apex.motionTip';

export const useMotionTip = create<{ want: 'onboarding' | 'settings' | null }>(() => ({ want: null }));

function done(): boolean {
  try {
    return localStorage.getItem(KEY) === '1' || motionTouched();
  } catch {
    return true; // nothing can be remembered: do not ask every time
  }
}

export function requestMotionTip(from: 'onboarding' | 'settings'): void {
  if (!done()) useMotionTip.setState({ want: from });
}

/** The tip is on screen now: never again on this phone. */
export function markMotionTipShown(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* private mode */
  }
}

useApexStore.subscribe((s, prev) => {
  if (s.onboardingCompleted && !prev.onboardingCompleted) requestMotionTip('onboarding');
});

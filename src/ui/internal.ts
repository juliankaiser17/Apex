/** Small helpers shared by the new UI primitives. */
import { hapticImpact, hapticSelection, hapticTap } from '../utils/haptics';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** Haptics reuse the app's existing helper (brief 4A.6); they no-op when the user turned haptics off. */
export const feedback = {
  press: () => void hapticTap(),
  selection: () => void hapticSelection(),
  like: () => void hapticImpact('light'),
};

/**
 * True when the OS asks for reduced motion, the "Pages and pop-ups" switch is off (motionPref.ts writes it on <html>),
 * or the new UI root carries data-reduce-motion="true".
 */
export function prefersReducedMotion(el?: Element | null): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  if (document.documentElement.dataset.motionOff?.split(' ').includes('pages')) return true;
  const root = (el ?? document.body)?.closest?.('.apex-ui');
  return root?.getAttribute('data-reduce-motion') === 'true';
}

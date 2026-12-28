/**
 * Swipe the feed sideways to change the tab (D67): past 60 px and clearly more sideways than down. While you swipe,
 * the posts follow the finger a little; past the last tab they stretch and spring back (switch: Stretchy edges).
 * The same pull works on the Today boxes past either end. Writes transforms directly, so nothing re-renders.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { motionOn } from '../../ui/motionPref';

const COMMIT_PX = 60;
const LOCK_PX = 12;

/** The further past the edge, the less it follows. */
export function rubber(d: number, size: number, c = 0.3): number {
  const a = Math.abs(d);
  return (Math.sign(d) * a * size * c) / (size + c * a);
}

function release(el: HTMLElement): void {
  if (!el.style.transform) return;
  el.style.transition = 'transform 260ms cubic-bezier(0.2, 1.2, 0.4, 1)';
  el.style.transform = '';
}

export function useFeedSwipe(
  area: RefObject<HTMLElement | null>,
  moving: RefObject<HTMLElement | null>,
  /** change the tab; false when there is none that way */
  go: (dir: 1 | -1) => boolean,
  can: (dir: 1 | -1) => boolean,
): void {
  const fns = useRef({ go, can });
  useEffect(() => {
    fns.current = { go, can };
  });
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let x = 0;
    let y = 0;
    let dx = 0;
    let mode: 'none' | 'maybe' | 'side' = 'none';
    const start = (e: TouchEvent) => {
      mode = e.touches.length === 1 ? 'maybe' : 'none';
      dx = 0;
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
    };
    const move = (e: TouchEvent) => {
      if (mode === 'none') return;
      dx = e.touches[0].clientX - x;
      const dy = e.touches[0].clientY - y;
      const m = moving.current;
      if (mode === 'maybe') {
        if (Math.abs(dy) > LOCK_PX && Math.abs(dy) >= Math.abs(dx) / 2) {
          mode = 'none';
          return;
        }
        if (Math.abs(dx) < LOCK_PX || Math.abs(dx) <= 2 * Math.abs(dy)) return;
        mode = 'side';
        if (m) m.style.transition = '';
      }
      if (e.cancelable) e.preventDefault(); // sideways is ours now: the page must not scroll with it
      if (m && motionOn('stretch')) {
        const free = fns.current.can(dx < 0 ? 1 : -1);
        m.style.transform = `translateX(${rubber(dx, m.clientWidth, free ? 0.55 : 0.28).toFixed(1)}px)`;
      }
    };
    const finish = (commit: boolean) => {
      if (mode === 'side') {
        const m = moving.current;
        // a new tab brings a new panel; the old one goes away with its transform
        const went = commit && Math.abs(dx) > COMMIT_PX && fns.current.go(dx < 0 ? 1 : -1);
        if (!went && m) release(m);
      }
      mode = 'none';
    };
    const end = () => finish(true);
    const cancel = () => finish(false);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', cancel);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', cancel);
    };
  }, [area, moving]);
}

/** Pulling a sideways strip past its first or last box. */
export function useStripStretch(strip: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    let x = 0;
    let from: number | null = null; // where the finger was when the strip hit its end
    const start = (e: TouchEvent) => {
      x = e.touches[0].clientX;
      from = null;
      el.style.transition = '';
    };
    const move = (e: TouchEvent) => {
      if (!motionOn('stretch')) return;
      const now = e.touches[0].clientX;
      const atStart = el.scrollLeft <= 0 && now > x;
      const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 && now < x;
      if (!atStart && !atEnd) {
        from = null;
        el.style.transform = '';
        return;
      }
      from ??= now;
      const d = now - from;
      el.style.transform = d ? `translateX(${rubber(d, el.clientWidth).toFixed(1)}px)` : '';
    };
    const end = () => release(el);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [strip]);
}

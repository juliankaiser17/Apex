/**
 * Tabs keep their scroll position; tapping the active tab scrolls it to the top (navigation map, D54).
 * Each tab is a separate screen that unmounts when you leave, so the page's scroll position is saved per tab on the
 * way out (the store's tab change fires before React re-renders) and put back after the next tab has mounted. Content
 * that arrives later (lazy chunks, the feed) can make the page short at first, so the restore retries for a few
 * frames, and gives up at once if you touch or scroll yourself.
 */
import { useApexStore } from '../../store/useApexStore';

type Tab = ReturnType<typeof useApexStore.getState>['activeTab'];

const saved: Partial<Record<Tab, number>> = {};
const MAX_FRAMES = 45; // ~0.75 s
let token = 0;
let started = false;

function cancelRestore() {
  token++;
}

function restore(y: number) {
  const mine = ++token;
  let frames = 0;
  const step = () => {
    if (mine !== token) return;
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && frames++ < MAX_FRAMES) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The active tab tapped again: back to the top. Screens with their own scroll box listen for the event. */
export function scrollTabToTop(tab: Tab): void {
  cancelRestore();
  saved[tab] = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  window.dispatchEvent(new CustomEvent('apex:tab-top', { detail: tab }));
}

export function startTabScroll(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  for (const ev of ['touchstart', 'wheel', 'keydown'] as const) window.addEventListener(ev, cancelRestore, { passive: true });
  useApexStore.subscribe((state, prev) => {
    if (state.activeTab === prev.activeTab) return;
    saved[prev.activeTab] = window.scrollY;
    restore(saved[state.activeTab] ?? 0);
  });
}

/** Test hook: the saved positions. */
export const savedTabScroll = () => ({ ...saved });

/**
 * The Feed always loads (owner report 2026-11-26: empty Feed although the posts were on the server; DECISIONS D43).
 * The protected store fetches posts only at the end of `initializeSession`, so any start that does not finish that
 * routine left the Feed empty. Rules, all while the Feed tab is open: an EMPTY feed is loaded when the tab opens or
 * the account changes; a feed that has posts is refreshed only if this module loaded it more than 20 s ago.
 * Nothing loads while the Feed is not open (no extra traffic for people who never open it).
 */
import { useApexStore } from '../../store/useApexStore';

const MIN_GAP_MS = 20000;
let last = 0;
let started = false;

function maybeLoad() {
  const now = Date.now();
  const empty = useApexStore.getState().feedPosts.length === 0;
  const stale = last > 0 && now - last >= MIN_GAP_MS;
  if (!(empty && now - last >= 3000) && !stale) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  last = now;
  void useApexStore.getState().fetchFeedPosts().catch(() => {});
}

export function startFeedSync(): void {
  if (started) return;
  started = true;
  if (useApexStore.getState().activeTab === 'social') setTimeout(maybeLoad, 1500);
  useApexStore.subscribe((state, prev) => {
    if (state.activeTab !== 'social') return;
    if (prev.activeTab !== 'social' || state.user?.id !== prev.user?.id) maybeLoad();
  });
}
